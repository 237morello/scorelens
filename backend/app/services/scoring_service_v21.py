"""ScoringService v2.1 — modèle Frank & Hall ordinal sur agrégations client.

Charge model_v2_1.joblib (squelette portable, voir app.ml.ordinal_pipeline),
transforme un historique client (N snapshots mensuels) en features agrégées,
appelle le pipeline, retourne classe + probabilités + facteurs SHAP +
recommandation métier.
"""

from __future__ import annotations

import logging
from pathlib import Path

import numpy as np
import pandas as pd
import shap
from sklearn.calibration import CalibratedClassifierCV
from xgboost import XGBClassifier

logger = logging.getLogger(__name__)

from app.ml.customer_aggregation import aggregate_per_customer, prepare_credit_data
from app.ml.ordinal_pipeline import OrdinalPipeline, load_portable_artifact
from app.schemas.scoring_v2 import (
    ClientHistoryPayload,
    Recommandation,
    ScoreResultV21,
)

TEMP_CUSTOMER_ID = "__scoring_request__"


class ModelNotLoadedError(RuntimeError):
    pass


class ScoringServiceV21:
    """Service de scoring pour le modèle v2.1 (Frank & Hall + agrégations)."""

    def __init__(self, model_path: str, model_version: str) -> None:
        self.model_version = model_version
        self._artifact: dict | None = None
        self._explainers: list[shap.TreeExplainer] = []
        self._shap_feature_names: list[str] = []

        path = Path(model_path)
        if not path.exists():
            logger.warning(
                "Modèle v2.1 introuvable à %s — le service démarre sans lui.",
                path,
            )
            return

        try:
            artifact = load_portable_artifact(path)
        except Exception as exc:
            logger.error(
                "Impossible de charger le modèle v2.1 (%s) — Erreur : %s",
                path,
                exc,
            )
            return
        self._artifact = artifact
        try:
            self._setup_shap_explainers(artifact)
        except Exception as exc:
            logger.error("SHAP explainers v2.1 indisponibles : %s", exc)
            self._explainers = []

    def _setup_shap_explainers(self, artifact: dict) -> None:
        """Un TreeExplainer par binaire Frank & Hall. Chaque binaire est un
        CalibratedClassifierCV qui contient N sub-estimators (isotonic CV) ;
        on prend le premier XGBoost sous-jacent — approximation raisonnable
        pour l'explication car les N calibrations partagent la même structure.
        """
        pipeline: OrdinalPipeline = artifact["pipeline"]
        preprocessor = pipeline.preprocessor_
        numeric_features = artifact["numeric_features"]
        categorical_features = artifact["categorical_features"]

        cat_transformer = preprocessor.named_transformers_.get("cat")
        if cat_transformer is not None and hasattr(cat_transformer, "named_steps"):
            cat_names = list(cat_transformer.named_steps["ohe"].get_feature_names_out(categorical_features))
        else:
            cat_names = []
        self._shap_feature_names = list(numeric_features) + cat_names

        self._explainers = []
        for est in pipeline.estimators_:
            if isinstance(est, CalibratedClassifierCV) and est.calibrated_classifiers_:
                base = est.calibrated_classifiers_[0].estimator
                if isinstance(base, XGBClassifier):
                    self._explainers.append(shap.TreeExplainer(base))

    def _aggregate_history(
        self, payload: ClientHistoryPayload
    ) -> tuple[pd.DataFrame, int]:
        """Transforme l'historique en 1 ligne agrégée alignée sur les features du modèle."""
        rows = []
        for snap in payload.historique_mensuel:
            row = snap.model_dump()
            row["customer_id"] = TEMP_CUSTOMER_ID
            rows.append(row)
        raw = pd.DataFrame(rows)

        cleaned = prepare_credit_data(raw)
        aggregated = aggregate_per_customer(cleaned)

        # Aligne les colonnes sur celles attendues par le modèle
        assert self._artifact is not None
        expected = self._artifact["features"]
        missing = [c for c in expected if c not in aggregated.columns]
        for c in missing:
            aggregated[c] = np.nan
        model_input = aggregated[expected]
        return model_input, len(payload.historique_mensuel)

    def predict(self, payload: ClientHistoryPayload) -> ScoreResultV21:
        if self._artifact is None:
            raise ModelNotLoadedError(
                "Modèle v2.1 non chargé — placer model_v2_1.joblib à l'emplacement configuré."
            )

        model_input, n_months = self._aggregate_history(payload)

        pipeline: OrdinalPipeline = self._artifact["pipeline"]
        classes = list(pipeline.classes_)
        proba = pipeline.predict_proba(model_input)[0]
        predicted_label = str(pipeline.predict(model_input)[0])

        proba_by_class = {label: float(proba[idx]) for idx, label in enumerate(classes)}
        proba_poor = proba_by_class["Poor"]

        threshold = self._artifact["poor_operational_metrics"]["poor_alert_threshold"]
        is_rejected = predicted_label == "Poor"
        is_risky = proba_poor >= threshold
        escalade = is_risky and not is_rejected

        recommandation: Recommandation
        if is_rejected:
            recommandation = "rejeter"
        elif is_risky or predicted_label == "Standard":
            recommandation = "revision_manuelle"
        else:
            recommandation = "approuver"

        return ScoreResultV21(
            classe_risque=predicted_label.lower(),  # type: ignore[arg-type]
            proba_good=proba_by_class["Good"],
            proba_standard=proba_by_class["Standard"],
            proba_poor=proba_poor,
            recommandation=recommandation,
            escalade=escalade,
            facteurs_cles=self._top_facteurs_shap(model_input),
            model_version=self.model_version,
            n_months_used=n_months,
        )

    def _top_facteurs_shap(self, model_input: pd.DataFrame, top_n: int = 5) -> list[dict]:
        """Facteurs qui poussent le plus vers "Poor" pour CE client.

        Frank & Hall utilise 2 binaires : binaire_1 = P(y>Good), binaire_2 = P(y>Standard).
        Le binaire_2 discrimine directement Poor vs {Good,Standard}, on prend ses
        SHAP values comme "importance vers Poor" — approximation raisonnable qui
        reste alignée sur ce que voit un analyste crédit.
        """
        if not self._explainers or self._artifact is None:
            return []

        pipeline: OrdinalPipeline = self._artifact["pipeline"]
        transformed = pipeline.preprocessor_.transform(model_input)

        # binaire_2 = "y > Standard" = classification Poor
        poor_explainer = self._explainers[-1]
        shap_values = poor_explainer.shap_values(transformed)
        if isinstance(shap_values, list):
            shap_row = shap_values[1][0]  # classe positive
        elif shap_values.ndim == 3:
            shap_row = shap_values[0, :, 1]
        else:
            shap_row = shap_values[0]

        top_indices = np.argsort(shap_row)[::-1][:top_n]
        return [
            {"feature": self._shap_feature_names[idx], "impact": round(float(shap_row[idx]), 4)}
            for idx in top_indices
        ]
