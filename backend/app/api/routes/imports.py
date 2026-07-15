"""Import CSV — scoring en masse via le modèle v2.1 (Frank & Hall ordinal).

Deux formats de CSV sont acceptés :

1. **Historique réel** (colonne `month` présente) : une ligne par (client, mois),
   avec `customer_id` pour grouper. Colonnes reconnues :
   `customer_id, nom, month, referenceExterne (optionnel),
   + tous les champs de app.schemas.scoring_v2.MonthlySnapshot`.
   Les lignes du même `customer_id` sont agrégées par le pipeline v2.1
   (mean, std, trend, last…). Les clients avec moins de MIN_HISTORY_MONTHS
   snapshots sont rejetés en douceur (comptés dans nbErreurs).

2. **Snapshot simple** (pas de colonne `month`) : une ligne = un client. Chaque
   ligne est auto-expansée sur MIN_HISTORY_MONTHS mois consécutifs — même
   comportement que le formulaire manuel (`applications.py`). Précision
   indicative (features de tendance à zéro), mais ne nécessite pas de
   remodeler le CSV en série temporelle. `customer_id` est optionnel dans ce
   format (l'index de ligne sert d'identifiant sinon).

Chaque scoring produit : Client + CreditApplication + Score + Explanation + AuditLog,
comme le flux formulaire v2.
"""

import asyncio
import io
import logging

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, Depends, Form, HTTPException, UploadFile, status
from prisma import Base64, Json

from app.api.deps import (
    get_audit_service,
    get_current_profile,
    get_explanation_service,
    get_scoring_service_v21,
)
from app.db import db
from app.schemas.import_ import BulkImportOut, ReanalyzeImportIn
from app.schemas.scoring_v2 import (
    MIN_HISTORY_MONTHS,
    ClientHistoryPayload,
    MonthlySnapshot,
    expand_snapshot_to_history,
)
from app.services.audit_service import AuditService
from app.services.explanation_service import ExplanationService
from app.services.scoring_directive import (
    ScoringDirective,
    apply_directive,
    directive_for_reanalysis,
    parse_directive,
    prompt_for_reanalysis,
)
from app.services.scoring_service_v21 import ModelNotLoadedError, ScoringServiceV21
from prisma.models import Profile

logger = logging.getLogger(__name__)

router = APIRouter()

# Chaque écriture DB vers le pooler Supabase distant coûte ~700-1000ms de latence
# réseau (mesuré) — traiter 50k clients en séquentiel prendrait des dizaines
# d'heures. Deux leviers : (1) traiter plusieurs clients en parallèle, borné pour
# ne pas saturer le pool de connexions du pooler ; (2) ne pas flusher la
# progression après CHAQUE client (round-trip pur overhead), seulement toutes les
# _PROGRESS_UPDATE_EVERY complétions.
#
# IMPORTANT : ce nombre doit rester ≤ `connection_limit` sur DATABASE_URL
# (backend/.env). Le pooler Supabase de ce projet plafonne à 15 connexions au
# total, PARTAGÉES avec le reste de l'API (health, /projects, /results…) — une
# concurrence trop haute ici épuise le pool et fait timeout tout le reste de
# l'app pendant l'import (déjà vu : "Timed out fetching a new connection").
_MAX_CONCURRENCY = 8
_PROGRESS_UPDATE_EVERY = 20

# Champs reconnus dans le CSV — on ignore silencieusement les colonnes en trop
# et on laisse MonthlySnapshot mettre à None les colonnes absentes.
_SNAPSHOT_FIELDS = set(MonthlySnapshot.model_fields.keys())


def _read_dataframe(contents: bytes, filename: str) -> pd.DataFrame:
    if filename.lower().endswith(".csv"):
        return pd.read_csv(io.BytesIO(contents))
    return pd.read_excel(io.BytesIO(contents))


def _row_to_snapshot(row: pd.Series) -> MonthlySnapshot:
    """Construit un MonthlySnapshot en ne gardant que les colonnes reconnues."""
    data = {k: row[k] for k in _SNAPSHOT_FIELDS if k in row.index and pd.notna(row[k])}
    return MonthlySnapshot.model_validate(data)


