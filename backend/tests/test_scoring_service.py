import pytest

from app.services.scoring_service import ClientFeatures, ModelNotLoadedError, ScoringService


def _features() -> ClientFeatures:
    return ClientFeatures(revenus_mensuels=100_000, charges_mensuelles=40_000, historique_paiement=[])


def test_predict_raises_when_model_not_loaded(tmp_path):
    service = ScoringService(model_path=str(tmp_path / "missing.pkl"), model_version="test")

    with pytest.raises(ModelNotLoadedError):
        service.predict(_features())


def test_predict_maps_classe_risque_to_recommandation(monkeypatch):
    service = ScoringService.__new__(ScoringService)
    service.model_version = "test"

    class FakeModel:
        def predict_proba(self, vector):
            return [[0.7, 0.2, 0.1]]  # good, standard, poor

    service._model = FakeModel()
    monkeypatch.setattr(service, "_preprocess", lambda features: [0, 0])
    monkeypatch.setattr(service, "_top_facteurs_shap", lambda vector, top_n=5: [])

    result = service.predict(_features())

    assert result.classe_risque == "good"
    assert result.recommandation == "approuver"
    assert result.model_version == "test"


def test_preprocess_not_implemented_until_pipeline_ml_confirme():
    service = ScoringService.__new__(ScoringService)
    with pytest.raises(NotImplementedError):
        service._preprocess(_features())
