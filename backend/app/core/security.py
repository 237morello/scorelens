import jwt
from fastapi import HTTPException, status

from app.core.config import get_settings


class SupabaseUser:
    def __init__(self, id: str, email: str | None, raw_claims: dict):
        self.id = id
        self.email = email
        self.raw_claims = raw_claims


def decode_supabase_jwt(token: str) -> SupabaseUser:
    """Vérifie et décode un JWT émis par Supabase Auth (algorithme HS256, secret projet)."""
    settings = get_settings()
    try:
        claims = jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token invalide ou expiré",
        ) from exc

    return SupabaseUser(id=claims["sub"], email=claims.get("email"), raw_claims=claims)
