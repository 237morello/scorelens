"""Classes du pipeline ordinal v2.1 + chargement portable de model_v2_1.joblib.

Le format de sérialisation par défaut d'XGBoost (pickle du Booster via
`__getstate__`/`__setstate__`) n'est PAS portable entre le build Linux et le
build Windows du wheel xgboost — même version (3.3.0) des deux côtés, mais
`XGBoosterUnserializeFromBuffer` échoue côté Windows avec "input stream
corrupted" sur un buffer que Linux désérialise sans problème. C'est un bug
du wheel Windows, pas un problème de version.

Le fix : ne jamais laisser pickle/joblib toucher un objet XGBClassifier.
`model_v2_1.joblib` stocke donc un "squelette portable" — chaque booster est
sérialisé via `Booster.save_raw(raw_format="ubj")` (format UBJSON natif
XGBoost, documenté comme portable) et stocké comme simples `bytes` ; tout le
reste (preprocessor, calibrateurs isotoniques, classes) est du sklearn/numpy
pur, sans dépendance XGBoost, donc déjà portable. `load_portable_artifact()`
reconstruit l'objet `OrdinalPipeline` complet à partir de ce squelette via
`XGBClassifier.load_model()` (jamais via pickle) — testé bit-identique à
l'original sur predict_proba (max diff = 0.0).

Ne pas modifier ces classes sans régénérer le modèle depuis le pipeline
d'entraînement (règle non négociable #3 de CLAUDE.md). Pour régénérer le
squelette portable après un nouvel entraînement, voir
`backend/scripts/convert_model_to_portable.py`.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import numpy as np
import xgboost as xgb
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.calibration import CalibratedClassifierCV, _CalibratedClassifier
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.utils.class_weight import compute_sample_weight
from xgboost import XGBClassifier

ORDINAL_CLASSES = ["Good", "Standard", "Poor"]


def build_preprocessor(numeric_features, categorical_features):
    """Préprocesseur numérique (médiane + standardisation) + catégoriel (mode + OHE)."""
    numeric = Pipeline([
        ("imp", SimpleImputer(strategy="median")),
        ("sc", StandardScaler()),
    ])
    try:
        ohe = OneHotEncoder(handle_unknown="ignore", sparse_output=False)
    except TypeError:
        ohe = OneHotEncoder(handle_unknown="ignore", sparse=False)
    categorical = Pipeline([
        ("imp", SimpleImputer(strategy="most_frequent")),
        ("ohe", ohe),
    ])
    return ColumnTransformer([
        ("num", numeric, numeric_features),
        ("cat", categorical, categorical_features),
    ], remainder="drop")


class FrankHallOrdinalClassifier(BaseEstimator, ClassifierMixin):
    """Version non calibrée — n'est PAS ce qui est picklé dans l'artefact final,
    mais garde la classe disponible pour compatibilité future / debug.
    L'artefact prod utilise OrdinalPipeline (ci-dessous)."""

    def __init__(self, ordinal_classes, xgb_params):
        self.ordinal_classes = list(ordinal_classes)
        self.xgb_params = dict(xgb_params)

    def fit(self, X, y, sample_weight=None):
        self.classes_ = np.array(self.ordinal_classes)
        y_arr = np.asarray(y)
        self.estimators_ = []
        for i in range(len(self.ordinal_classes) - 1):
            higher = set(self.ordinal_classes[i + 1:])
            y_bin = np.isin(y_arr, list(higher)).astype(int)
            sw = compute_sample_weight("balanced", y_bin)
            est = XGBClassifier(**self.xgb_params)
            est.fit(X, y_bin, sample_weight=sw)
            self.estimators_.append(est)
        return self

    def predict_proba(self, X):
        thresholds = np.column_stack([
            est.predict_proba(X)[:, 1] for est in self.estimators_
        ])
        n = thresholds.shape[0]
        K = len(self.classes_)
        proba = np.zeros((n, K))
        proba[:, 0] = 1.0 - thresholds[:, 0]
        for i in range(1, K - 1):
            proba[:, i] = thresholds[:, i - 1] - thresholds[:, i]
        proba[:, K - 1] = thresholds[:, -1]
        proba = np.clip(proba, 0.0, None)
        proba /= proba.sum(axis=1, keepdims=True)
        return proba

    def predict(self, X):
        return self.classes_[np.argmax(self.predict_proba(X), axis=1)]


