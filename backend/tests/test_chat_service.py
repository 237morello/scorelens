import pytest

from app.schemas.chat import ChatMessageIn
from app.services.chat_service import ChatService, ChatServiceError


@pytest.mark.asyncio
async def test_send_appelle_cerebras_et_retourne_le_message(mocker):
    mock_response = mocker.Mock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "choices": [{"message": {"content": "  Bonjour, comment puis-je aider ?  "}}]
    }
    mock_post = mocker.AsyncMock(return_value=mock_response)
    mocker.patch("httpx.AsyncClient.post", mock_post)

    service = ChatService(api_key="test-key", model="llama-3.1-8b")
    reply, model_used = await service.send([ChatMessageIn(role="user", content="Bonjour")])

    assert reply == "Bonjour, comment puis-je aider ?"
    assert model_used == "llama-3.1-8b"
    mock_post.assert_awaited_once()
    _, kwargs = mock_post.call_args
    assert kwargs["headers"]["Authorization"] == "Bearer test-key"
    assert kwargs["json"]["model"] == "llama-3.1-8b"
    assert kwargs["json"]["messages"][0]["role"] == "system"
    assert kwargs["json"]["messages"][-1] == {"role": "user", "content": "Bonjour"}


@pytest.mark.asyncio
async def test_send_avec_modele_explicite_prevaut_sur_le_defaut(mocker):
    mock_response = mocker.Mock()
    mock_response.status_code = 200
    mock_response.json.return_value = {"choices": [{"message": {"content": "ok"}}]}
    mock_post = mocker.AsyncMock(return_value=mock_response)
    mocker.patch("httpx.AsyncClient.post", mock_post)

    service = ChatService(api_key="test-key", model="llama-3.1-8b")
    _, model_used = await service.send(
        [ChatMessageIn(role="user", content="Bonjour")], model="llama-3.1-70b"
    )

    assert model_used == "llama-3.1-70b"
    _, kwargs = mock_post.call_args
    assert kwargs["json"]["model"] == "llama-3.1-70b"


@pytest.mark.asyncio
async def test_send_propage_erreur_reseau_comme_chat_service_error(mocker):
    import httpx

    mock_post = mocker.AsyncMock(side_effect=httpx.ConnectError("Cerebras indisponible"))
    mocker.patch("httpx.AsyncClient.post", mock_post)

    service = ChatService(api_key="test-key", model="llama-3.1-8b")

    with pytest.raises(ChatServiceError):
        await service.send([ChatMessageIn(role="user", content="Bonjour")])


@pytest.mark.asyncio
async def test_send_propage_erreur_http_comme_chat_service_error(mocker):
    mock_response = mocker.Mock()
    mock_response.status_code = 401
    mock_response.text = "invalid api key"
    mock_post = mocker.AsyncMock(return_value=mock_response)
    mocker.patch("httpx.AsyncClient.post", mock_post)

    service = ChatService(api_key="bad-key", model="llama-3.1-8b")

    with pytest.raises(ChatServiceError):
        await service.send([ChatMessageIn(role="user", content="Bonjour")])


@pytest.mark.asyncio
async def test_send_sans_api_key_leve_chat_service_error():
    service = ChatService(api_key="", model="llama-3.1-8b")

    with pytest.raises(ChatServiceError):
        await service.send([ChatMessageIn(role="user", content="Bonjour")])


# --------------------------------------------------------------------------- #
# Streaming (/api/chat/stream)                                                  #
# --------------------------------------------------------------------------- #


class _FakeStreamResponse:
    def __init__(self, status_code, lines, body=b""):
        self.status_code = status_code
        self._lines = lines
        self._body = body

    async def aiter_lines(self):
        for line in self._lines:
            yield line

    async def aread(self):
        return self._body


class _FakeStreamCtx:
    def __init__(self, response):
        self._response = response

    async def __aenter__(self):
        return self._response

    async def __aexit__(self, *args):
        return False


@pytest.mark.asyncio
async def test_stream_concatene_les_deltas(mocker):
    lines = [
        'data: {"choices":[{"delta":{"content":"Bon"}}]}',
        "",
        'data: {"choices":[{"delta":{"content":"jour"}}]}',
        "data: [DONE]",
    ]

    def fake_stream(self, method, url, **kwargs):
        assert kwargs["json"]["stream"] is True
        return _FakeStreamCtx(_FakeStreamResponse(200, lines))

    mocker.patch("httpx.AsyncClient.stream", fake_stream)

    service = ChatService(api_key="test-key", model="gpt-oss-120b")
    chunks = [c async for c in service.stream([ChatMessageIn(role="user", content="Salut")])]

    assert "".join(chunks) == "Bonjour"


@pytest.mark.asyncio
async def test_stream_erreur_http_leve_chat_service_error(mocker):
    def fake_stream(self, method, url, **kwargs):
        return _FakeStreamCtx(_FakeStreamResponse(401, [], body=b"invalid api key"))

    mocker.patch("httpx.AsyncClient.stream", fake_stream)

    service = ChatService(api_key="bad-key", model="gpt-oss-120b")

    with pytest.raises(ChatServiceError):
        async for _ in service.stream([ChatMessageIn(role="user", content="Salut")]):
            pass


@pytest.mark.asyncio
async def test_stream_sans_api_key_leve_chat_service_error():
    service = ChatService(api_key="", model="gpt-oss-120b")

    with pytest.raises(ChatServiceError):
        async for _ in service.stream([ChatMessageIn(role="user", content="Salut")]):
            pass
