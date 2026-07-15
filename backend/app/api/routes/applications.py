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
from app.schemas.client import ClientDetailOut
from app.schemas.score import ScoreOut
from app.schemas.scoring_v2 import ClientHistoryPayload, MonthlySnapshot, expand_snapshot_to_history
from app.services.audit_service import AuditService
from app.services.explanation_service import ExplanationService
from app.services.scoring_service_v21 import ModelNotLoadedError, ScoringServiceV21
from prisma.models import Profile

router = APIRouter()


def _build_client_detail(client: object | None) -> ClientDetailOut | None:
    """Construit ClientDetailOut à partir du Client Prisma — parse le JSON
    historiquePaiement (déjà désérialisé en dict/list par Prisma à la lecture,
    voir prisma/_fields.py) en liste de MonthlySnapshot."""
    if client is None:
        return None
    raw = client.historiquePaiement or {}
    months = raw.get("months", [])
    return ClientDetailOut(
        id=client.id,
        nom=client.nom,
        referenceExterne=client.referenceExterne,
        historiqueMensuel=[MonthlySnapshot.model_validate(m) for m in months],
    )


def _to_application_detail(application: object) -> ApplicationDetailOut:
    """Construit ApplicationDetailOut à la main plutôt que via
    `ApplicationDetailOut.model_validate(application)` : ce dernier tente de
    coercer automatiquement `application.client` (objet Prisma brut) vers
    ClientDetailOut PENDANT la validation (from_attributes), ce qui échoue car
    la forme ne correspond pas (JSON brut vs liste MonthlySnapshot déjà
    parsée) — d'où le ValidationError observé. Construction explicite = pas
    d'ambiguïté, réutilisée par get_application et update_application_client."""
    return ApplicationDetailOut(
        id=application.id,
        clientId=application.clientId,
        agentId=application.agentId,
        institutionId=application.institutionId,
        source=application.source,
        statut=application.statut,
        createdAt=application.createdAt,
        score=ScoreOut.model_validate(application.score) if application.score else None,
        client=_build_client_detail(application.client),
    )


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
        where={"id": application.id},
        include={"client": True, "score": {"include": {"explanation": True}}},
    )
    assert full is not None
    return _to_application_detail(full)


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
        where={"id": application_id},
        include={"client": True, "score": {"include": {"explanation": True}}},
    )
    if application is None or application.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dossier introuvable")
    return _to_application_detail(application)


@router.patch("/{application_id}/client", response_model=ApplicationDetailOut)
async def update_application_client(
    application_id: str,
    payload: ClientHistoryPayload,
    profile: Profile = Depends(get_current_profile),
    scoring: ScoringServiceV21 = Depends(get_scoring_service_v21),
    explanation: ExplanationService = Depends(get_explanation_service),
    audit: AuditService = Depends(get_audit_service),
) -> ApplicationDetailOut:
    """Modifie les données d'un client déjà scoré (drawer d'édition) et relance
    le scoring pour ce dossier. Score/Explanation sont mis à jour EN PLACE
    (contrainte 1:1 applicationId/scoreId du schéma), traçabilité assurée par
    un AuditLog avant/après — même pattern que update_project (projects.py),
    conforme à la règle de traçabilité non négociable (CLAUDE.md #1)."""
    application = await db.creditapplication.find_unique(
        where={"id": application_id},
        include={"client": True, "score": {"include": {"explanation": True}}},
    )
    if application is None or application.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dossier introuvable")
    if application.score is None or application.client is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Ce dossier n'a pas encore été scoré — impossible de le modifier.",
        )

    try:
        score_result = scoring.predict(payload)
    except ModelNotLoadedError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Modèle v2.1 indisponible : {exc}",
        ) from exc

    donnees_avant = {
        "client": {
            "nom": application.client.nom,
            "referenceExterne": application.client.referenceExterne,
            "historiquePaiement": application.client.historiquePaiement,
        },
        "score": {
            "classeRisque": application.score.classeRisque,
            "probaGood": application.score.probaGood,
            "probaStandard": application.score.probaStandard,
            "probaPoor": application.score.probaPoor,
            "recommandation": application.score.recommandation,
        },
    }

    last = payload.historique_mensuel[-1]
    await db.client.update(
        where={"id": application.clientId},
        data={
            "nom": payload.nom,
            "referenceExterne": payload.reference_externe,
            "revenusMensuels": float(last.monthly_inhand_salary or 0.0),
            "chargesMensuelles": float(last.total_emi_per_month or 0.0),
            "historiquePaiement": Json(
                {
                    "version": "v2.1",
                    "months": [s.model_dump(mode="json") for s in payload.historique_mensuel],
                }
            ),
        },
    )

    explanation_result = await explanation.generate(score_result)

    score = await db.score.update(
        where={"applicationId": application.id},
        data={
            "classeRisque": score_result.classe_risque,
            "probaGood": score_result.proba_good,
            "probaStandard": score_result.proba_standard,
            "probaPoor": score_result.proba_poor,
            "recommandation": score_result.recommandation,
            "modelVersion": score_result.model_version,
        },
    )
    await db.explanation.update(
        where={"scoreId": score.id},
        data={
            "texteFr": explanation_result.texte_fr,
            "facteursCles": Json(explanation_result.facteurs_cles),
        },
    )

    await audit.log(
        user_id=profile.id,
        action="modification",
        entite="Score",
        entite_id=score.id,
        donnees_avant=donnees_avant,
        donnees_apres={
            "client": {"nom": payload.nom, "referenceExterne": payload.reference_externe},
            "score": {
                "classeRisque": score_result.classe_risque,
                "probaGood": score_result.proba_good,
                "probaStandard": score_result.proba_standard,
                "probaPoor": score_result.proba_poor,
                "recommandation": score_result.recommandation,
            },
        },
    )

    full = await db.creditapplication.find_unique(
        where={"id": application.id},
        include={"client": True, "score": {"include": {"explanation": True}}},
    )
    assert full is not None
    return _to_application_detail(full)