class OrdinalPipeline(BaseEstimator, ClassifierMixin):
    """Modèle production v2.1.

    Décomposition Frank & Hall (K-1 = 2 classifieurs binaires ordonnés),
    chaque binaire calibré isotonic-ement via CalibratedClassifierCV.
    Colonnes de sortie de predict_proba, dans l'ordre : Good, Standard, Poor.
    """

    def __init__(self, numeric_features, categorical_features, xgb_params,
                 ordinal_classes=None, calibrate=True, calib_cv=3):
        self.numeric_features = list(numeric_features)
        self.categorical_features = list(categorical_features)
        self.xgb_params = dict(xgb_params)
        self.ordinal_classes = list(ordinal_classes or ORDINAL_CLASSES)
        self.calibrate = calibrate
        self.calib_cv = calib_cv

    def fit(self, X, y):
        self.classes_ = np.array(self.ordinal_classes)
        self.preprocessor_ = build_preprocessor(self.numeric_features, self.categorical_features)
        X_pre = self.preprocessor_.fit_transform(X, y)
        y_arr = np.asarray(y)
        self.estimators_ = []
        for i in range(len(self.ordinal_classes) - 1):
            higher = set(self.ordinal_classes[i + 1:])
            y_bin = np.isin(y_arr, list(higher)).astype(int)
            base = XGBClassifier(**self.xgb_params)
            sw = compute_sample_weight("balanced", y_bin)
            if self.calibrate:
                clf = CalibratedClassifierCV(base, method="isotonic", cv=self.calib_cv)
                clf.fit(X_pre, y_bin, sample_weight=sw)
            else:
                base.fit(X_pre, y_bin, sample_weight=sw)
                clf = base
            self.estimators_.append(clf)
        return self

    def predict_proba(self, X):
        X_pre = self.preprocessor_.transform(X)
        thresholds = np.column_stack([est.predict_proba(X_pre)[:, 1] for est in self.estimators_])
        n = thresholds.shape[0]
        K = len(self.classes_)
        proba = np.zeros((n, K))
        proba[:, 0] = 1.0 - thresholds[:, 0]
        for i in range(1, K - 1):
            proba[:, i] = thresholds[:, i - 1] - thresholds[:, i]
        proba[:, K - 1] = thresholds[:, -1]
        proba = np.clip(proba, 0.0, None)
        proba /= proba.sum(axis=1, keepdims=True)
        return proba

    def predict(self, X):
        return self.classes_[np.argmax(self.predict_proba(X), axis=1)]


def load_portable_artifact(path: str | Path) -> dict[str, Any]:
    """Charge model_v2_1.joblib (squelette portable) et reconstruit l'OrdinalPipeline.

    Ne passe jamais par pickle pour les objets XGBClassifier — chaque booster
    est restauré via `XGBClassifier.load_model()` à partir de bytes UBJSON,
    ce qui contourne le bug de portabilité Windows du wheel xgboost. Voir le
    docstring de ce module pour le contexte complet.

    Retourne un dict de la même forme que l'ancien artefact picklé
    directement (`{"pipeline": OrdinalPipeline, "features": ..., ...}`) pour
    que ScoringServiceV21 n'ait rien à changer d'autre que l'appel de
    chargement.
    """
    skeleton = joblib.load(path)

    rebuilt_estimators = []
    for binaire in skeleton["binaries"]:
        folds = []
        for fold in binaire["folds"]:
            clf = xgb.XGBClassifier(**fold["xgb_params"])
            clf.load_model(bytearray(fold["booster_bytes"]))
            folds.append(
                _CalibratedClassifier(
                    estimator=clf,
                    calibrators=fold["calibrators"],
                    classes=fold["cc_classes"],
                    method=fold["method"],
                )
            )
        cccv = CalibratedClassifierCV()
        cccv.calibrated_classifiers_ = folds
        cccv.classes_ = binaire["cccv_classes"]
        rebuilt_estimators.append(cccv)

    pipeline = OrdinalPipeline(
        numeric_features=skeleton["numeric_features"],
        categorical_features=skeleton["categorical_features"],
        xgb_params=skeleton["best_xgb_params"],
    )
    pipeline.preprocessor_ = skeleton["preprocessor"]
    pipeline.estimators_ = rebuilt_estimators
    pipeline.classes_ = skeleton["pipeline_classes_"]

    return {
        "pipeline": pipeline,
        "features": skeleton["features"],
        "numeric_features": skeleton["numeric_features"],
        "categorical_features": skeleton["categorical_features"],
        "target": skeleton["target"],
        "classes": skeleton["classes"],
        "poor_operational_metrics": skeleton["poor_operational_metrics"],
        "best_xgb_params": skeleton["best_xgb_params"],
        "model_version": skeleton["model_version"],
    }
