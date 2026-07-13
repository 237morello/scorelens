"""Explication du score — texte générique basé sur les facteurs SHAP (sans dépendance Ollama)."""

from pydantic import BaseModel

from app.services.scoring_service_v21 import ScoreResultV21


class ExplanationResult(BaseModel):
    texte_fr: str
    facteurs_cles: list[dict]


class ExplanationService:
    """Service d'explication — retourne un texte générique basé sur les SHAP values."""

    def __init__(self) -> None:
        pass

    @staticmethod
    def _build_explanation(score: ScoreResultV21) -> str:
        """Explication textuelle simple basée sur la classe, la recommandation et les facteurs SHAP."""
        classe_labels = {
            "good": "Bon",
            "standard": "Standard",
            "poor": "Mauvais",
        }
        classe = classe_labels.get(score.classe_risque, score.classe_risque.title())

        recomm_labels = {
            "approuver": "approuver",
            "rejeter": "rejeter",
            "revision_manuelle": "revoir manuellement",
        }
        recomm = recomm_labels.get(score.recommandation, score.recommandation)

        facteurs_text = ""
        if score.facteurs_cles:
            top_3 = score.facteurs_cles[:3]
            facteurs_list = ", ".join(f"{f['feature']}" for f in top_3)
            facteurs_text = f" Principaux facteurs : {facteurs_list}."
        else:
            facteurs_text = " Aucun facteur dominant identifié."

        escalade_text = (
            " ⚠️ Ce dossier dépasse le seuil d'alerte et nécessite une revue renforcée."
            if score.escalade
            else ""
        )

        return (
            f"Client classé {classe} avec recommandation de {recomm}. "
            f"Probabilités : Good {score.proba_good:.0%}, Standard {score.proba_standard:.0%}, "
            f"Poor {score.proba_poor:.0%}.{facteurs_text}{escalade_text}"
        )

    async def generate(self, score: ScoreResultV21) -> ExplanationResult:
        """Génère une explication textuelle et retourne les facteurs SHAP."""
        return ExplanationResult(
            texte_fr=self._build_explanation(score),
            facteurs_cles=score.facteurs_cles,
        )
