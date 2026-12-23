from sqlalchemy import inspect

from app.db.session import engine


def test_health_returns_ok(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_public_config_has_models_and_no_secrets(client):
    r = client.get("/api/config")
    assert r.status_code == 200
    data = r.json()
    assert data["models"] == [
        {"key": "flash", "name": "deepseek-v4.1-flash"},
        {"key": "pro", "name": "deepseek-v-Pro"},
    ]
    assert data["llm_mode"] == "mock"
    assert data["search_mode"] == "mock"
    assert data["search_available"] is True
    body = r.text
    for forbidden in ("api_key", "secret", "sk-", "tvly-"):
        assert forbidden not in body


def test_initial_migration_creates_tables():
    tables = set(inspect(engine).get_table_names())
    assert {"users", "conversations", "messages", "alembic_version"} <= tables
