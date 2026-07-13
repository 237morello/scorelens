from functools import lru_cache

import jwt
from fastapi import HTTPException, status
from jwt import PyJWKClient

from app.core.config import get_settings


class SupabaseUser:
    def __init__(self, id: str, email: str | None, raw_claims: dict):
        self.id = id
        self.email = email
        self.raw_claims = raw_claims


@lru_cache
def _jwks_client() -> PyJWKClient:
    """PyJWKClient met en cache les clés récupérées — instancié une seule fois par process."""
    settings = get_settings()
    return PyJWKClient(settings.supabase_jwks_url)


def decode_supabase_jwt(token: str) -> SupabaseUser:
    """Vérifie et décode un JWT Supabase (JWKS asymétrique — ES256 sur les nouveaux projets)."""
    try:
        signing_key = _jwks_client().get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token invalide ou expiré",
        ) from exc

    return SupabaseUser(id=claims["sub"], email=claims.get("email"), raw_claims=claims)
