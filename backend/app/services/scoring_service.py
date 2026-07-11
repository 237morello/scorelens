"""Scoring en mémoire — appel direct au modèle XGBoost, pas de réseau (cf. SCORELENS_FONDATIONS.md §5).

STATUT : stub. Le prétraitement doit répliquer EXACTEMENT le pipeline d'entraînement
(ordre des colonnes, encodage des catégorielles). Ne pas modifier `_preprocess` sans
valider avec le pipeline d'entraînement fourni — cf. règle non négociable #3 de CLAUDE.md.
"""

from pathlib import Path
from typing import Literal

import joblib
from pydantic import BaseModel

ClasseRisque = Literal["good", "standard", "poor"]
Recommandation = Literal["approuver", "rejeter", "revision_manuelle"]

# Seuils de décision fixes en v1 (confirmé — pas de config par institution pour l'instant).
# Le champ Institution.seuils reste en réserve pour une v2 configurable.
RECOMMANDATION_PAR_CLASSE: dict[ClasseRisque, Recommandation] = {
    "good": "approuver",
    "standard": "revision_manuelle",
    "poor": "rejeter",
}


class ClientFeatures(BaseModel):
    """TODO(pipeline ML) : à remplacer par le schéma exact de features une fois le
    pipeline d'entraînement partagé (ordre des colonnes, encodage des catégorielles).
    Ne pas coder de prétraitement définitif tant que ce contrat n'est pas verrouillé.
    """

    revenus_mensuels: float
    charges_mensuelles: float
    historique_paiement: list[dict]


class ScoreResult(BaseModel):
    classe_risque: ClasseRisque
    proba_good: float
    proba_standard: float
    proba_poor: float
    recommandation: Recommandation
    facteurs_cles: list[dict]
    model_version: str


class ModelNotLoadedError(RuntimeError):
    pass


class ScoringService:
    def __init__(self, model_path: str, model_version: str) -> None:
        self.model_version = model_version
        self._model = None
        path = Path(model_path)
        if path.exists():
            self._model = joblib.load(path)
        # Pas de modèle en dev tant que le .pkl n'est pas fourni — l'app démarre quand
        # même, predict() échoue explicitement plutôt que silencieusement.

    def _preprocess(self, features: ClientFeatures):
        """TODO(pipeline ML) : répliquer ici exactement le prétraitement d'entraînement
        (ordre des colonnes, encodage). Ne rien implémenter avant validation du pipeline.
        """
        raise NotImplementedError(
            "Prétraitement en attente du pipeline d'entraînement (cf. §7 SCORELENS_FONDATIONS.md)"
        )

    def predict(self, features: ClientFeatures) -> ScoreResult:
        if self._model is None:
            raise ModelNotLoadedError(
                f"Aucun modèle chargé — placer le .pkl entraîné à l'emplacement configuré (ML_MODEL_PATH)"
            )

        vector = self._preprocess(features)
        proba_good, proba_standard, proba_poor = self._model.predict_proba(vector)[0]

        classe_risque: ClasseRisque = max(
            ("good", proba_good), ("standard", proba_standard), ("poor", proba_poor),
            key=lambda pair: pair[1],
        )[0]

        return ScoreResult(
            classe_risque=classe_risque,
            proba_good=proba_good,
            proba_standard=proba_standard,
            proba_poor=proba_poor,
            recommandation=RECOMMANDATION_PAR_CLASSE[classe_risque],
            facteurs_cles=self._top_facteurs_shap(vector),
            model_version=self.model_version,
        )

    def _top_facteurs_shap(self, vector, top_n: int = 5) -> list[dict]:
        """TODO(pipeline ML) : calcul SHAP réel une fois le modèle + prétraitement verrouillés."""
        return []
