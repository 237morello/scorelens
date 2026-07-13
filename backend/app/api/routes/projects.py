"""Endpoints Project — espaces de travail regroupant analyses (formulaire + imports).

Toutes les mutations sont tracées dans AuditLog (règle non négociable #1 de CLAUDE.md).
Scope de sécurité : un projet n'est accessible qu'à son owner au sein de son institutionId.
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_audit_service, get_current_profile
from app.db import db
from app.schemas.chat import ChatMessageCreate, ChatMessageOut
from app.schemas.project import ProjectCreate, ProjectOut, ProjectStats, ProjectUpdate
from app.services.audit_service import AuditService
from prisma.models import Profile, Project

router = APIRouter()


async def _load_owned_project(project_id: str, profile: Profile) -> Project:
    project = await db.project.find_unique(where={"id": project_id})
    if (
        project is None
        or project.institutionId != profile.institutionId
        or project.ownerId != profile.id
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projet introuvable")
    return project


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    profile: Profile = Depends(get_current_profile),
    audit: AuditService = Depends(get_audit_service),
) -> ProjectOut:
    project = await db.project.create(
        data={
            "institutionId": profile.institutionId,
            "ownerId": profile.id,
            "nom": payload.nom,
            "description": payload.description,
        }
    )
    await audit.log(
        user_id=profile.id,
        action="creation",
        entite="Project",
        entite_id=project.id,
        donnees_apres={"nom": project.nom},
    )
    return ProjectOut.model_validate(project)


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    profile: Profile = Depends(get_current_profile),
    archived: bool = False,
) -> list[ProjectOut]:
    projects = await db.project.find_many(
        where={
            "institutionId": profile.institutionId,
            "ownerId": profile.id,
            "archived": archived,
        },
        order={"updatedAt": "desc"},
    )
    return [ProjectOut.model_validate(p) for p in projects]


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(
    project_id: str,
    profile: Profile = Depends(get_current_profile),
) -> ProjectOut:
    project = await _load_owned_project(project_id, profile)
    return ProjectOut.model_validate(project)


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: str,
    payload: ProjectUpdate,
    profile: Profile = Depends(get_current_profile),
    audit: AuditService = Depends(get_audit_service),
) -> ProjectOut:
    project = await _load_owned_project(project_id, profile)
    data = payload.model_dump(exclude_unset=True)
    if not data:
        return ProjectOut.model_validate(project)

    updated = await db.project.update(where={"id": project.id}, data=data)
    # find_unique-returning None après update ne devrait pas arriver — mais Prisma le type ainsi.
    assert updated is not None
    await audit.log(
        user_id=profile.id,
        action="modification",
        entite="Project",
        entite_id=project.id,
        donnees_avant={"nom": project.nom, "description": project.description, "archived": project.archived},
        donnees_apres=data,
    )
    return ProjectOut.model_validate(updated)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: str,
    profile: Profile = Depends(get_current_profile),
    audit: AuditService = Depends(get_audit_service),
) -> None:
    project = await _load_owned_project(project_id, profile)

    # Détache d'abord les analyses et imports pour ne pas casser leur historique.
    await db.creditapplication.update_many(
        where={"projectId": project.id}, data={"projectId": None}
    )
    await db.bulkimport.update_many(
        where={"projectId": project.id}, data={"projectId": None}
    )
    await db.project.delete(where={"id": project.id})

    await audit.log(
        user_id=profile.id,
        action="suppression",
        entite="Project",
        entite_id=project.id,
        donnees_avant={"nom": project.nom},
    )


@router.get("/{project_id}/stats", response_model=ProjectStats)
async def get_project_stats(
    project_id: str,
    profile: Profile = Depends(get_current_profile),
) -> ProjectStats:
    project = await _load_owned_project(project_id, profile)

    nb_applications = await db.creditapplication.count(where={"projectId": project.id})
    nb_imports = await db.bulkimport.count(where={"projectId": project.id})
    nb_scores = await db.score.count(where={"application": {"is": {"projectId": project.id}}})

    last_application = await db.creditapplication.find_first(
        where={"projectId": project.id}, order={"createdAt": "desc"}
    )
    last_import = await db.bulkimport.find_first(
        where={"projectId": project.id}, order={"createdAt": "desc"}
    )
    candidates = [d for d in (
        last_application.createdAt if last_application else None,
        last_import.createdAt if last_import else None,
    ) if d is not None]
    last_activity = max(candidates) if candidates else None

    return ProjectStats(
        nb_applications=nb_applications,
        nb_imports=nb_imports,
        nb_scores=nb_scores,
        last_activity=last_activity,
    )


@router.get("/{project_id}/history", response_model=list[dict])
async def get_project_history(
    project_id: str,
    profile: Profile = Depends(get_current_profile),
    take: int = 50,
) -> list[dict]:
    """Historique unifié : formulaires (applications) + imports, triés par createdAt desc."""
    project = await _load_owned_project(project_id, profile)

    applications = await db.creditapplication.find_many(
        where={"projectId": project.id},
        include={"score": True, "client": True},
        order={"createdAt": "desc"},
        take=take,
    )
    imports = await db.bulkimport.find_many(
        where={"projectId": project.id},
        order={"createdAt": "desc"},
        take=take,
    )

    history: list[dict] = []
    for app in applications:
        history.append({
            "type": "application",
            "id": app.id,
            "createdAt": app.createdAt.isoformat(),
            "statut": app.statut,
            "clientNom": app.client.nom if app.client else None,
            "classeRisque": app.score.classeRisque if app.score else None,
        })
    for imp in imports:
        history.append({
            "type": "import",
            "id": imp.id,
            "createdAt": imp.createdAt.isoformat(),
            "statut": imp.statut,
            "fichierOriginal": imp.fichierOriginal,
            "nbSucces": imp.nbSucces,
            "nbErreurs": imp.nbErreurs,
        })

    history.sort(key=lambda h: h["createdAt"], reverse=True)
    return history[:take]


@router.get("/{project_id}/messages", response_model=list[ChatMessageOut])
async def list_chat_messages(
    project_id: str,
    profile: Profile = Depends(get_current_profile),
) -> list[ChatMessageOut]:
    """Historique du chat de la session — permet de le restaurer après un rechargement."""
    project = await _load_owned_project(project_id, profile)
    messages = await db.chatmessage.find_many(
        where={"projectId": project.id},
        order={"createdAt": "asc"},
    )
    return [ChatMessageOut.model_validate(m) for m in messages]


@router.post(
    "/{project_id}/messages", response_model=ChatMessageOut, status_code=status.HTTP_201_CREATED
)
async def create_chat_message(
    project_id: str,
    payload: ChatMessageCreate,
    profile: Profile = Depends(get_current_profile),
) -> ChatMessageOut:
    """Persiste un tour de conversation (utilisateur ou assistant). Pas d'AuditLog :
    le chat n'est pas une action métier de scoring (règle #1 de CLAUDE.md ne s'applique
    qu'à CreditApplication/Score/changement de statut)."""
    project = await _load_owned_project(project_id, profile)
    message = await db.chatmessage.create(
        data={
            "projectId": project.id,
            "role": payload.role,
            "content": payload.content,
            "fileName": payload.file_name,
        }
    )
    return ChatMessageOut.model_validate(message)
