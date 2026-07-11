from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_audit_service, get_current_profile, get_explanation_service, get_scoring_service
from app.db import db
from app.schemas.application import ApplicationCreate, ApplicationDetailOut, ApplicationOut
from app.services.audit_service import AuditService
from app.services.explanation_service import ExplanationService
from app.services.scoring_service import ClientFeatures, ScoringService
from prisma.models import Profile

router = APIRouter()


@router.post("", response_model=ApplicationDetailOut, status_code=status.HTTP_201_CREATED)
async def create_application(
    payload: ApplicationCreate,
    profile: Profile = Depends(get_current_profile),
    scoring: ScoringService = Depends(get_scoring_service),
    explanation: ExplanationService = Depends(get_explanation_service),
    audit: AuditService = Depends(get_audit_service),
) -> ApplicationDetailOut:
    """Flux A — dossier individuel : crée le client + le dossier, score, explique, trace."""
    client = await db.client.create(
        data={
            "institutionId": profile.institutionId,
            "referenceExterne": payload.client.reference_externe,
            "nom": payload.client.nom,
            "revenusMensuels": payload.client.revenus_mensuels,
            "chargesMensuelles": payload.client.charges_mensuelles,
            "historiquePaiement": [e.model_dump() for e in payload.client.historique_paiement],
        }
    )

    application = await db.creditapplication.create(
        data={
            "clientId": client.id,
            "agentId": profile.id,
            "institutionId": profile.institutionId,
            "source": payload.source.value,
        }
    )
    await audit.log(
        user_id=profile.id,
        action="creation",
        entite="CreditApplication",
        entite_id=application.id,
        donnees_apres={"clientId": client.id, "source": payload.source.value},
    )

    features = ClientFeatures(
        revenus_mensuels=client.revenusMensuels,
        charges_mensuelles=client.chargesMensuelles,
        historique_paiement=client.historiquePaiement,
    )

    try:
        score_result = scoring.predict(features)
    except NotImplementedError as exc:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=f"Scoring indisponible : {exc}",
        ) from exc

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
            "facteursCles": explanation_result.facteurs_cles,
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
        donnees_apres={"classeRisque": score_result.classe_risque, "recommandation": score_result.recommandation},
    )

    full = await db.creditapplication.find_unique(
        where={"id": application.id}, include={"score": {"include": {"explanation": True}}}
    )
    return ApplicationDetailOut.model_validate(full)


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
