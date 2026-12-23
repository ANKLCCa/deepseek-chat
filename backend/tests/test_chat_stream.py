import json

import pytest
from sqlalchemy import select

from app.core.deps import get_llm_provider
from app.db.session import SessionLocal
from app.main import app
from app.models.conversation import Conversation
from app.models.message import Message
from app.services.chat_service import prepare_chat, stream_chat_events
from app.services.llm.base import ChatMessage, LLMError, StreamChunk


@pytest.fixture(autouse=True)
def clear_overrides():
    yield
    app.dependency_overrides.clear()


def register(client, username="alice"):
    r = client.post("/api/auth/register", json={"username": username, "password": "secret123"})
    assert r.status_code == 201
    return r.json()["user"]["id"], {"Authorization": f"Bearer {r.json()['access_token']}"}


def create_conversation(client, headers):
    r = client.post("/api/conversations", headers=headers)
    assert r.status_code == 201
    return r.json()["id"]


def read_stream(client, cid, headers, payload):
    with client.stream(
        "POST", f"/api/conversations/{cid}/messages/stream", json=payload, headers=headers
    ) as response:
        assert response.status_code == 200, response.read()
        assert response.headers["content-type"].startswith("text/event-stream")
        assert response.headers["cache-control"] == "no-cache"
        events = []
        for line in response.iter_lines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:].strip()))
        return events


def messages_of(cid):
    with SessionLocal() as db:
        return list(
            db.scalars(select(Message).where(Message.conversation_id == cid).order_by(Message.id)).all()
        )


def conversation_title(cid):
    with SessionLocal() as db:
        return db.get(Conversation, cid).title


def test_stream_returns_title_content_done_and_persists(client):
    uid, headers = register(client)
    cid = create_conversation(client, headers)
    events = read_stream(client, cid, headers, {"content": "你好", "model": "flash"})

    assert events[0] == {"type": "title", "title": "你好"}
    assert events[-1]["type"] == "done"
    assert isinstance(events[-1]["message_id"], int)
    content_events = [e for e in events if e["type"] == "content"]
    assert len(content_events) > 1
    text = "".join(e["text"] for e in content_events)
    assert "deepseek-v4.1-flash" in text
    assert "```python" in text
    assert "| 功能 | 状态 |" in text

    msgs = messages_of(cid)
    assert [m.role for m in msgs] == ["user", "assistant"]
    assistant = msgs[1]
    assert assistant.id == events[-1]["message_id"]
    assert assistant.status == "completed"
    assert assistant.model_key == "flash"
    assert assistant.thinking_enabled is False
    assert assistant.web_search_enabled is False
    assert assistant.content == text
    assert assistant.reasoning is None
    assert conversation_title(cid) == "你好"

    detail = client.get(f"/api/conversations/{cid}", headers=headers).json()
    assert [m["role"] for m in detail["messages"]] == ["user", "assistant"]
    assert detail["messages"][1]["content"] == text
    assert detail["title"] == "你好"
    assert uid