async def _process_bulk_import(
    import_id: str,
    contents: bytes,
    filename: str,
    agent_id: str,
    institution_id: str,
    project_id: str | None,
    directive: ScoringDirective,
    scoring: ScoringServiceV21,
    explanation: ExplanationService,
    audit: AuditService,
) -> None:
    """Groupement par client → agrégation v2.1 → scoring. Chaque écriture DB
    déclenche Supabase Realtime côté frontend.

    `directive` restreint QUELS dossiers sont scorés (ex. « les 10 premiers »)
    parsée en amont depuis le prompt utilisateur. On mémorise le total de dossiers
    du fichier (`nbLignesFichier`) avant découpe, pour narrer « 10 sur 500 »."""
    try:
        df = _read_dataframe(contents, filename)
    except Exception as exc:
        await db.bulkimport.update(
            where={"id": import_id},
            data={
                "statut": "erreur",
                "erreursDetail": Json([{"erreur": f"Fichier illisible : {exc}"}]),
            },
        )
        return

    has_month = "month" in df.columns

    if has_month and "customer_id" not in df.columns:
        await db.bulkimport.update(
            where={"id": import_id},
            data={
                "statut": "erreur",
                "erreursDetail": Json(
                    [{"erreur": "Colonne manquante : 'customer_id' (requise avec 'month' pour grouper l'historique)"}]
                ),
            },
        )
        return

    if has_month:
        # Format historique réel : regroupement par client, agrégation multi-mois.
        groups = list(df.groupby("customer_id"))
    else:
        # Format snapshot simple : une ligne = un client. customer_id sert
        # d'identifiant s'il est fourni, sinon l'index de ligne fait l'affaire.
        id_col = "customer_id" if "customer_id" in df.columns else None
        groups = [
            (row[id_col] if id_col else str(idx), df.loc[[idx]]) for idx, row in df.iterrows()
        ]

    # Total du fichier AVANT découpe (pour "10 sur 500"), puis restriction au
    # sous-ensemble demandé par la directive (ex. les 10 premiers dossiers).
    nb_fichier = len(groups)
    groups = apply_directive(groups, directive)

    await db.bulkimport.update(
        where={"id": import_id},
        data={
            "statut": "en_cours",
            "nbLignesTotal": len(groups),
            "nbLignesFichier": nb_fichier,
        },
    )

    nb_succes = 0
    nb_erreurs = 0
    erreurs_detail: list[dict] = []
    model_unavailable = False
    completed = 0

    semaphore = asyncio.Semaphore(_MAX_CONCURRENCY)

    async def process_one(customer_id: object, client_df: pd.DataFrame) -> None:
        nonlocal nb_succes, nb_erreurs, model_unavailable, completed

        async with semaphore:
            if model_unavailable:
                return

            client_id_str = str(customer_id)
            try:
                # Filet de sécurité dur : sur ce réseau, une requête peut parfois rester
                # bloquée au-delà du timeout httpx nominal (observé : blocage complet d'un
                # import qui ne se termine jamais). Sans ce wait_for, UN client bloqué
                # gèlerait tout le lot indéfiniment (asyncio.gather attend tout le monde).
                await asyncio.wait_for(
                    _score_and_persist_one(customer_id, client_df),
                    timeout=45.0,
                )
                nb_succes += 1
            except ModelNotLoadedError as exc:
                model_unavailable = True
                nb_erreurs += 1
                erreurs_detail.append({"customer_id": client_id_str, "erreur": str(exc)})
                logger.error("Modèle v2.1 indisponible pendant l'import %s", import_id)
            except asyncio.TimeoutError:
                nb_erreurs += 1
                erreurs_detail.append(
                    {"customer_id": client_id_str, "erreur": "Timeout (>45s) — requête DB bloquée"}
                )
                logger.error("Client %s : timeout dur pendant l'import %s", client_id_str, import_id)
            except Exception as exc:
                nb_erreurs += 1
                erreurs_detail.append({"customer_id": client_id_str, "erreur": str(exc)})

            completed += 1
            if completed % _PROGRESS_UPDATE_EVERY == 0:
                await db.bulkimport.update(
                    where={"id": import_id}, data={"nbSucces": nb_succes, "nbErreurs": nb_erreurs}
                )

    async def _score_and_persist_one(customer_id: object, client_df: pd.DataFrame) -> None:
        """Un seul client : scoring + écritures DB. Lève en cas d'erreur — pas de try/except
        ici, c'est `process_one` qui décide comment classer l'échec (modèle absent, timeout,
        autre)."""
        client_id_str = str(customer_id)
        nom = str(client_df["nom"].iloc[-1]) if "nom" in client_df.columns else client_id_str
        ref = None
        if "referenceExterne" in client_df.columns:
            ref_val = client_df["referenceExterne"].iloc[-1]
            ref = str(ref_val) if pd.notna(ref_val) else None

        if has_month:
            if len(client_df) < MIN_HISTORY_MONTHS:
                raise ValueError(
                    f"{len(client_df)} snapshot(s) — minimum {MIN_HISTORY_MONTHS} requis."
                )
            snapshots = [_row_to_snapshot(row) for _, row in client_df.iterrows()]
            payload = ClientHistoryPayload(
                nom=nom, referenceExterne=ref or client_id_str, historiqueMensuel=snapshots
            )
        else:
            row = client_df.iloc[0]
            snapshot_fields = {
                k: row[k]
                for k in (_SNAPSHOT_FIELDS - {"month"})
                if k in row.index and pd.notna(row[k])
            }
            payload = expand_snapshot_to_history(
                nom=nom, reference_externe=ref or client_id_str, snapshot_fields=snapshot_fields
            )

        # ML compute (CPU, pas de round-trip réseau) — peut se faire hors du semaphore
        # mais le predict()/SHAP reste rapide (~1s) comparé aux écritures DB qui suivent.
        score_result = scoring.predict(payload)
        explanation_result = await explanation.generate(score_result)

        last = payload.historique_mensuel[-1]
        client = await db.client.create(
            data={
                "institutionId": institution_id,
                "referenceExterne": ref,
                "nom": nom,
                "revenusMensuels": float(last.monthly_inhand_salary or 0.0),
                "chargesMensuelles": float(last.total_emi_per_month or 0.0),
                "historiquePaiement": Json(
                    {
                        "version": "v2.1",
                        "months": [s.model_dump(mode="json") for s in payload.historique_mensuel],
                    }
                ),
            }
        )
        # statut="SCORE" directement à la création — score_result est déjà connu,
        # évite un round-trip .update() séparé. bulkImportId permet à /results de
        # retrouver ces lignes par FK indexée plutôt qu'une fenêtre temporelle.
        application = await db.creditapplication.create(
            data={
                "clientId": client.id,
                "agentId": agent_id,
                "institutionId": institution_id,
                "projectId": project_id,
                "bulkImportId": import_id,
                "source": "IMPORT",
                "statut": "SCORE",
            }
        )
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
        await audit.log(
            user_id=agent_id,
            action="import_scoring",
            entite="Score",
            entite_id=score.id,
            donnees_apres={
                "customerId": client_id_str,
                "classeRisque": score_result.classe_risque,
                "nMonths": score_result.n_months_used,
                "modelVersion": score_result.model_version,
            },
        )

    # Filet de sécurité global : même avec le wait_for(45s) par client, un blocage au
    # niveau du pool de connexions lui-même (pas d'une requête individuelle) pourrait en
    # théorie geler asyncio.gather. Timeout large mais fini, proportionnel au volume,
    # pour garantir que le job finit toujours par sortir de "en_cours".
    overall_timeout = max(300.0, len(groups) * 3.0)
    try:
        await asyncio.wait_for(
            asyncio.gather(*(process_one(cid, cdf) for cid, cdf in groups)),
            timeout=overall_timeout,
        )
    except asyncio.TimeoutError:
        restants = len(groups) - completed
        nb_erreurs += restants
        erreurs_detail.append(
            {"erreur": f"Import interrompu après {overall_timeout:.0f}s — {restants} client(s) non traités."}
        )
        logger.error("Import %s interrompu par le timeout global (%ss)", import_id, overall_timeout)

    await db.bulkimport.update(
        where={"id": import_id},
        data={
            "statut": "termine",
            "erreursDetail": Json(erreurs_detail),
            "nbSucces": nb_succes,
            "nbErreurs": nb_erreurs,
        },
    )


