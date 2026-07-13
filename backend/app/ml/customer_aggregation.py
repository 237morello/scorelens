"""Prétraitement + agrégation par client — miroir de train_v2_1_ordinal.py.

Ces fonctions transforment une liste de snapshots mensuels bruts d'un client
en la matrice de features attendue par le modèle v2.1 (moyennes, écarts-types,
tendances, min/max, first/last, delta sur 8 mois).

Règle #3 CLAUDE.md : ce prétraitement doit rester bit-pour-bit identique
au pipeline d'entraînement (data-project/train_v2_1_ordinal.py). Ne pas modifier
sans régénérer le modèle.
"""

from __future__ import annotations

import re

import numpy as np
import pandas as pd

MISSING_STRINGS = {"", "nan", "none", "null", "na", "n/a", "_", "_______", "NM", "!@9#%8"}
LOAN_TYPES = [
    "auto loan", "credit-builder loan", "personal loan", "home equity loan",
    "student loan", "mortgage loan", "payday loan", "debt consolidation loan",
]
RAW_NUMERIC = [
    "age", "annual_income", "monthly_inhand_salary", "num_bank_accounts",
    "num_credit_card", "interest_rate", "num_of_loan", "delay_from_due_date",
    "num_of_delayed_payment", "changed_credit_limit", "num_credit_inquiries",
    "outstanding_debt", "credit_utilization_ratio", "total_emi_per_month",
    "amount_invested_monthly", "monthly_balance",
]
IMPOSSIBLE = {
    "age": (18, 100), "annual_income": (1, 1_000_000),
    "monthly_inhand_salary": (0, 100_000), "num_bank_accounts": (0, 20),
    "num_credit_card": (0, 20), "interest_rate": (0, 100),
    "num_of_loan": (0, 20), "delay_from_due_date": (0, 365),
    "num_of_delayed_payment": (0, 100), "num_credit_inquiries": (0, 50),
    "outstanding_debt": (0, 100_000), "credit_utilization_ratio": (0, 100),
    "total_emi_per_month": (0, 100_000), "amount_invested_monthly": (0, 100_000),
    "monthly_balance": (-100_000, 1_000_000), "credit_history_months": (0, 720),
}
MONTH_ORDER = {"January": 1, "February": 2, "March": 3, "April": 4, "May": 5,
               "June": 6, "July": 7, "August": 8, "September": 9, "October": 10,
               "November": 11, "December": 12}

AGG_NUMERIC = [
    "age", "annual_income", "monthly_inhand_salary",
    "outstanding_debt", "credit_utilization_ratio",
    "delay_from_due_date", "num_of_delayed_payment",
    "credit_history_months", "interest_rate", "num_credit_inquiries",
    "num_bank_accounts", "num_credit_card", "num_of_loan",
    "total_emi_per_month", "monthly_balance", "changed_credit_limit",
]
AGG_CATEG = ["credit_mix", "payment_of_min_amount", "payment_behaviour", "occupation"]
LOAN_COLS = ["loan_type_count"] + [
    "loan_" + re.sub(r"[^a-z0-9]+", "_", l).strip("_") for l in LOAN_TYPES
]


def _is_missing_like(v) -> bool:
    if pd.isna(v):
        return True
    t = str(v).strip()
    if t in MISSING_STRINGS or t.lower() in MISSING_STRINGS:
        return True
    return bool(re.fullmatch(r"_+", t))


def _extract_number(v, treat_10000_placeholder: bool = False):
    if _is_missing_like(v):
        return np.nan
    t = str(v).strip()
    if treat_10000_placeholder and t == "__10000__":
        return np.nan
    t = t.replace("_", "")
    m = re.search(r"[-+]?\d*\.?\d+", t)
    return float(m.group()) if m else np.nan


def _credit_history_to_months(v):
    if _is_missing_like(v):
        return np.nan
    t = str(v)
    y = re.search(r"(\d+)\s*Years?", t)
    m = re.search(r"(\d+)\s*Months?", t)
    total = (int(y.group(1)) * 12 if y else 0) + (int(m.group(1)) if m else 0)
    return total if total > 0 else np.nan


def _parse_loan_types(v):
    if _is_missing_like(v):
        return []
    t = str(v).lower().replace(" and ", ", ")
    return [p.strip() for p in t.split(",") if p.strip()]