def test_model_pro_is_used_when_selected(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    events = read_stream(client, cid, headers, {"content": "测试模型", "model": "pro"})
    text = "".join(e["text"] for e in events if e["type"] == "content")
    assert "deepseek-v-Pro" in text
    assert messages_of(cid)[-1].model_key == "pro"


def test_long_first_message_auto_title_truncates(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    long_text = "a" * 40
    events = read_stream(client, cid, headers, {"content": long_text, "model": "flash"})
    assert events[0] == {"type": "title", "title": "a" * 30 + "…"}
    assert conversation_title(cid) == "a" * 30 + "…"


def test_custom_title_is_not_overwritten(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    assert client.patch(f"/api/conversations/{cid}", headers=headers, json={"title": "自定义"}).status_code == 200
    events = read_stream(client, cid, headers, {"content": "你好", "model": "flash"})
    assert all(e["type"] != "title" for e in events)
    assert conversation_title(cid) == "自定义"


def test_blank_content_rejected(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    assert client.post(
        f"/api/conversations/{cid}/messages/stream", headers=headers, json={"content": "   ", "model": "flash"}
    ).status_code == 422
    assert client.post(
        f"/api/conversations/{cid}/messages/stream", headers=headers, json={"content": "hi", "model": "other"}
    ).status_code == 422
    assert client.post(
        f"/api/conversations/{cid}/messages/stream", headers=headers, json={"content": "x" * 8001, "model": "flash"}
    ).status_code == 422
    assert messages_of(cid) == []


def test_stream_requires_auth_and_ownership(client):
    _, alice_headers = register(client, "alice")
    _, bob_headers = register(client, "bob")
    cid = create_conversation(client, alice_headers)
    assert client.post(f"/api/conversations/{cid}/messages/stream", json={"content": "hi", "model": "flash"}).status_code == 401
    r = client.post(
        f"/api/conversations/{cid}/messages/stream", headers=bob_headers, json={"content": "hi", "model": "flash"}
    )
    assert r.status_code == 404
    assert r.json()["detail"] == "会话不存在"
    assert messages_of(cid) == []


def test_history_context_includes_text_and_skips_empty_assistant(client):
    uid, headers = register(client)
    cid = create_conversation(client, headers)
    read_stream(client, cid, headers, {"content": "第一问", "model": "flash"})

    with SessionLocal() as db:
        db.add(
            Message(
                conversation_id=cid,
                role="assistant",
                content="",
                reasoning="只有思考",
                model_key="flash",
                status="completed",
            )
        )
        db.commit()

    captured = []

    class CapturingProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            captured.append((model_key, messages))
            return iter([StreamChunk("content", "好的")])

    app.dependency_overrides[get_llm_provider] = lambda: CapturingProvider()
    events = read_stream(client, cid, headers, {"content": "第二问", "model": "pro"})
    assert events[-1]["type"] == "done"
    assert len(captured) == 1
    model_key, messages = captured[0]
    assert model_key == "pro"
    assert messages[-1] == ChatMessage("user", "第二问")
    assert [m.role for m in messages] == ["user", "assistant", "user"]
    assert messages[0].content == "第一问"
    assert "deepseek-v4.1-flash" in messages[1].content
    assert all(m.content.strip() for m in messages)
    assert all("只有思考" not in m.content for m in messages)
    assert uid


def test_llm_error_emits_error_event_without_assistant(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)

    class FailingProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            raise LLMError("模型服务返回错误（500）")

    app.dependency_overrides[get_llm_provider] = lambda: FailingProvider()
    events = read_stream(client, cid, headers, {"content": "你好", "model": "flash"})
    assert events[-1] == {"type": "error", "message": "模型服务返回错误（500）"}
    msgs = messages_of(cid)
    assert [m.role for m in msgs] == ["user"]


def test_error_after_partial_content_saves_error_status(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)

    class PartialFailProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            yield StreamChunk("content", "部分")
            raise LLMError("中断")

    app.dependency_overrides[get_llm_provider] = lambda: PartialFailProvider()
    events = read_stream(client, cid, headers, {"content": "你好", "model": "flash"})
    assert {"type": "content", "text": "部分"} in events
    assert events[-1] == {"type": "error", "message": "中断"}
    assistant = messages_of(cid)[-1]
    assert assistant.role == "assistant"
    assert assistant.status == "error"
    assert assistant.content == "部分"


def test_empty_completion_emits_error_and_no_assistant(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)

    class EmptyProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            return iter(())

    app.dependency_overrides[get_llm_provider] = lambda: EmptyProvider()
    events = read_stream(client, cid, headers, {"content": "你好", "model": "flash"})
    assert events[-1] == {"type": "error", "message": "模型未返回内容，请稍后重试"}
    assert [m.role for m in messages_of(cid)] == ["user"]


def test_closed_generator_saves_stopped_partial(client):
    uid, headers = register(client)
    cid = create_conversation(client, headers)

    with SessionLocal() as db:
        prepared = prepare_chat(db, uid, cid, "长回答", "flash")

    class EndlessProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            while True:
                yield StreamChunk("content", "片段")

    events = stream_chat_events(prepared, EndlessProvider())
    title_event = next(events)
    content_event = next(events)
    assert json.loads(title_event[5:].strip()) == {"type": "title", "title": "长回答"}
    assert json.loads(content_event[5:].strip()) == {"type": "content", "text": "片段"}
    events.close()

    msgs = messages_of(cid)
    assert [m.role for m in msgs] == ["user", "assistant"]
    assert msgs[-1].status == "stopped"
    assert msgs[-1].content == "片段"


def test_deep_thinking_streams_reasoning_then_content(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    events = read_stream(client, cid, headers, {"content": "思考一下", "model": "flash", "thinking": True})

    types = [e["type"] for e in events]
    assert types[0] == "title"
    assert types[-1] == "done"
    assert set(types) == {"title", "reasoning", "content", "done"}
    last_reasoning = max(i for i, t in enumerate(types) if t == "reasoning")
    first_content = min(i for i, t in enumerate(types) if t == "content")
    assert last_reasoning < first_content

    reasoning = "".join(e["text"] for e in events if e["type"] == "reasoning")
    content = "".join(e["text"] for e in events if e["type"] == "content")
    assert "正在分析问题" in reasoning
    assert "deepseek-v4.1-flash" in content

    assistant = messages_of(cid)[-1]
    assert assistant.role == "assistant"
    assert assistant.reasoning == reasoning
    assert assistant.thinking_enabled is True
    assert assistant.status == "completed"
    detail = client.get(f"/api/conversations/{cid}", headers=headers).json()
    assert detail["messages"][-1]["reasoning"] == reasoning
    assert detail["messages"][-1]["thinking_enabled"] is True


def test_thinking_false_has_no_reasoning_events(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    events = read_stream(client, cid, headers, {"content": "普通回答", "model": "flash", "thinking": False})
    assert all(e["type"] != "reasoning" for e in events)
    assistant = messages_of(cid)[-1]
    assert assistant.reasoning is None
    assert assistant.thinking_enabled is False


def test_thinking_only_response_is_treated_as_empty_error(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)

    class ThinkingOnlyProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            yield StreamChunk("reasoning", "只有思考")

    app.dependency_overrides[get_llm_provider] = lambda: ThinkingOnlyProvider()
    events = read_stream(client, cid, headers, {"content": "你好", "model": "flash", "thinking": True})
    assert {"type": "reasoning", "text": "只有思考"} in events
    assert events[-1] == {"type": "error", "message": "模型未返回内容，请稍后重试"}
    assert [m.role for m in messages_of(cid)] == ["user"]


def test_reasoning_is_excluded_from_followup_context(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    read_stream(client, cid, headers, {"content": "第一问", "model": "flash", "thinking": True})

    captured = []

    class CapturingProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            captured.append(messages)
            yield StreamChunk("content", "好的")

    app.dependency_overrides[get_llm_provider] = lambda: CapturingProvider()
    read_stream(client, cid, headers, {"content": "第二问", "model": "flash", "thinking": False})
    assert len(captured) == 1
    messages = captured[0]
    assert [m.role for m in messages] == ["user", "assistant", "user"]
    joined = "\n".join(m.content for m in messages)
    assert "正在分析问题" not in joined
    assert all(set(vars(m)) == {"role", "content"} for m in messages)


def test_thinking_must_be_boolean(client):
    _, headers = register(client)
    cid = create_conversation(client, headers)
    r = client.post(
        f"/api/conversations/{cid}/messages/stream",
        headers=headers,
        json={"content": "你好", "model": "flash", "thinking": "yes"},
    )
    assert r.status_code == 422
    assert messages_of(cid) == []


def test_cancel_token_stops_stream_and_saves_partial(client):
    from app.services.stream_cancel import register_cancel_token

    uid, headers = register(client)
    cid = create_conversation(client, headers)
    with SessionLocal() as db:
        prepared = prepare_chat(db, uid, cid, "长回答", "flash")

    class EndlessProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            while True:
                yield StreamChunk("content", "片段")

    token = register_cancel_token(cid)
    events = stream_chat_events(prepared, EndlessProvider(), cancel_token=token)
    assert json.loads(next(events)[5:].strip())["type"] == "title"
    assert json.loads(next(events)[5:].strip()) == {"type": "content", "text": "片段"}

    token.event.set()
    remaining = list(events)
    assert len(remaining) == 1
    stopped_event = json.loads(remaining[0][5:].strip())
    assert stopped_event["type"] == "stopped"
    assert isinstance(stopped_event["message_id"], int)
    assert token.done.is_set()

    msgs = messages_of(cid)
    assert [m.role for m in msgs] == ["user", "assistant"]
    assert msgs[-1].status == "stopped"
    assert msgs[-1].content == "片段"
    assert stopped_event["message_id"] == msgs[-1].id

    # 生成器结束后令牌已释放，空闲时取消返回 false
    r = client.post(f"/api/conversations/{cid}/messages/cancel", headers=headers)
    assert r.status_code == 200
    assert r.json() == {"cancelled": False}


def test_cancel_requires_ownership(client):
    _, alice_headers = register(client, "alice")
    _, bob_headers = register(client, "bob")
    cid = create_conversation(client, alice_headers)
    r = client.post(f"/api/conversations/{cid}/messages/cancel", headers=bob_headers)
    assert r.status_code == 404
    assert r.json()["detail"] == "会话不存在"


def test_cancel_before_llm_emits_stopped_null(client):
    from app.services.stream_cancel import register_cancel_token

    uid, headers = register(client)
    cid = create_conversation(client, headers)
    with SessionLocal() as db:
        prepared = prepare_chat(db, uid, cid, "提前停止", "flash")

    class ForbiddenProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            raise AssertionError("LLM should not be called after cancel")
            yield  # pragma: no cover

    token = register_cancel_token(cid)
    events = stream_chat_events(prepared, ForbiddenProvider(), cancel_token=token)
    assert json.loads(next(events)[5:].strip())["type"] == "title"
    token.event.set()
    rest = [json.loads(item[5:].strip()) for item in events]
    assert rest == [{"type": "stopped", "message_id": None}]
    assert [m.role for m in messages_of(cid)] == ["user"]


def test_cancel_during_search_emits_stopped_null(client):
    from app.services.search.base import SearchResult
    from app.services.stream_cancel import register_cancel_token

    uid, headers = register(client)
    cid = create_conversation(client, headers)
    with SessionLocal() as db:
        prepared = prepare_chat(db, uid, cid, "搜索中停止", "flash", web_search=True)

    token = register_cancel_token(cid)

    class CancelDuringSearch:
        def search(self, query, max_results):
            token.event.set()
            return [SearchResult("标题", "https://example.com", "摘要")]

    class ForbiddenProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            raise AssertionError("LLM should not be called after cancel")
            yield  # pragma: no cover

    events = stream_chat_events(
        prepared, ForbiddenProvider(), CancelDuringSearch(), cancel_token=token
    )
    assert json.loads(next(events)[5:].strip())["type"] == "title"
    rest = [json.loads(item[5:].strip()) for item in events]
    assert rest == [{"type": "stopped", "message_id": None}]
    assert [m.role for m in messages_of(cid)] == ["user"]


def test_blocking_provider_cancel_returns_promptly_and_saves_stopped(client):
    import threading
    import time

    from app.services.stream_cancel import register_cancel_token

    uid, headers = register(client)
    cid = create_conversation(client, headers)
    with SessionLocal() as db:
        prepared = prepare_chat(db, uid, cid, "阻塞流", "flash")

    release = threading.Event()

    class BlockingProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            yield StreamChunk("content", "第一段")
            release.wait(2.0)
            yield StreamChunk("content", "不应收到")

    token = register_cancel_token(cid)
    events = stream_chat_events(prepared, BlockingProvider(), cancel_token=token)
    rest: list[dict] = []
    worker = threading.Thread(target=lambda: rest.extend(json.loads(item[5:].strip()) for item in events))
    try:
        assert json.loads(next(events)[5:].strip())["type"] == "title"
        assert json.loads(next(events)[5:].strip()) == {"type": "content", "text": "第一段"}
        worker.start()
        time.sleep(0.15)  # generator is now blocked inside the provider's next chunk
        token.event.set()
        started = time.monotonic()
        worker.join(timeout=1.0)
        elapsed = time.monotonic() - started
    finally:
        release.set()
        worker.join(timeout=3.0)

    assert not worker.is_alive()
    assert elapsed < 0.5
    assert len(rest) == 1
    assert rest[0]["type"] == "stopped"
    assert isinstance(rest[0]["message_id"], int)
    assistant = messages_of(cid)[-1]
    assert assistant.status == "stopped"
    assert assistant.content == "第一段"


def test_cancel_token_keys_are_independent():
    from app.services.stream_cancel import cancel_stream, register_cancel_token, release_cancel_token

    first = register_cancel_token("stream:first")
    second = register_cancel_token("stream:second")
    try:
        assert cancel_stream("stream:first", timeout=0.05) is True
        assert first.event.is_set() is True
        assert second.event.is_set() is False
    finally:
        release_cancel_token("stream:first", first)
        release_cancel_token("stream:second", second)


def test_validation_errors_are_chinese(client):
    r = client.post("/api/auth/register", json={"username": "ab", "password": "secret123"})
    assert r.status_code == 422
    assert "用户名" in r.json()["detail"]
    r2 = client.post("/api/auth/register", json={"username": "alice", "password": "12345"})
    assert r2.status_code == 422
    assert "密码" in r2.json()["detail"]
    _, headers = register(client, "alice")
    cid = create_conversation(client, headers)
    r3 = client.post(
        f"/api/conversations/{cid}/messages/stream", headers=headers, json={"content": "   ", "model": "flash"}
    )
    assert r3.status_code == 422
    assert r3.json()["detail"] == "消息内容长度需为 1-8000 个字符"
