from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class BulkImportOut(BaseModel):
    id: str
    institution_id: str = Field(alias="institutionId")
    uploaded_by: str = Field(alias="uploadedBy")
    fichier_original: str = Field(alias="fichierOriginal")
    statut: str
    nb_lignes_total: int = Field(alias="nbLignesTotal")
    nb_lignes_fichier: int | None = Field(default=None, alias="nbLignesFichier")
    nb_succes: int = Field(alias="nbSucces")
    nb_erreurs: int = Field(alias="nbErreurs")
    erreurs_detail: list[dict] | None = Field(default=None, alias="erreursDetail")
    created_at: datetime = Field(alias="createdAt")

    # Directive de scoring parsée depuis le prompt — non persistée, remplie
    # uniquement dans la réponse de création/réanalyse pour la narration frontend.
    row_limit: int | None = Field(default=None, alias="rowLimit")
    row_offset: int | None = Field(default=None, alias="rowOffset")
    sample_size: int | None = Field(default=None, alias="sampleSize")

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class ReanalyzeImportIn(BaseModel):
    prompt: str | None = None
