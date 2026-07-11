"""Génération de l'explication en français via Ollama (local), à partir des facteurs SHAP."""

import httpx
from pydantic import BaseModel

from app.services.scoring_service import ScoreResult


class ExplanationResult(BaseModel):
    texte_fr: str
    facteurs_cles: list[dict]


class ExplanationService:
    def __init__(self, host: str, model: str) -> None:
        self._host = host.rstrip("/")
        self._model = model

    def _build_prompt(self, score: ScoreResult) -> str:
        return (
            "Explique en français, en 2-3 phrases claires pour un agent de crédit, "
            f"pourquoi ce dossier a été classé '{score.classe_risque}' "
            f"(recommandation : {score.recommandation}). "
            f"Facteurs clés : {score.facteurs_cles}."
        )

    async def generate(self, score: ScoreResult) -> ExplanationResult:
        prompt = self._build_prompt(score)

        async with httpx.AsyncClient(base_url=self._host, timeout=30.0) as client:
            response = await client.post(
                "/api/generate",
                json={"model": self._model, "prompt": prompt, "stream": False},
            )
            response.raise_for_status()
            data = response.json()

        return ExplanationResult(
            texte_fr=data["response"].strip(),
            facteurs_cles=score.facteurs_cles,
        )
