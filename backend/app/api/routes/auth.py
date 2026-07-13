"""Bootstrap du profil ScoreLens — appelé une fois par le frontend juste après connexion.

ScoreLens est single-tenant en v1 (CLAUDE.md §Contexte) : il n'existe qu'une
seule Institution. Au premier login d'un utilisateur Supabase sans Profile
correspondant, on la crée (ou réutilise celle déjà existante) et on lui
attache un nouveau Profile. Idempotent — un appel répété renvoie simplement
le Profile déjà créé sans effet de bord.

Le premier utilisateur à se connecter devient ADMIN_INSTITUTION ; les suivants
AGENT_CREDIT. C'est un choix pragmatique pour le mode single-tenant — à
revoir si un vrai flux d'invitation multi-utilisateurs est ajouté.
"""

from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.security import SupabaseUser, decode_supabase_jwt
from app.db import db
from app.schemas.auth import ProfileOut
from app.services.audit_service import AuditService
from app.api.deps import get_audit_service

router = APIRouter()
bearer_scheme = HTTPBearer()

DEFAULT_INSTITUTION_NAME = "ScoreLens"


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> SupabaseUser:
    return decode_supabase_jwt(credentials.credentials)


@router.post("/bootstrap", response_model=ProfileOut)
async def bootstrap_profile(
    user: SupabaseUser = Depends(get_current_user),
    audit: AuditService = Depends(get_audit_service),
) -> ProfileOut:
    existing = await db.profile.find_unique(where={"id": user.id})
    if existing is not None:
        return ProfileOut.model_validate(existing)

    institution = await db.institution.find_first(order={"createdAt": "asc"})
    is_first_user = institution is None
    if institution is None:
        institution = await db.institution.create(
            data={"nom": DEFAULT_INSTITUTION_NAME, "type": "banque"}
        )

    display_name = (user.raw_claims.get("user_metadata") or {}).get("nom") or (
        user.email.split("@")[0] if user.email else "Utilisateur"
    )

    profile = await db.profile.create(
        data={
            "id": user.id,
            "institutionId": institution.id,
            "nom": display_name,
            "role": "ADMIN_INSTITUTION" if is_first_user else "AGENT_CREDIT",
        }
    )
    await audit.log(
        user_id=profile.id,
        action="creation",
        entite="Profile",
        entite_id=profile.id,
        donnees_apres={"institutionId": institution.id, "role": profile.role},
    )
    return ProfileOut.model_validate(profile)
