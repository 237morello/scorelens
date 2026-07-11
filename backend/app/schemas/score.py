from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ClasseRisque = Literal["good", "standard", "poor"]
Recommandation = Literal["approuver", "rejeter", "revision_manuelle"]


class ExplanationOut(BaseModel):
    id: str
    texte_fr: str = Field(alias="texteFr")
    facteurs_cles: list[dict] = Field(alias="facteursCles")
    created_at: datetime = Field(alias="createdAt")

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class ScoreOut(BaseModel):
    id: str
    application_id: str = Field(alias="applicationId")
    classe_risque: ClasseRisque = Field(alias="classeRisque")
    proba_good: float = Field(alias="probaGood")
    proba_standard: float = Field(alias="probaStandard")
    proba_poor: float = Field(alias="probaPoor")
    recommandation: Recommandation
    model_version: str = Field(alias="modelVersion")
    created_at: datetime = Field(alias="createdAt")
    explanation: ExplanationOut | None = None

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)
