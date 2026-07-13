"""Chat Cerebras — assistant conversationnel générique, via API compatible OpenAI.

La clé API Cerebras ne doit jamais transiter côté frontend, tout appel passe
par ce service (Cerebras expose une API OpenAI-compatible sur https://api.cerebras.ai/v1).
"""

import json
import logging
from collections.abc import AsyncIterator

import httpx

from app.schemas.chat import ChatMessageIn

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "Tu es l'assistant ScoreLens, un assistant conversationnel généraliste "
    "intégré au dashboard d'une application de scoring crédit. "
    "Réponds toujours en français, de façon concise et professionnelle."
)


class ChatServiceError(RuntimeError):
    """Erreur remontée au routeur pour une réponse 502 propre."""


class ChatService:
    def __init__(self, api_key: str, model: str) -> None:
        self._api_key = api_key
        self._default_model = model

    def resolve_model(self, model: str | None) -> str:
        """Modèle effectivement utilisé pour une requête (explicite ou défaut)."""
        return model or self._default_model

    def _build_messages(self, messages: list[ChatMessageIn]) -> list[dict[str, str]]:
        return [{"role": "system", "content": SYSTEM_PROMPT}] + [
            {"role": message.role, "content": message.content} for message in messages
        ]

    async def send(
        self, messages: list[ChatMessageIn], model: str | None = None
    ) -> tuple[str, str]:
        if not self._api_key:
            raise ChatServiceError(
                "CEREBRAS_API_KEY absent — configurer la variable d'environnement backend."
            )

        chosen_model = model or self._default_model
        payload_messages = self._build_messages(messages)

        try:
            async with httpx.AsyncClient(
                base_url="https://api.cerebras.ai/v1", timeout=30.0
            ) as client:
                response = await client.post(
                    "/chat/completions",
                    headers={"Authorization": f"Bearer {self._api_key}"},
                    json={"model": chosen_model, "messages": payload_messages},
                )
        except httpx.HTTPError as exc:
            logger.exception("Cerebras HTTP error")
            raise ChatServiceError(f"Cerebras inaccessible : {exc}") from exc

        if response.status_code >= 400:
            logger.error("Cerebras %s: %s", response.status_code, response.text[:500])
            raise ChatServiceError(
                f"Cerebras a répondu {response.status_code} — vérifier la clé et le modèle."
            )

        data = response.json()
        reply = data["choices"][0]["message"]["content"].strip()
        return reply, chosen_model

    async def stream(
        self, messages: list[ChatMessageIn], model: str | None = None
    ) -> AsyncIterator[str]:
        """Diffuse la réponse token par token (Cerebras `stream: true`, SSE
        OpenAI-compatible). Yield chaque fragment de texte au fur et à mesure.
        Lève ChatServiceError avant le premier yield si l'appel échoue."""
        if not self._api_key:
            raise ChatServiceError(
                "CEREBRAS_API_KEY absent — configurer la variable d'environnement backend."
            )

        chosen_model = model or self._default_model
        payload = {
            "model": chosen_model,
            "messages": self._build_messages(messages),
            "stream": True,
        }

        try:
            async with httpx.AsyncClient(
                base_url="https://api.cerebras.ai/v1",
                timeout=httpx.Timeout(30.0, read=120.0),
            ) as client:
                async with client.stream(
                    "POST",
                    "/chat/completions",
                    headers={"Authorization": f"Bearer {self._api_key}"},
                    json=payload,
                ) as response:
                    if response.status_code >= 400:
                        body = await response.aread()
                        logger.error(
                            "Cerebras stream %s: %s", response.status_code, body[:500]
                        )
                        raise ChatServiceError(
                            f"Cerebras a répondu {response.status_code} — vérifier la clé et le modèle."
                        )

                    async for line in response.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        data = line[len("data:") :].strip()
                        if not data or data == "[DONE]":
                            if data == "[DONE]":
                                break
                            continue
                        try:
                            chunk = json.loads(data)
                            delta = chunk["choices"][0]["delta"].get("content")
                        except (json.JSONDecodeError, KeyError, IndexError):
                            continue
                        if delta:
                            yield delta
        except httpx.HTTPError as exc:
            logger.exception("Cerebras stream HTTP error")
            raise ChatServiceError(f"Cerebras inaccessible : {exc}") from exc
