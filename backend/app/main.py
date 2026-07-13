import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from prisma.errors import PrismaError

from app.api.routes import applications, auth, chat, clients, imports, projects, scores
from app.core.config import get_settings
from app.db import db
from app.services.audit_service import AuditService
from app.services.chat_service import ChatService
from app.services.explanation_service import ExplanationService
from app.services.scoring_service_v21 import ScoringServiceV21

logger = logging.getLogger(__name__)

# Le pooler Supabase a des indisponibilités transitoires ponctuelles (P1001) —
# sans retry, un seul aléa réseau au démarrage tue tout le process et oblige
# à relancer uvicorn à la main. Backoff exponentiel court avant d'abandonner.
_DB_CONNECT_RETRIES = 5
_DB_CONNECT_BACKOFF_SECONDS = 1.0


async def _connect_with_retry() -> None:
    for attempt in range(1, _DB_CONNECT_RETRIES + 1):
        try:
            await db.connect()
            return
        except PrismaError as exc:
            if attempt == _DB_CONNECT_RETRIES:
                raise
            wait = _DB_CONNECT_BACKOFF_SECONDS * (2 ** (attempt - 1))
            logger.warning(
                "Connexion DB échouée (tentative %d/%d) : %s — nouvel essai dans %.0fs",
                attempt,
                _DB_CONNECT_RETRIES,
                exc,
                wait,
            )
            await asyncio.sleep(wait)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()

    await _connect_with_retry()

    # Seul modèle en service — v2.1 (Frank & Hall ordinal sur agrégations client).
    app.state.scoring_service_v21 = ScoringServiceV21(
        model_path=settings.ml_model_v21_path,
        model_version=settings.ml_model_v21_version,
    )
    app.state.explanation_service = ExplanationService()
    app.state.audit_service = AuditService(db)
    app.state.chat_service = ChatService(
        api_key=settings.cerebras_api_key,
        model=settings.cerebras_model,
    )

    yield

    await db.disconnect()


app = FastAPI(title="ScoreLens API", version="0.1.0", lifespan=lifespan)

settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(clients.router, prefix="/api/clients", tags=["clients"])
app.include_router(applications.router, prefix="/api/applications", tags=["applications"])
app.include_router(scores.router, prefix="/api/scores", tags=["scores"])
app.include_router(imports.router, prefix="/api/imports", tags=["imports"])
app.include_router(projects.router, prefix="/api/projects", tags=["projects"])
app.include_router(chat.router, prefix="/api/chat", tags=["chat"])


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