@router.post("", response_model=BulkImportOut, status_code=status.HTTP_201_CREATED)
async def create_import(
    background_tasks: BackgroundTasks,
    file: UploadFile,
    projectId: str | None = Form(default=None),
    prompt: str | None = Form(default=None),
    profile: Profile = Depends(get_current_profile),
    scoring: ScoringServiceV21 = Depends(get_scoring_service_v21),
    explanation: ExplanationService = Depends(get_explanation_service),
    audit: AuditService = Depends(get_audit_service),
) -> BulkImportOut:
    if not file.filename or not file.filename.lower().endswith((".csv", ".xlsx", ".xls")):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Format attendu : CSV ou Excel"
        )

    if projectId:
        project = await db.project.find_unique(where={"id": projectId})
        if project is None or project.ownerId != profile.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projet introuvable")

    directive = parse_directive(prompt)

    contents = await file.read()
    bulk_import = await db.bulkimport.create(
        data={
            "institutionId": profile.institutionId,
            "uploadedBy": profile.id,
            "projectId": projectId,
            "fichierOriginal": file.filename,
            "fichierContenu": Base64.encode(contents),
            "prompt": prompt,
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
        projectId,
        directive,
        scoring,
        explanation,
        audit,
    )

    # La directive n'est pas persistée : on la renvoie dans la réponse de création
    # pour que le frontend narre précisément ce qui va être scoré.
    out = BulkImportOut.model_validate(bulk_import)
    out.row_limit = directive.limit
    out.row_offset = directive.offset
    out.sample_size = directive.sample
    return out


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


@router.post("/{import_id}/reanalyze", response_model=BulkImportOut, status_code=status.HTTP_201_CREATED)
async def reanalyze_import(
    import_id: str,
    background_tasks: BackgroundTasks,
    payload: ReanalyzeImportIn | None = None,
    full: bool = False,
    profile: Profile = Depends(get_current_profile),
    scoring: ScoringServiceV21 = Depends(get_scoring_service_v21),
    explanation: ExplanationService = Depends(get_explanation_service),
    audit: AuditService = Depends(get_audit_service),
) -> BulkImportOut:
    """Relance le scoring sur le même fichier qu'un import précédent — déclenché
    depuis le chat ("réanalyse le fichier") ou depuis le sidebar résultats
    ("Scorer tout le fichier", `full=True`). Crée un NOUVEL import (même
    pipeline que create_import) plutôt que d'écraser l'ancien : les deux runs
    restent visibles dans l'historique, cohérent avec la traçabilité exigée
    (CLAUDE.md #1) — on ne perd jamais une analyse passée.

    `full=True` ignore la directive de l'import d'origine (ex. "les 10 premiers
    enregistrements") et score l'intégralité du fichier — utilisé quand une
    analyse partielle ne couvre pas tous les dossiers du fichier."""
    original = await db.bulkimport.find_unique(where={"id": import_id})
    if original is None or original.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import introuvable")
    if original.fichierContenu is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le fichier original de cet import n'est plus disponible — réimportez-le manuellement.",
        )

    raw_contents = original.fichierContenu.decode()
    new_prompt = payload.prompt if payload else None
    # Réanalyse = même instruction que l'import d'origine (même sous-ensemble),
    # sauf si `full` demande explicitement d'ignorer cette directive, ou si le
    # chat fournit une nouvelle directive ciblée ("lignes 50 à 150").
    directive = directive_for_reanalysis(original.prompt, full=full, new_prompt=new_prompt)
    effective_prompt = prompt_for_reanalysis(original.prompt, new_prompt=new_prompt, full=full)
    bulk_import = await db.bulkimport.create(
        data={
            "institutionId": profile.institutionId,
            "uploadedBy": profile.id,
            "projectId": original.projectId,
            "fichierOriginal": original.fichierOriginal,
            "fichierContenu": Base64.encode(raw_contents),
            "prompt": effective_prompt,
            "statut": "en_attente",
        }
    )

    background_tasks.add_task(
        _process_bulk_import,
        bulk_import.id,
        raw_contents,
        original.fichierOriginal,
        profile.id,
        profile.institutionId,
        original.projectId,
        directive,
        scoring,
        explanation,
        audit,
    )

    out = BulkImportOut.model_validate(bulk_import)
    out.row_limit = directive.limit
    out.row_offset = directive.offset
    out.sample_size = directive.sample
    return out


