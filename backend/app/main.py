from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import applications, clients, imports, scores
from app.core.config import get_settings
from app.db import db
from app.services.audit_service import AuditService
from app.services.explanation_service import ExplanationService
from app.services.scoring_service import ScoringService


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()

    await db.connect()

    app.state.scoring_service = ScoringService(
        model_path=settings.ml_model_path,
        model_version=settings.ml_model_version,
    )
    app.state.explanation_service = ExplanationService(
        host=settings.ollama_host,
        model=settings.ollama_model,
    )
    app.state.audit_service = AuditService(db)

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

app.include_router(clients.router, prefix="/api/clients", tags=["clients"])
app.include_router(applications.router, prefix="/api/applications", tags=["applications"])
app.include_router(scores.router, prefix="/api/scores", tags=["scores"])
app.include_router(imports.router, prefix="/api/imports", tags=["imports"])


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