def prepare_credit_data(df: pd.DataFrame) -> pd.DataFrame:
    """Nettoyage bit-pour-bit identique à train_v2_1_ordinal.prepare_credit_data."""
    d = df.copy()
    d.columns = d.columns.str.strip().str.lower()

    for c in d.select_dtypes(include="object").columns:
        d[c] = d[c].map(lambda x: np.nan if _is_missing_like(x) else x)

    for c in RAW_NUMERIC:
        if c in d.columns:
            d[c] = d[c].map(
                lambda x, cc=c: _extract_number(x, treat_10000_placeholder=(cc == "amount_invested_monthly"))
            )

    if "credit_history_age" in d.columns:
        d["credit_history_months"] = d["credit_history_age"].map(_credit_history_to_months)

    if "type_of_loan" in d.columns:
        parsed = d["type_of_loan"].map(_parse_loan_types)
        d["loan_type_count"] = parsed.map(lambda l: len(l) if l else 0)
        for loan in LOAN_TYPES:
            col = "loan_" + re.sub(r"[^a-z0-9]+", "_", loan).strip("_")
            d[col] = parsed.map(lambda l, loan=loan: int(loan in l) if l else 0)

    for c, (lo, hi) in IMPOSSIBLE.items():
        if c in d.columns:
            mask = d[c].notna() & ((d[c] < lo) | (d[c] > hi))
            d.loc[mask, c] = np.nan

    return d


def _linear_trend(series: pd.Series) -> float:
    y = np.asarray(series, dtype=float)
    mask = np.isfinite(y)
    if mask.sum() < 2:
        return 0.0
    t = np.arange(len(y))[mask]
    try:
        return float(np.polyfit(t, y[mask], 1)[0])
    except (np.linalg.LinAlgError, ValueError):
        return 0.0


def _mode_or_nan(s: pd.Series):
    m = s.dropna().mode()
    return m.iat[0] if len(m) else np.nan


def aggregate_per_customer(df: pd.DataFrame) -> pd.DataFrame:
    """Agrégation bit-pour-bit identique à train_v2_1_ordinal.aggregate_per_customer.

    Input : df avec au moins customer_id, month, et les colonnes brutes.
    Output : 1 ligne par customer_id avec les 171 features agrégées.
    """
    d = df.copy()
    d["_month_idx"] = d["month"].map(MONTH_ORDER).fillna(0).astype(int)
    d = d.sort_values(["customer_id", "_month_idx"])
    g = d.groupby("customer_id", sort=False)

    out = pd.DataFrame(index=g.size().index)

    for c in AGG_NUMERIC:
        if c not in d.columns:
            continue
        out[f"{c}_mean"] = g[c].mean()
        out[f"{c}_std"] = g[c].std()
        out[f"{c}_min"] = g[c].min()
        out[f"{c}_max"] = g[c].max()
        out[f"{c}_last"] = g[c].last()
        out[f"{c}_first"] = g[c].first()
        out[f"{c}_delta"] = out[f"{c}_last"] - out[f"{c}_first"]
        out[f"{c}_trend"] = g[c].apply(_linear_trend)
        out[f"{c}_nan_ratio"] = g[c].apply(lambda s: float(s.isna().mean()))

    for c in AGG_CATEG:
        if c not in d.columns:
            continue
        out[f"{c}_mode"] = g[c].agg(_mode_or_nan)
        out[f"{c}_nunique"] = g[c].nunique(dropna=True)

    for c in LOAN_COLS:
        if c in d.columns:
            out[c] = g[c].max()

    def safe_ratio(num, den):
        return num / den.replace(0, np.nan)

    if {"outstanding_debt_mean", "annual_income_mean"}.issubset(out.columns):
        out["debt_to_income_mean"] = safe_ratio(out["outstanding_debt_mean"], out["annual_income_mean"])
    if {"outstanding_debt_last", "annual_income_last"}.issubset(out.columns):
        out["debt_to_income_last"] = safe_ratio(out["outstanding_debt_last"], out["annual_income_last"])
    if {"outstanding_debt_mean", "monthly_inhand_salary_mean"}.issubset(out.columns):
        out["debt_to_salary_mean"] = safe_ratio(out["outstanding_debt_mean"], out["monthly_inhand_salary_mean"])
    if {"delay_from_due_date_mean", "num_of_delayed_payment_mean"}.issubset(out.columns):
        out["delay_intensity_mean"] = out["delay_from_due_date_mean"] * out["num_of_delayed_payment_mean"]
    if {"num_of_delayed_payment_mean", "credit_history_months_mean"}.issubset(out.columns):
        out["delays_per_hist_month"] = safe_ratio(out["num_of_delayed_payment_mean"], out["credit_history_months_mean"])
    if {"num_credit_inquiries_mean", "credit_history_months_mean"}.issubset(out.columns):
        out["inquiries_per_hist_month"] = safe_ratio(out["num_credit_inquiries_mean"], out["credit_history_months_mean"])
    if {"outstanding_debt_std", "outstanding_debt_mean"}.issubset(out.columns):
        out["debt_volatility"] = safe_ratio(out["outstanding_debt_std"], out["outstanding_debt_mean"])
    if {"credit_utilization_ratio_std", "credit_utilization_ratio_mean"}.issubset(out.columns):
        out["utilization_volatility"] = safe_ratio(
            out["credit_utilization_ratio_std"], out["credit_utilization_ratio_mean"]
        )

    return out.reset_index()
