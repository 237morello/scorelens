import pytest

from app.services.explanation_service import ExplanationService
from app.services.scoring_service_v21 import ScoreResultV21


def _score(**overrides) -> ScoreResultV21:
    defaults = dict(
        classe_risque="good",
        proba_good=0.8,
        proba_standard=0.15,
        proba_poor=0.05,
        recommandation="approuver",
        escalade=False,
        facteurs_cles=[{"feature": "outstanding_debt", "impact": 0.3}],
        model_version="test",
        n_months_used=3,
    )
    defaults.update(overrides)
    return ScoreResultV21(**defaults)


@pytest.mark.asyncio
async def test_generate_retourne_texte_fr_et_facteurs():
    service = ExplanationService()

    result = await service.generate(_score())

    assert "Bon" in result.texte_fr
    assert "approuver" in result.texte_fr
    assert result.facteurs_cles == _score().facteurs_cles


@pytest.mark.asyncio
async def test_generate_mentionne_escalade_quand_seuil_depasse():
    service = ExplanationService()

    result = await service.generate(_score(escalade=True))

    assert "revue renforcée" in result.texte_fr


@pytest.mark.asyncio
async def test_generate_sans_facteurs_cles():
    service = ExplanationService()

    result = await service.generate(_score(facteurs_cles=[]))

    assert "Aucun facteur dominant" in result.texte_fr


@pytest.mark.asyncio
async def test_generate_classe_poor_recommandation_rejeter():
    service = ExplanationService()

    result = await service.generate(
        _score(classe_risque="poor", recommandation="rejeter", proba_poor=0.7)
    )

    assert "Mauvais" in result.texte_fr
    assert "rejeter" in result.texte_fr
