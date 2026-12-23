import pytest
from sqlalchemy import text

from app.core.security import create_access_token
from app.db.session import SessionLocal


def register(client, username="alice", password="secret123"):
    return client.post("/api/auth/register", json={"username": username, "password": password})


def test_register_hashes_password_and_returns_working_token(client):
    r = register(client)
    assert r.status_code == 201
    data = r.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == "alice"
    assert "password" not in data["user"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"})
    assert me.status_code == 200
    assert me.json()["username"] == "alice"
    assert me.json()["created_at"].endswith("Z")
    with SessionLocal() as db:
        password_hash = db.execute(text("SELECT password_hash FROM users WHERE username='alice'")).scalar_one()
    assert password_hash != "secret123"
    assert password_hash.startswith("$argon2")


def test_register_duplicate_username_conflicts_case_insensitively(client):
    assert register(client, "Alice").status_code == 201
    r = register(client, "alice")
    assert r.status_code == 409
    assert r.json()["detail"] == "用户名已存在"


@pytest.mark.parametrize(
    "payload",
    [
        {"username": "ab", "password": "secret123"},
        {"username": "bad name", "password": "secret123"},
        {"username": "alice", "password": "12345"},
        {"username": "x" * 25, "password": "secret123"},
    ],
)
def test_register_validation(client, payload):
    assert client.post("/api/auth/register", json=payload).status_code == 422


def test_login_and_wrong_password(client):
    register(client)
    ok = client.post("/api/auth/login", json={"username": "alice", "password": "secret123"})
    assert ok.status_code == 200
    assert ok.json()["access_token"]
    for creds in (
        {"username": "alice", "password": "wrong123"},
        {"username": "nobody", "password": "secret123"},
    ):
        bad = client.post("/api/auth/login", json=creds)
        assert bad.status_code == 401
        assert bad.json()["detail"] == "用户名或密码错误"


def test_me_requires_valid_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-token"}).status_code == 401
    r = register(client)
    uid = r.json()["user"]["id"]
    expired = create_access_token(uid, expires_minutes=-1)
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert resp.status_code == 401
    assert resp.json()["detail"] == "登录已过期，请重新登录"
