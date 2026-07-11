from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Supabase
    supabase_url: str
    supabase_jwt_secret: str

    # Prisma / Postgres — lues directement par le client Prisma via DATABASE_URL,
    # exposées ici uniquement si le code applicatif en a besoin explicitement.
    database_url: str

    # Ollama (explications FR)
    ollama_host: str = "http://localhost:11434"
    ollama_model: str = "llama3.1"

    # Modèle ML
    ml_model_path: str = "app/ml/model.pkl"
    ml_model_version: str = "dev"

    # CORS
    frontend_origin: str = "http://localhost:5173"


@lru_cache
def get_settings() -> Settings:
    return Settings()
