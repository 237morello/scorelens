import pytest

from app.services.explanation_service import ExplanationService
from app.services.scoring_service import ScoreResult


def _score() -> ScoreResult:
    return ScoreResult(
        classe_risque="good",
        proba_good=0.8,
        proba_standard=0.15,
        proba_poor=0.05,
        recommandation="approuver",
        facteurs_cles=[{"nom": "revenus_mensuels", "impact": 0.3}],
        model_version="test",
    )


@pytest.mark.asyncio
async def test_generate_calls_ollama_and_retourne_texte_fr(mocker):
    mock_response = mocker.Mock()
    mock_response.json.return_value = {"response": "  Le client presente un bon profil.  "}
    mock_response.raise_for_status = mocker.Mock()
    mock_post = mocker.AsyncMock(return_value=mock_response)
    mocker.patch("httpx.AsyncClient.post", mock_post)

    service = ExplanationService(host="http://localhost:11434", model="llama3.1")
    result = await service.generate(_score())

    assert result.texte_fr == "Le client presente un bon profil."
    assert result.facteurs_cles == _score().facteurs_cles
    mock_post.assert_awaited_once()
    _, kwargs = mock_post.call_args
    assert kwargs["json"]["model"] == "llama3.1"


@pytest.mark.asyncio
async def test_generate_propage_erreur_ollama(mocker):
    import httpx

    mock_post = mocker.AsyncMock(side_effect=httpx.ConnectError("Ollama indisponible"))
    mocker.patch("httpx.AsyncClient.post", mock_post)

    service = ExplanationService(host="http://localhost:11434", model="llama3.1")

    with pytest.raises(httpx.ConnectError):
        await service.generate(_score())
