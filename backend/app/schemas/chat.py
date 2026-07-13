from typing import Literal

from pydantic import BaseModel, Field

ChatRole = Literal["user", "assistant"]

# Modèles Cerebras exposés au frontend — vérifiés disponibles pour cette clé via
# GET https://api.cerebras.ai/v1/models (la liste dépend du compte/tier, ne pas
# deviner : re-interroger cet endpoint si la clé change).
AllowedModel = Literal[
    "gpt-oss-120b",
    "gemma-4-31b",
    "zai-glm-4.7",
]


class ChatMessageIn(BaseModel):
    role: ChatRole
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    messages: list[ChatMessageIn] = Field(min_length=1, max_length=50)
    model: AllowedModel | None = None


class ChatResponse(BaseModel):
    reply: str
    model: str
