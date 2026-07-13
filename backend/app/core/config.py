from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Supabase
    supabase_url: str
    # URL du JWKS pour vérifier les JWT signés en ES256/RS256 (nouveau format Supabase).
    supabase_jwks_url: str

    # Prisma / Postgres — lues directement par le client Prisma via DATABASE_URL,
    # exposées ici uniquement si le code applicatif en a besoin explicitement.
    database_url: str

    # Cerebras (assistant chat — API compatible OpenAI)
    cerebras_api_key: str = ""
    cerebras_model: str = "llama-3.1-8b"

    # Modèle ML v2.1 (Frank & Hall ordinal sur agrégations client) — seul modèle en service.
    ml_model_v21_path: str = "app/ml/model_v2_1.joblib"
    ml_model_v21_version: str = "v2.1-customer-aggregated-ordinal"

    # CORS
    frontend_origin: str = "http://localhost:5173"


@lru_cache
def get_settings() -> Settings:
    return Settings()