@router.get("/{import_id}/results")
async def get_import_results(
    import_id: str, profile: Profile = Depends(get_current_profile)
) -> dict:
    """Résultats consolidés d'un import — utilisé par ResultsView côté frontend."""
    bulk_import = await db.bulkimport.find_unique(where={"id": import_id})
    if bulk_import is None or bulk_import.institutionId != profile.institutionId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import introuvable")

    # FK directe (bulkImportId, indexée) — précis et rapide, contrairement à l'ancienne
    # heuristique par fenêtre temporelle qui pouvait mélanger des lignes d'autres imports
    # et devenait très lente sur les gros volumes (join non borné).
    applications = await db.creditapplication.find_many(
        where={"bulkImportId": import_id},
        include={"client": True, "score": True},
        order={"createdAt": "asc"},
    )

    rows = [
        {
            "id": app.id,
            "clientNom": app.client.nom if app.client else "—",
            "referenceExterne": app.client.referenceExterne if app.client else None,
            "classeRisque": app.score.classeRisque if app.score else "standard",
            "probaGood": app.score.probaGood if app.score else 0.0,
            "probaStandard": app.score.probaStandard if app.score else 0.0,
            "probaPoor": app.score.probaPoor if app.score else 0.0,
            "recommandation": app.score.recommandation if app.score else "—",
        }
        for app in applications
        if app.score is not None
    ]
    return {
        "import": BulkImportOut.model_validate(bulk_import).model_dump(mode="json"),
        "rows": rows,
    }
