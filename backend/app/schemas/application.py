from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.client import ClientCreate, ClientDetailOut
from app.schemas.score import ScoreOut


class SourceEnum(str, Enum):
    FORMULAIRE = "FORMULAIRE"
    IMPORT = "IMPORT"


class StatutEnum(str, Enum):
    EN_ATTENTE = "EN_ATTENTE"
    SCORE = "SCORE"
    APPROUVE = "APPROUVE"
    REJETE = "REJETE"
    EN_REVISION = "EN_REVISION"


class ApplicationCreate(BaseModel):
    """Flux A — création d'un dossier via formulaire : client + dossier en une requête."""

    client: ClientCreate
    source: SourceEnum = SourceEnum.FORMULAIRE
    project_id: str | None = Field(default=None, alias="projectId")

    model_config = ConfigDict(populate_by_name=True)


class ApplicationOut(BaseModel):
    id: str
    client_id: str = Field(alias="clientId")
    agent_id: str = Field(alias="agentId")
    institution_id: str = Field(alias="institutionId")
    source: SourceEnum
    statut: StatutEnum
    created_at: datetime = Field(alias="createdAt")

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class ApplicationDetailOut(ApplicationOut):
    """Réponse du flux A — dossier + résultat de scoring dans la même charge utile."""

    score: ScoreOut | None = None
    # Détail client (historique mensuel inclus) — peuplé manuellement par la route,
    # utilisé par le drawer d'édition. None tant que non explicitement demandé.
    client: ClientDetailOut | None = None
