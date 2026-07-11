import io

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile, status

from app.api.deps import get_audit_service, get_current_profile, get_explanation_service, get_scoring_service
from app.db import db
from app.schemas.import_ import BulkImportOut
from app.services.audit_service import AuditService
from app.services.explanation_service import ExplanationService
from app.services.scoring_service import ClientFeatures, ScoringService
from prisma.models import Profile

router = APIRouter()


def _read_dataframe(contents: bytes, filename: str) -> pd.DataFrame:
    if filename.lower().endswith(".csv"):
        return pd.read_csv(io.BytesIO(contents))
    return pd.read_excel(io.BytesIO(contents))


async def _process_bulk_import(
    import_id: str,
    contents: bytes,
    filename: str,
    agent_id: str,
    institution_id: str,
    scoring: ScoringService,
    explanation: ExplanationService,
    audit: AuditService,
) -> None:
    """Traitement ligne par ligne — chaque update DB déclenche Supabase Realtime côté frontend."""
    try:
        df = _read_dataframe(contents, filename)
    except Exception as exc:
        await db.bulkimport.update(
            where={"id": import_id},
            data={"statut": "erreur", "erreursDetail": [{"erreur": f"Fichier illisible : {exc}"}]},
        )
        return

    await db.bulkimport.update(
        where={"id": import_id}, data={"statut": "en_cours", "nbLignesTotal": len(df)}
    )

    nb_succes = 0
    nb_erreurs = 0
    erreurs_detail: list[dict] = []

    for idx, row in df.iterrows():
        try:
            client = await db.client.create(
                data={
                    "institutionId": institution_id,
                    "referenceExterne": str(row.get("referenceExterne") or "") or None,
                    "nom": str(row["nom"]),
                    "revenusMensuels": float(row["revenusMensuels"]),
                    "chargesMensuelles": float(row["chargesMensuelles"]),
                    "historiquePaiement": [],
                }
            )
            application = await db.creditapplication.create(
                data={
                    "clientId": client.id,
                    "agentId": agent_id,
                    "institutionId": institution_id,
                    "source": "IMPORT",
                }
            )
            features = ClientFeatures(
                revenus_mensuels=client.revenusMensuels,
                charges_mensuelles=client.chargesMensuelles,
                historique_paiement=[],
            )
            score_result = scoring.predict(features)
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
            await db.creditapplication.update(where={"id": application.id}, data={"statut": "SCORE"})
            await audit.log(
                user_id=agent_id,
                action="import_scoring",
                entite="Score",
                entite_id=score.id,
                donnees_apres={"ligne": int(idx), "classeRisque": score_result.classe_risque},
            )
            nb_succes += 1
        except Exception as exc:
            nb_erreurs += 1
            erreurs_detail.append({"ligne": int(idx), "erreur": str(exc)})

        await db.bulkimport.update(
            where={"id": import_id}, data={"nbSucces": nb_succes, "nbErreurs": nb_erreurs}
        )

    await db.bulkimport.update(
        where={"id": import_id}, data={"statut": "termine", "erreursDetail": erreurs_detail}
    )


@router.post("", response_model=BulkImportOut, status_code=status.HTTP_201_CREATED)
async def create_import(
    background_tasks: BackgroundTasks,
    file: UploadFile,
    profile: Profile = Depends(get_current_profile),
    scoring: ScoringService = Depends(get_scoring_service),
    explanation: ExplanationService = Depends(get_explanation_service),
    audit: AuditService = Depends(get_audit_service),
) -> BulkImportOut:
    if not file.filename or not file.filename.lower().endswith((".csv", ".xlsx", ".xls")):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Format attendu : CSV ou Excel"
        )

    contents = await file.read()
    bulk_import = await db.bulkimport.create(
        data={
            "institutionId": profile.institutionId,
            "uploadedBy": profile.id,
            "fichierOriginal": file.filename,
            "statut": "en_attente",
        }
    )

    background_tasks.add_task(
        _process_bulk_import,
        bulk_import.id,
        contents,
        file.filename,
        profile.id,
        profile.institutionId,
        scoring,
        explanation,
        audit,
    )

    return BulkImportOut.model_validate(bulk_import)


@router.get("", response_model=list[BulkImportOut])
async def list_imports(profile: Profile = Depends(get_current_profile)) -> list[BulkImportOut]:
    imports = await db.bulkimport.find_many(
        where={"institutionId": profile.institutionId}, order={"createdAt": "desc"}
    )
    return [BulkImportOut.model_validate(i) for i in imports]


@router.get("/{import_id}", response_model=BulkImportOut)
async def get_import(import_id: str, profile: Profile = Depends(get_current_profile)) -> BulkImportOut:
    bulk_import = await db.bulkimport.find_unique(where={"id": import_id})
    if bulk_import is None or bulk_import.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import introuvable")
    return BulkImportOut.model_validate(bulk_import)
