from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class HistoriquePaiementEntry(BaseModel):
    """Une entrée de l'historique de paiement — structure alignée sur les features du modèle XGBoost.

    TODO(pipeline ML): verrouiller les champs exacts une fois le pipeline d'entraînement partagé.
    """

    model_config = ConfigDict(extra="allow")


class ClientCreate(BaseModel):
    reference_externe: str | None = Field(default=None, alias="referenceExterne")
    nom: str = Field(min_length=1, max_length=200)
    revenus_mensuels: float = Field(alias="revenusMensuels", ge=0)
    charges_mensuelles: float = Field(alias="chargesMensuelles", ge=0)
    historique_paiement: list[HistoriquePaiementEntry] = Field(alias="historiquePaiement")

    model_config = ConfigDict(populate_by_name=True)


class ClientOut(BaseModel):
    id: str
    institution_id: str = Field(alias="institutionId")
    reference_externe: str | None = Field(default=None, alias="referenceExterne")
    nom: str
    revenus_mensuels: float = Field(alias="revenusMensuels")
    charges_mensuelles: float = Field(alias="chargesMensuelles")
    created_at: datetime = Field(alias="createdAt")

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)
