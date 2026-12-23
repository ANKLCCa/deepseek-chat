import json

import httpx
import pytest

from app.core.config import Settings
from app.services.llm.base import ChatMessage, LLMError
from app.services.llm.deepseek import DeepSeekProvider


def make_settings(**overrides):
    values = {
        "_env_file": None,
        "deepseek_api_key": "sk-test",
        "deepseek_model_flash": "flash-real",
        "deepseek_model_pro": "pro-real",
        "deepseek_base_url": "https://api.deepseek.com",
    }
    values.update(overrides)
    return Settings(**values)


def make_provider(handler, **overrides):
    captured = {}

    def wrapped(request: httpx.Request) -> httpx.Response:
        captured["request"] = request
        return handler(request)

    client = httpx.Client(transport=httpx.MockTransport(wrapped))
    provider = DeepSeekProvider(make_settings(**overrides), client=client)
    return provider, captured


def sse_body(*payloads: dict) -> bytes:
    lines = []
    for payload in payloads:
        lines.append(f"data: {json.dumps(payload, ensure_ascii=False)}\n\n")
    lines.append("data: [DONE]\n\n")
    return "".join(lines).encode("utf-8")


def test_request_uses_mapped_model_and_stream_true():
    provider, captured = make_provider(
        lambda request: httpx.Response(
            200,
            content=sse_body({"choices": [{"delta": {"content": "你"}}]}),
            headers={"content-type": "text/event-stream"},
        )
    )
    chunks = list(provider.stream_chat(model_key="pro", messages=[ChatMessage("user", "你好")]))
    assert chunks == ["你"]
    request = captured["request"]
    assert str(request.url) == "https://api.deepseek.com/chat/completions"
    body = json.loads(request.content)
    assert body["model"] == "pro-real"
    assert body["stream"] is True
    assert body["messages"] == [{"role": "user", "content": "你好"}]
    assert request.headers["authorization"] == "Bearer sk-test"


def test_parses_content_sse_and_done():
    provider, _ = make_provider(
        lambda request: httpx.Response(
            200,
            content=sse_body(
                {"choices": [{"delta": {"role": "assistant", "content": "你"}}]},
                {"choices": [{"delta": {"content": "好"}}]},
            ),
            headers={"content-type": "text/event-stream"},
        )
    )
    assert list(provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")])) == ["你", "好"]


def test_non_200_raises_llm_error_without_key():
    provider, _ = make_provider(
        lambda request: httpx.Response(401, text="invalid key sk-test"),
    )
    with pytest.raises(LLMError) as exc_info:
        list(provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")]))
    message = str(exc_info.value)
    assert "401" in message
    assert "sk-test" not in message


def test_missing_api_key_raises_llm_error():
    def fail_handler(request):
        raise AssertionError("request should not be sent without api key")

    provider, _ = make_provider(fail_handler, deepseek_api_key="")
    with pytest.raises(LLMError) as exc_info:
        list(provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")]))
    assert "未配置 DeepSeek API Key" in str(exc_info.value)
