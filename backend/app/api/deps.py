from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.security import decode_supabase_jwt
from app.db import db
from app.services.audit_service import AuditService
from app.services.chat_service import ChatService
from app.services.explanation_service import ExplanationService
from app.services.scoring_service_v21 import ScoringServiceV21
from prisma.models import Profile

bearer_scheme = HTTPBearer()


def get_scoring_service_v21(request: Request) -> ScoringServiceV21:
    return request.app.state.scoring_service_v21


def get_explanation_service(request: Request) -> ExplanationService:
    return request.app.state.explanation_service


def get_audit_service(request: Request) -> AuditService:
    return request.app.state.audit_service


def get_chat_service(request: Request) -> ChatService:
    return request.app.state.chat_service


async def get_current_profile(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> Profile:
    """Vérifie le JWT Supabase et résout le Profile (institution, rôle) associé."""
    user = decode_supabase_jwt(credentials.credentials)

    profile = await db.profile.find_unique(where={"id": user.id})
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Aucun profil ScoreLens associé à cet utilisateur",
        )
    if not profile.actif:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Profil désactivé",
        )
    return profile
