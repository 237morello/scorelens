"""Applications (dossiers de crédit) — flux formulaire, tout sur v2.1.

Deux points d'entrée coexistent :

- `POST /api/applications`  — payload simple à un snapshot (le formulaire actuel).
  Expansé en interne sur MIN_HISTORY_MONTHS mois pour satisfaire v2.1. La
  précision est indicative, une bannière frontend le signale.

- `POST /api/applications/v2` — payload complet ClientHistoryPayload avec
  historique mensuel réel. Recommandé pour les dossiers sensibles.

Le modèle v1 legacy n'est plus utilisé — seul v2.1 sert.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from prisma import Json

from app.api.deps import (
    get_audit_service,
    get_current_profile,
    get_explanation_service,
    get_scoring_service_v21,
)
from app.db import db
from app.schemas.application import ApplicationCreate, ApplicationDetailOut, ApplicationOut
from app.schemas.scoring_v2 import ClientHistoryPayload, expand_snapshot_to_history
from app.services.audit_service import AuditService
from app.services.explanation_service import ExplanationService
from app.services.scoring_service_v21 import ModelNotLoadedError, ScoringServiceV21
from prisma.models import Profile

router = APIRouter()


def _expand_single_snapshot(payload: ApplicationCreate) -> ClientHistoryPayload:
    """Transforme le payload formulaire (1 snapshot) en historique v2.1."""
    features = payload.client.historique_paiement
    return expand_snapshot_to_history(
        nom=payload.client.nom,
        reference_externe=payload.client.reference_externe or payload.client.nom,
        snapshot_fields=features.model_dump(),
    )


async def _persist_application(
    payload_meta: dict,
    history: ClientHistoryPayload,
    source: str,
    profile: Profile,
    project_id: str | None,
    scoring: ScoringServiceV21,
    explanation: ExplanationService,
    audit: AuditService,
) -> ApplicationDetailOut:
    """Chemin commun : vérifie le projet, score, écrit Client + Application +
    Score + Explanation + AuditLog, retourne le détail complet."""
    if project_id:
        project = await db.project.find_unique(where={"id": project_id})
        if project is None or project.ownerId != profile.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projet introuvable")

    try:
        score_result = scoring.predict(history)
    except ModelNotLoadedError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Modèle v2.1 indisponible : {exc}",
        ) from exc

    last = history.historique_mensuel[-1]
    client = await db.client.create(
        data={
            "institutionId": profile.institutionId,
            "referenceExterne": history.reference_externe,
            "nom": history.nom,
            "revenusMensuels": float(last.monthly_inhand_salary or 0.0),
            "chargesMensuelles": float(last.total_emi_per_month or 0.0),
            "historiquePaiement": Json(
                {
                    "version": "v2.1",
                    "months": [s.model_dump(mode="json") for s in history.historique_mensuel],
                }
            ),
        }
    )
    application = await db.creditapplication.create(
        data={
            "clientId": client.id,
            "agentId": profile.id,
            "institutionId": profile.institutionId,
            "projectId": project_id,
            "source": source,
        }
    )
    await audit.log(
        user_id=profile.id,
        action="creation",
        entite="CreditApplication",
        entite_id=application.id,
        donnees_apres={
            **payload_meta,
            "clientId": client.id,
            "source": source,
            "projectId": project_id,
            "nMonths": score_result.n_months_used,
        },
    )

    explanation_result = await explanation.generate(score_result)

    score = await db.score.create(
        data={
            "applicationId": application.id,
            "classeRisque": score_result.classe_risque,
            "probaGood": score_result.proba_good,
            "probaStandard": score_result.proba_standard,
            "probaPoor": score_result.proba_poor,
            "recommandation": score_result.recommandation,
            "modelVersion": score_result.model_version,
        }
    )
    await db.explanation.create(
        data={
            "scoreId": score.id,
            "texteFr": explanation_result.texte_fr,
            "facteursCles": Json(explanation_result.facteurs_cles),
        }
    )
    application = await db.creditapplication.update(
        where={"id": application.id}, data={"statut": "SCORE"}
    )
    await audit.log(
        user_id=profile.id,
        action="scoring",
        entite="Score",
        entite_id=score.id,
        donnees_apres={
            "classeRisque": score_result.classe_risque,
            "recommandation": score_result.recommandation,
            "modelVersion": score_result.model_version,
        },
    )

    full = await db.creditapplication.find_unique(
        where={"id": application.id}, include={"score": {"include": {"explanation": True}}}
    )
    return ApplicationDetailOut.model_validate(full)


@router.post("", response_model=ApplicationDetailOut, status_code=status.HTTP_201_CREATED)
async def create_application(
    payload: ApplicationCreate,
    profile: Profile = Depends(get_current_profile),
    scoring: ScoringServiceV21 = Depends(get_scoring_service_v21),
    explanation: ExplanationService = Depends(get_explanation_service),
    audit: AuditService = Depends(get_audit_service),
) -> ApplicationDetailOut:
    """Flux formulaire simple : snapshot unique expansé en 3 mois avant scoring."""
    history = _expand_single_snapshot(payload)
    return await _persist_application(
        payload_meta={"expansionMode": "single_snapshot_x3"},
        history=history,
        source=payload.source.value,
        profile=profile,
        project_id=payload.project_id,
        scoring=scoring,
        explanation=explanation,
        audit=audit,
    )


@router.post("/v2", response_model=ApplicationDetailOut, status_code=status.HTTP_201_CREATED)
async def create_application_v2(
    payload: ClientHistoryPayload,
    profile: Profile = Depends(get_current_profile),
    scoring: ScoringServiceV21 = Depends(get_scoring_service_v21),
    explanation: ExplanationService = Depends(get_explanation_service),
    audit: AuditService = Depends(get_audit_service),
) -> ApplicationDetailOut:
    """Flux historique réel — recommandé pour les dossiers sensibles."""
    return await _persist_application(
        payload_meta={"expansionMode": "real_history"},
        history=payload,
        source="FORMULAIRE",
        profile=profile,
        project_id=None,  # payload v2 ne porte pas encore de projectId, à ajouter si besoin
        scoring=scoring,
        explanation=explanation,
        audit=audit,
    )


@router.get("", response_model=list[ApplicationOut])
async def list_applications(
    profile: Profile = Depends(get_current_profile),
    skip: int = 0,
    take: int = 50,
) -> list[ApplicationOut]:
    applications = await db.creditapplication.find_many(
        where={"institutionId": profile.institutionId},
        skip=skip,
        take=take,
        order={"createdAt": "desc"},
    )
    return [ApplicationOut.model_validate(a) for a in applications]


@router.get("/{application_id}", response_model=ApplicationDetailOut)
async def get_application(
    application_id: str, profile: Profile = Depends(get_current_profile)
) -> ApplicationDetailOut:
    application = await db.creditapplication.find_unique(
        where={"id": application_id}, include={"score": {"include": {"explanation": True}}}
    )
    if application is None or application.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dossier introuvable")
    return ApplicationDetailOut.model_validate(application)
