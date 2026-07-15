from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.scoring_v2 import CreditMix, MonthlySnapshot, PaymentBehaviour, PaymentOfMinAmount


class ClientFeatures(BaseModel):
    """Saisie du formulaire manuel (14 champs) — un snapshot unique, expansé
    en interne sur MIN_HISTORY_MONTHS mois pour le scoring v2.1 (voir
    `applications.py::_expand_single_snapshot`). Les types réutilisent les
    Literal de `scoring_v2` pour rester cohérents avec MonthlySnapshot.
    """

    age: float
    annual_income: float
    monthly_inhand_salary: float
    outstanding_debt: float
    total_emi_per_month: float
    credit_utilization_ratio: float
    interest_rate: float
    delay_from_due_date: float
    num_of_delayed_payment: float
    credit_history_months: float
    num_credit_inquiries: float
    credit_mix: CreditMix
    payment_of_min_amount: PaymentOfMinAmount
    payment_behaviour: PaymentBehaviour


class ClientCreate(BaseModel):
    reference_externe: str | None = Field(default=None, alias="referenceExterne")
    nom: str = Field(min_length=1, max_length=200)
    # Verrouillé sur le pipeline d'entraînement (data-project/eda_scoring.ipynb) —
    # revenusMensuels/chargesMensuelles sont dérivés côté serveur à partir de ces champs.
    historique_paiement: ClientFeatures = Field(alias="historiquePaiement")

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


class ClientDetailOut(BaseModel):
    """Détail complet d'un client, historique mensuel inclus — utilisé par le
    drawer d'édition (GET /api/applications/{id}). Construit manuellement dans
    la route à partir de Client.historiquePaiement (pas de from_attributes :
    le JSON stocké ne correspond pas 1:1 aux champs Prisma)."""

    id: str
    nom: str
    reference_externe: str | None = Field(default=None, alias="referenceExterne")
    historique_mensuel: list[MonthlySnapshot] = Field(alias="historiqueMensuel")

    model_config = ConfigDict(populate_by_name=True)
