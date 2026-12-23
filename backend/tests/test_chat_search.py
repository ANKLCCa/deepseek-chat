import json

import pytest
from sqlalchemy import select

from app.core.deps import get_llm_provider, get_search_provider
from app.db.session import SessionLocal
from app.main import app
from app.models.message import Message
from app.services.llm.base import ChatMessage, StreamChunk
from app.services.search.base import SearchError, SearchResult


@pytest.fixture(autouse=True)
def clear_overrides():
    yield
    app.dependency_overrides.clear()


def register(client, username="alice"):
    r = client.post("/api/auth/register", json={"username": username, "password": "secret123"})
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def create_conversation(client, headers):
    r = client.post("/api/conversations", headers=headers)
    assert r.status_code == 201
    return r.json()["id"]


def read_stream(client, cid, headers, payload):
    with client.stream(
        "POST", f"/api/conversations/{cid}/messages/stream", json=payload, headers=headers
    ) as response:
        assert response.status_code == 200, response.read()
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


def test_search_success_emits_sources_and_persists(client):
    headers = register(client)
    cid = create_conversation(client, headers)
    events = read_stream(client, cid, headers, {"content": "今天有什么新闻", "model": "flash", "web_search": True})

    types = [e["type"] for e in events]
    assert "sources" in types
    assert types.index("sources") < types.index("content")
    sources_event = next(e for e in events if e["type"] == "sources")
    items = sources_event["items"]
    assert len(items) == 2
    assert [item["index"] for item in items] == [1, 2]
    assert [item["url"] for item in items] == [
        "https://example.com/mock-1",
        "https://example.com/mock-2",
    ]
    assert all("模拟搜索结果" in item["title"] for item in items)

    assistant = messages_of(cid)[-1]
    assert assistant.sources == items
    assert assistant.web_search_enabled is True
    assert assistant.status == "completed"
    detail = client.get(f"/api/conversations/{cid}", headers=headers).json()
    assert detail["messages"][-1]["sources"] == items
    assert detail["messages"][-1]["web_search_enabled"] is True


def test_search_results_are_sent_to_llm_as_system_context(client):
    headers = register(client)
    cid = create_conversation(client, headers)
    captured = []

    class CapturingProvider:
        def stream_chat(self, *, model_key, messages, thinking=False):
            captured.append(messages)
            yield StreamChunk("content", "基于搜索的回答")

    class FixedSearchProvider:
        def search(self, query, max_results):
            assert query == "今天有什么新闻"
            assert max_results == 5
            return [SearchResult("标题一", "https://a.test", "摘要一")]

    app.dependency_overrides[get_llm_provider] = lambda: CapturingProvider()
    app.dependency_overrides[get_search_provider] = lambda: FixedSearchProvider()
    events = read_stream(client, cid, headers, {"content": "今天有什么新闻", "model": "flash", "web_search": True})
    assert events[-1]["type"] == "done"
    assert len(captured) == 1
    messages = captured[0]
    assert [m.role for m in messages] == ["system", "user"]
    system = messages[0].content
    assert "[1] 标题：标题一" in system
    assert "URL：https://a.test" in system
    assert "摘要：摘要一" in system
    assert "[编号]" in system
    assert messages[-1] == ChatMessage("user", "今天有什么新闻")


def test_empty_search_results_emits_empty_sources_and_still_answers(client):
    headers = register(client)
    cid = create_conversation(client, headers)

    class EmptySearchProvider:
        def search(self, query, max_results):
            return []

    app.dependency_overrides[get_search_provider] = lambda: EmptySearchProvider()
    events = read_stream(client, cid, headers, {"content": "查不到的问题", "model": "flash", "web_search": True})
    assert {"type": "sources", "items": []} in events
    assert all(e["type"] != "notice" for e in events)
    assert any(e["type"] == "content" for e in events)
    assert events[-1]["type"] == "done"
    assistant = messages_of(cid)[-1]
    assert assistant.sources == []
    assert assistant.web_search_enabled is True


def test_search_failure_emits_notice_and_still_answers(client):
    headers = register(client)
    cid = create_conversation(client, headers)

    class FailingSearchProvider:
        def search(self, query, max_results):
            raise SearchError("搜索服务不可用")

    app.dependency_overrides[get_search_provider] = lambda: FailingSearchProvider()
    events = read_stream(client, cid, headers, {"content": "今天有什么新闻", "model": "flash", "web_search": True})
    assert {"type": "notice", "message": "联网搜索暂不可用，已跳过搜索继续回答"} in events
    assert all(e["type"] != "sources" for e in events)
    assert any(e["type"] == "content" for e in events)
    assert events[-1]["type"] == "done"
    assistant = messages_of(cid)[-1]
    assert assistant.status == "completed"
    assert assistant.sources is None
    assert assistant.web_search_enabled is True


def test_search_false_skips_search_and_has_no_sources(client):
    headers = register(client)
    cid = create_conversation(client, headers)

    class ForbiddenSearchProvider:
        def search(self, query, max_results):
            raise AssertionError("search should not be called")

    app.dependency_overrides[get_search_provider] = lambda: ForbiddenSearchProvider()
    events = read_stream(client, cid, headers, {"content": "不需要搜索", "model": "flash", "web_search": False})
    assert all(e["type"] not in {"sources", "notice"} for e in events)
    assert events[-1]["type"] == "done"
    assistant = messages_of(cid)[-1]
    assert assistant.sources is None
    assert assistant.web_search_enabled is False


def test_web_search_must_be_boolean(client):
    headers = register(client)
    cid = create_conversation(client, headers)
    r = client.post(
        f"/api/conversations/{cid}/messages/stream",
        headers=headers,
        json={"content": "你好", "model": "flash", "web_search": "yes"},
    )
    assert r.status_code == 422
    assert messages_of(cid) == []
