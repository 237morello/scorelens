"""Schémas Pydantic pour le scoring v2.1 — payload basé sur l'historique client.

Le modèle v2.1 nécessite N snapshots mensuels d'un même client (idéalement 8)
pour calculer les features temporelles (mean, std, trend, first, last, delta,
volatility). Un snapshot isolé fait sortir le modèle de sa distribution
d'entraînement et produit des prédictions non fiables — on refuse les
historiques trop courts au niveau du service.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Month = Literal[
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]
CreditMix = Literal["Bad", "Standard", "Good"]
PaymentOfMinAmount = Literal["No", "Yes"]
PaymentBehaviour = Literal[
    "High_spent_Large_value_payments",
    "High_spent_Medium_value_payments",
    "High_spent_Small_value_payments",
    "Low_spent_Large_value_payments",
    "Low_spent_Medium_value_payments",
    "Low_spent_Small_value_payments",
]

# Nombre de snapshots minimum requis. En dessous, l'agrégation temporelle
# perd son sens (std NaN, trend=0, delta=0) et le modèle sort de sa distribution.
MIN_HISTORY_MONTHS = 3


class MonthlySnapshot(BaseModel):
    """Un mois d'historique d'un client. Tous les champs sont optionnels sauf
    `month` (nécessaire à l'ordonnancement temporel) — l'imputation médiane
    et le mode s'appliquent aux valeurs manquantes.
    """

    month: Month

    # Numériques principales
    age: float | None = None
    annual_income: float | None = None
    monthly_inhand_salary: float | None = None
    outstanding_debt: float | None = None
    credit_utilization_ratio: float | None = None
    delay_from_due_date: float | None = None
    num_of_delayed_payment: float | None = None
    credit_history_months: float | None = None
    interest_rate: float | None = None
    num_credit_inquiries: float | None = None
    num_bank_accounts: float | None = None
    num_credit_card: float | None = None
    num_of_loan: float | None = None
    total_emi_per_month: float | None = None
    monthly_balance: float | None = None
    changed_credit_limit: float | None = None

    # Catégorielles
    credit_mix: CreditMix | None = None
    payment_of_min_amount: PaymentOfMinAmount | None = None
    payment_behaviour: PaymentBehaviour | None = None
    occupation: str | None = None
    type_of_loan: str | None = None

    model_config = ConfigDict(extra="ignore")


class ClientHistoryPayload(BaseModel):
    """Payload complet d'un dossier de scoring v2.1."""

    reference_externe: str = Field(min_length=1, max_length=100, alias="referenceExterne")
    nom: str = Field(min_length=1, max_length=200)
    historique_mensuel: list[MonthlySnapshot] = Field(
        min_length=MIN_HISTORY_MONTHS,
        max_length=24,
        alias="historiqueMensuel",
        description=f"Minimum {MIN_HISTORY_MONTHS} mois d'historique requis pour un scoring fiable.",
    )

    model_config = ConfigDict(populate_by_name=True)


ClasseRisque = Literal["good", "standard", "poor"]
Recommandation = Literal["approuver", "rejeter", "revision_manuelle"]


class ScoreResultV21(BaseModel):
    classe_risque: ClasseRisque
    proba_good: float
    proba_standard: float
    proba_poor: float
    recommandation: Recommandation
    escalade: bool
    facteurs_cles: list[dict]
    model_version: str
    n_months_used: int = Field(description="Nombre de snapshots effectivement agrégés.")


# Mois utilisés pour l'expansion d'un snapshot unique en historique — partagé entre
# le formulaire manuel (applications.py) et l'import CSV sans colonne `month`
# (imports.py), pour que les deux flux se comportent exactement pareil.
RECENT_MONTHS = ["August", "September", "October"]


def expand_snapshot_to_history(
    nom: str, reference_externe: str, snapshot_fields: dict
) -> ClientHistoryPayload:
    """Réplique un snapshot unique sur MIN_HISTORY_MONTHS mois consécutifs.

    Les features agrégées (mean, last, first) seront égales au snapshot ; les
    features de tendance (trend, delta, std) seront à zéro. Le modèle sort de
    sa distribution d'entraînement — la prédiction est plus rugueuse qu'avec
    un vrai historique, à traiter comme "indicative" côté UI.
    """
    snapshots = [
        MonthlySnapshot.model_validate({**snapshot_fields, "month": month})
        for month in RECENT_MONTHS[:MIN_HISTORY_MONTHS]
    ]
    return ClientHistoryPayload(
        nom=nom, referenceExterne=reference_externe, historiqueMensuel=snapshots
    )
