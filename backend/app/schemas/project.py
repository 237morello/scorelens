from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ProjectCreate(BaseModel):
    nom: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)


class ProjectUpdate(BaseModel):
    nom: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    archived: bool | None = None


class ProjectOut(BaseModel):
    id: str
    institution_id: str = Field(alias="institutionId")
    owner_id: str = Field(alias="ownerId")
    nom: str
    description: str | None = None
    archived: bool
    created_at: datetime = Field(alias="createdAt")
    updated_at: datetime = Field(alias="updatedAt")

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class ProjectStats(BaseModel):
    nb_applications: int
    nb_imports: int
    nb_scores: int
    last_activity: datetime | None = None
