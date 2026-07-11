from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class BulkImportOut(BaseModel):
    id: str
    institution_id: str = Field(alias="institutionId")
    uploaded_by: str = Field(alias="uploadedBy")
    fichier_original: str = Field(alias="fichierOriginal")
    statut: str
    nb_lignes_total: int = Field(alias="nbLignesTotal")
    nb_succes: int = Field(alias="nbSucces")
    nb_erreurs: int = Field(alias="nbErreurs")
    erreurs_detail: list[dict] | None = Field(default=None, alias="erreursDetail")
    created_at: datetime = Field(alias="createdAt")

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)
