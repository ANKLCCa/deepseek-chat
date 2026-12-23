from datetime import datetime

import pytest
from sqlalchemy import func, select, update

from app.db.session import SessionLocal
from app.models.conversation import Conversation
from app.models.message import Message
from app.services.conversation_service import build_auto_title


def auth_headers(client, username):
    r = client.post("/api/auth/register", json={"username": username, "password": "secret123"})
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def alice_headers(client):
    return auth_headers(client, "alice")


@pytest.fixture
def bob_headers(client):
    return auth_headers(client, "bob")


def create_conversation(client, headers):
    r = client.post("/api/conversations", headers=headers)
    assert r.status_code == 201
    return r.json()["id"]


def test_create_list_rename_delete_flow(client, alice_headers):
    assert client.get("/api/conversations", headers=alice_headers).json() == []
    created = client.post("/api/conversations", headers=alice_headers)
    assert created.status_code == 201
    cid = created.json()["id"]
    assert created.json()["title"] == "新对话"
    assert created.json()["created_at"].endswith("Z")
    assert [c["id"] for c in client.get("/api/conversations", headers=alice_headers).json()] == [cid]
    renamed = client.patch(f"/api/conversations/{cid}", headers=alice_headers, json={"title": "  我的会话  "})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "我的会话"
    assert client.delete(f"/api/conversations/{cid}", headers=alice_headers).status_code == 204
    assert client.get(f"/api/conversations/{cid}", headers=alice_headers).status_code == 404


def test_list_sorted_by_updated_at_desc(client, alice_headers):
    ids = [create_conversation(client, alice_headers) for _ in range(3)]
    with SessionLocal() as db:
        for cid, day in zip(ids, (1, 2, 3)):
            db.execute(
                update(Conversation)
                .where(Conversation.id == cid)
                .values(updated_at=datetime(2026, 1, day, 12, 0, 0))
            )
        db.commit()
    listed = client.get("/api/conversations", headers=alice_headers).json()
    assert [c["id"] for c in listed] == [ids[2], ids[1], ids[0]]


def test_detail_returns_messages_in_order(client, alice_headers):
    cid = create_conversation(client, alice_headers)
    with SessionLocal() as db:
        db.add(
            Message(
                conversation_id=cid,
                role="user",
                content="你好",
                status="completed",
            )
        )
        db.add(
            Message(
                conversation_id=cid,
                role="assistant",
                content="你好，有什么可以帮你？",
                reasoning="想一想",
                model_key="flash",
                status="completed",
            )
        )
        db.commit()
    detail = client.get(f"/api/conversations/{cid}", headers=alice_headers)
    assert detail.status_code == 200
    data = detail.json()
    assert [m["role"] for m in data["messages"]] == ["user", "assistant"]
    assert data["messages"][0]["content"] == "你好"
    assert data["messages"][1]["reasoning"] == "想一想"
    assert data["messages"][0]["created_at"].endswith("Z")


def test_other_users_conversation_is_hidden(client, alice_headers, bob_headers):
    cid = create_conversation(client, alice_headers)
    for method, path, kwargs in [
        ("get", f"/api/conversations/{cid}", {}),
        ("patch", f"/api/conversations/{cid}", {"json": {"title": "hacked"}}),
        ("delete", f"/api/conversations/{cid}", {}),
    ]:
        r = getattr(client, method)(path, headers=bob_headers, **kwargs)
        assert r.status_code == 404
        assert r.json()["detail"] == "会话不存在"
    assert client.get("/api/conversations", headers=bob_headers).json() == []
    assert client.get(f"/api/conversations/{cid}", headers=alice_headers).json()["title"] == "新对话"


@pytest.mark.parametrize("title", ["", "   ", "x" * 101])
def test_rename_validation(client, alice_headers, title):
    cid = create_conversation(client, alice_headers)
    r = client.patch(f"/api/conversations/{cid}", headers=alice_headers, json={"title": title})
    assert r.status_code == 422


def test_delete_cascades_messages(client, alice_headers):
    cid = create_conversation(client, alice_headers)
    with SessionLocal() as db:
        db.add(Message(conversation_id=cid, role="user", content="hi", status="completed"))
        db.add(Message(conversation_id=cid, role="assistant", content="hello", status="completed"))
        db.commit()
    assert client.delete(f"/api/conversations/{cid}", headers=alice_headers).status_code == 204
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Message)) == 0
        assert db.scalar(select(func.count()).select_from(Conversation)) == 0


@pytest.mark.parametrize(
    "content,expected",
    [
        ("你好", "你好"),
        ("第一行\n第二行", "第一行"),
        ("a" * 30, "a" * 30),
        ("a" * 31, "a" * 30 + "…"),
    ],
)
def test_build_auto_title(content, expected):
    assert build_auto_title(content) == expected


def test_conversations_require_auth(client):
    assert client.get("/api/conversations").status_code == 401
    assert client.post("/api/conversations").status_code == 401
