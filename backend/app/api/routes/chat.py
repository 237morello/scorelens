"""Chat Groq — assistant conversationnel générique, indépendant du scoring.

Contrairement aux autres routes, on ne demande PAS de Profile lié pour ne pas
bloquer un nouvel utilisateur qui n'a pas encore été onboardé côté ScoreLens.
Un JWT Supabase valide suffit — l'IA n'accède à aucune donnée métier.
"""

import json

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.api.deps import get_chat_service
from app.core.security import SupabaseUser, decode_supabase_jwt
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.chat_service import ChatService, ChatServiceError

router = APIRouter()
bearer_scheme = HTTPBearer()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> SupabaseUser:
    """Vérifie uniquement le JWT — ne charge pas de Profile."""
    return decode_supabase_jwt(credentials.credentials)


@router.post("", response_model=ChatResponse)
async def send_chat_message(
    payload: ChatRequest,
    chat_service: ChatService = Depends(get_chat_service),
    _user: SupabaseUser = Depends(get_current_user),
) -> ChatResponse:
    try:
        reply, model_used = await chat_service.send(payload.messages, payload.model)
    except ChatServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    return ChatResponse(reply=reply, model=model_used)


@router.post("/stream")
async def stream_chat_message(
    payload: ChatRequest,
    chat_service: ChatService = Depends(get_chat_service),
    _user: SupabaseUser = Depends(get_current_user),
) -> StreamingResponse:
    """Version streaming de l'assistant — réponse SSE (`text/event-stream`).

    Chaque événement est une ligne `data: {json}` :
      - `{"delta": "..."}` fragment de texte à concaténer ;
      - `{"error": "..."}` si l'appel Cerebras échoue en cours de route ;
      - `{"done": true, "model": "..."}` en fin de flux.
    """
    model_used = chat_service.resolve_model(payload.model)

    async def event_generator():
        try:
            async for delta in chat_service.stream(payload.messages, payload.model):
                yield f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n"
        except ChatServiceError as exc:
            yield f"data: {json.dumps({'error': str(exc)}, ensure_ascii=False)}\n\n"
            return
        yield f"data: {json.dumps({'done': True, 'model': model_used}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
