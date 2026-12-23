import json

import httpx
import pytest

from app.core.config import Settings
from app.services.llm.base import ChatMessage, LLMError, StreamChunk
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
    chunks = list(provider.stream_chat(model_key="pro", messages=[ChatMessage("user", "你好")], thinking=False))
    assert chunks == [StreamChunk("content", "你")]
    request = captured["request"]
    assert str(request.url) == "https://api.deepseek.com/chat/completions"
    body = json.loads(request.content)
    assert body["model"] == "pro-real"
    assert body["stream"] is True
    assert body["messages"] == [{"role": "user", "content": "你好"}]
    assert "thinking" not in body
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
    chunks = list(
        provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")], thinking=False)
    )
    assert chunks == [StreamChunk("content", "你"), StreamChunk("content", "好")]


def test_non_200_raises_llm_error_without_key():
    provider, _ = make_provider(lambda request: httpx.Response(401, text="invalid key sk-test"))
    with pytest.raises(LLMError) as exc_info:
        list(provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")], thinking=False))
    message = str(exc_info.value)
    assert "401" in message
    assert "sk-test" not in message


def test_missing_api_key_raises_llm_error():
    def fail_handler(request):
        raise AssertionError("request should not be sent without api key")

    provider, _ = make_provider(fail_handler, deepseek_api_key="")
    with pytest.raises(LLMError) as exc_info:
        list(provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")], thinking=False))
    assert "未配置 DeepSeek API Key" in str(exc_info.value)


def test_thinking_true_merges_configured_body_and_keeps_fixed_fields():
    provider, captured = make_provider(
        lambda request: httpx.Response(
            200,
            content=sse_body({"choices": [{"delta": {"content": "答"}}]}),
            headers={"content-type": "text/event-stream"},
        ),
        deepseek_thinking_body='{"thinking":{"type":"enabled"},"extra":1,"model":"evil","stream":false}',
    )
    chunks = list(
        provider.stream_chat(model_key="pro", messages=[ChatMessage("user", "你好")], thinking=True)
    )
    assert chunks == [StreamChunk("content", "答")]
    body = json.loads(captured["request"].content)
    assert body["thinking"] == {"type": "enabled"}
    assert body["extra"] == 1
    assert body["model"] == "pro-real"
    assert body["stream"] is True
    assert body["messages"] == [{"role": "user", "content": "你好"}]


def test_invalid_thinking_body_config_raises_llm_error():
    def fail_handler(request):
        raise AssertionError("request should not be sent with invalid thinking config")

    provider, _ = make_provider(fail_handler, deepseek_thinking_body="not-json")
    with pytest.raises(LLMError) as exc_info:
        list(provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")], thinking=True))
    assert "深度思考请求参数配置无效" in str(exc_info.value)


def test_thinking_body_must_be_json_object():
    def fail_handler(request):
        raise AssertionError("request should not be sent with non-object thinking config")

    provider, _ = make_provider(fail_handler, deepseek_thinking_body="[1, 2]")
    with pytest.raises(LLMError) as exc_info:
        list(provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")], thinking=True))
    assert "深度思考请求参数配置无效" in str(exc_info.value)


def test_parses_reasoning_content_and_reasoning_fallback():
    provider, _ = make_provider(
        lambda request: httpx.Response(
            200,
            content=sse_body(
                {"choices": [{"delta": {"reasoning_content": "思"}}]},
                {"choices": [{"delta": {"reasoning": "考"}}]},
                {"choices": [{"delta": {"content": "答"}}]},
            ),
            headers={"content-type": "text/event-stream"},
        )
    )
    chunks = list(
        provider.stream_chat(model_key="flash", messages=[ChatMessage("user", "hi")], thinking=True)
    )
    assert chunks == [
        StreamChunk("reasoning", "思"),
        StreamChunk("reasoning", "考"),
        StreamChunk("content", "答"),
    ]
