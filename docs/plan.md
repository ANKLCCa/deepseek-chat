# DeepChat（DeepSeek 风格聊天工具）实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 subagent-driven-development（推荐）或 executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 构建一个可注册登录、管理会话、流式输出 Markdown、支持深度思考、Tavily 联网搜索与双模型切换的 DeepSeek 风格全栈聊天工具。

**架构：** 单仓库前后端分离。React 19 + Vite 前端通过 REST/SSE 调用 FastAPI；FastAPI 分层为路由 → 服务 → SQLAlchemy 模型，并通过可替换的 LLM / Search 提供方适配层对接 DeepSeek 与 Tavily（无 Key 时使用 Mock）。流式接口为 `POST + SSE`，助手消息在流结束后落 MySQL。

**技术栈：** React 19、TypeScript、Vite、Tailwind CSS 4、react-markdown、FastAPI、SQLAlchemy 2、PyMySQL、Alembic、MySQL 5.7、Argon2、PyJWT、httpx、pytest、Vitest、Playwright。

**规格：** [`docs/design.md`](./design.md)（执行者必须同时阅读设计与本计划）

## 全局约束

- 运行环境：Windows、Python 3.13、Node.js 24 / npm 11、本机 MySQL 5.7.26（无 Docker）。
- 数据库表必须兼容 MySQL 5.7：`InnoDB`、`utf8mb4`、`utf8mb4_unicode_ci`，不得使用 MySQL 8 专有语法。
- 前端只使用 React 19 + TypeScript + Vite + Tailwind CSS，不引入 Next.js、Redux 或重型 UI 库。
- 后端使用同步 SQLAlchemy + 同步 httpx；SSE 使用同步生成器；不要改用异步数据库驱动。
- 模型真实 ID、Base URL、深度思考请求体只放在 `backend/.env` / `config.py`，代码中不得散落硬编码模型名；前端只提交 `flash` / `pro`。
- 前端、响应、日志、测试快照中不得出现真实 API Key；`.env` 不提交。
- `main` 只保留一次空初始提交，禁止任何后续提交、合并或推送。每个任务从 `dev` 新建 `feature/*`，完成后 `git merge --no-ff` 回 `dev`。不配置远程、不 push。
- 提交信息使用 Conventional Commits（`feat:`、`fix:`、`test:`、`docs:`、`chore:`）。
- 所有测试默认不访问外网；使用 Mock 提供方或 `httpx.MockTransport`。
- 运行后端测试前，MySQL 必须已启动且存在 `deepseek_chat_test` 库；运行开发服务前存在 `deepseek_chat` 库。
- 新功能先写失败测试，再实现，再跑通；每个任务结束时 `dev` 上全部已有测试必须通过。

## 审查重点（Review Focus）

1. **中文输入法组合输入时按 Enter**：用户正在用拼音输入法选词，按 Enter 不应发送消息。由任务 4 的 `composer.test.tsx::IME composing 时 Enter 不发送` 钉住。
2. **越权访问他人会话**：用户 B 读取、重命名、删除或向用户 A 的会话发消息，必须返回 404 且不产生任何数据变化。由任务 3 的 `test_conversations.py::test_other_users_conversation_is_hidden` 与任务 4 的 `test_chat_stream.py::test_stream_other_users_conversation_returns_404` 钉住。
3. **流式生成中停止/切换会话**：点击停止后应中止请求，保留已生成部分并标记“已停止生成”，后端保存为 `stopped`，刷新不报错。由任务 4 的 `test_chat_stream.py::test_closed_generator_saves_stopped_partial` 与任务 7 的 `chat.spec.ts::停止生成保留部分内容` 钉住。
4. **联网搜索不可用**：无 Key、超时或上游报错时不能卡死或丢掉回答，必须发 `notice` 并继续生成。由任务 6 的 `test_chat_search.py::test_search_failure_emits_notice_and_still_answers` 钉住。
5. **空输入与 Markdown 中的恶意 HTML**：纯空白消息必须被前后端拒绝；模型输出里的 `<script>` / `onerror` 只能作为文本显示。由任务 4 的 `test_chat_stream.py::test_blank_content_rejected`、`composer.test.tsx::空白内容不发送` 与 `markdown.test.tsx::不渲染原始 HTML` 钉住。

---

## 任务 0：文档与分支准备（已完成于 `feature/docs-vibe-coding`）

**文件：**
- 创建：`docs/design.md`、`docs/plan.md`

- [ ] **步骤 1：评审文档**

由用户评审 `docs/design.md` 和本计划；需要修改时仍在 `feature/docs-vibe-coding` 上修改并提交。

- [ ] **步骤 2：合并文档到 `dev`**

```bash
git switch feature/docs-vibe-coding
git add docs/design.md docs/plan.md
git commit -m "docs: add vibe coding design and implementation plan"
git switch dev
git merge --no-ff feature/docs-vibe-coding -m "merge: feature/docs-vibe-coding into dev"
```

---

## 任务 1：工程基础与前后端脚手架

**分支：** `feature/project-foundation`

**文件：**
- 创建：`.gitignore`、`backend/requirements.txt`、`backend/pytest.ini`、`backend/.env.example`
- 创建：`backend/app/__init__.py`、`backend/app/main.py`
- 创建：`backend/app/core/__init__.py`、`backend/app/core/config.py`
- 创建：`backend/app/db/__init__.py`、`backend/app/db/base.py`、`backend/app/db/session.py`
- 创建：`backend/app/models/__init__.py`、`backend/app/models/user.py`、`backend/app/models/conversation.py`、`backend/app/models/message.py`
- 创建：`backend/app/schemas/__init__.py`、`backend/app/schemas/meta.py`
- 创建：`backend/app/api/__init__.py`、`backend/app/api/router.py`、`backend/app/api/routes/__init__.py`、`backend/app/api/routes/meta.py`
- 创建：`backend/alembic.ini`、`backend/alembic/env.py`、`backend/alembic/script.py.mako`、`backend/alembic/versions/0001_initial_schema.py`
- 创建：`backend/tests/__init__.py`、`backend/tests/conftest.py`、`backend/tests/test_meta.py`
- 创建：`frontend/package.json`、`frontend/index.html`、`frontend/vite.config.ts`、`frontend/vitest.config.ts`、`frontend/tsconfig.json`、`frontend/tsconfig.node.json`
- 创建：`frontend/src/main.tsx`、`frontend/src/App.tsx`、`frontend/src/index.css`、`frontend/src/pages/ChatPage.tsx`
- 创建：`frontend/tests/setup.ts`、`frontend/tests/app.test.tsx`

**接口（后续任务依赖）：**
- `app.core.config.Settings`：字段与 `docs/design.md` §7.3 一致；属性 `database_url -> str`、`cors_origin_list -> list[str]`、`model_options -> list[dict[str, str]]`；函数 `get_settings() -> Settings`（`lru_cache`）。
- `app.db.base.Base`、`utcnow_naive() -> datetime`。
- `app.db.session.engine`、`SessionLocal`。
- `app.core.deps.get_db() -> Iterator[Session]`（任务 2 加入）。
- `app.models`：`User`、`Conversation`、`Message`，表名 `users`、`conversations`、`messages`，字段按设计 §7.2。
- `GET /api/health -> {"status": "ok"}`；`GET /api/config -> {"models":[{"key":"flash","name":"deepseek-v4.1-flash"},{"key":"pro","name":"deepseek-v-Pro"}],"llm_mode":"mock","search_mode":"mock","search_available":true}`。
- 前端 `App` 只含 `<Routes>`（不含 `BrowserRouter`），`main.tsx` 负责包 `BrowserRouter`。

- [ ] **步骤 1：创建分支并确认 MySQL 测试库可用**

```bash
git switch dev && git switch -c feature/project-foundation
```

确认 `deepseek_chat`、`deepseek_chat_test` 两个库已存在（由用户启动 MySQL 后创建）；在 `backend/.env` 写入真实本地数据库账号密码（该文件不提交）。

- [ ] **步骤 2：写根目录 `.gitignore` 与后端依赖文件**

`.gitignore` 至少包含：`backend/.venv/`、`backend/.env`、`**/__pycache__/`、`**/.pytest_cache/`、`frontend/node_modules/`、`frontend/dist/`、`frontend/test-results/`、`frontend/playwright-report/`、`*.pyc`、`.DS_Store`。

`backend/requirements.txt`：

```text
fastapi>=0.115,<1.0
uvicorn[standard]>=0.32,<1.0
sqlalchemy>=2.0,<3.0
pymysql>=1.1,<2.0
alembic>=1.14,<2.0
pydantic-settings>=2.6,<3.0
PyJWT>=2.9,<3.0
argon2-cffi>=23.1,<26.0
httpx>=0.27,<1.0
pytest>=8.3,<10.0
```

`backend/.env.example` 按设计 §7.3 原样写出；`backend/pytest.ini` 使用 `pythonpath = .`、`testpaths = tests`、`addopts = -q`。

安装依赖：

```bash
cd backend && python -m venv .venv && .venv/Scripts/python.exe -m pip install -r requirements.txt
```

- [ ] **步骤 3：写后端失败测试与夹具**

`backend/tests/conftest.py` 必须在导入 `app` 之前设置环境变量，保证测试永远连测试库并使用 Mock：

```python
import os
from pathlib import Path
os.environ["DB_NAME"] = "deepseek_chat_test"
os.environ["LLM_PROVIDER"] = "mock"
os.environ["SEARCH_PROVIDER"] = "mock"
os.environ["JWT_SECRET"] = "test-secret-key-with-at-least-32-chars"
os.environ["MOCK_STREAM_DELAY_MS"] = "0"

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.db.session import engine
from app.main import app

BACKEND_DIR = Path(__file__).resolve().parents[1]

@pytest.fixture(scope="session", autouse=True)
def migrate_test_database():
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(cfg, "head")
    yield

@pytest.fixture(autouse=True)
def clean_tables(migrate_test_database):
    with engine.begin() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS=0"))
        for table in ("messages", "conversations", "users"):
            conn.execute(text(f"TRUNCATE TABLE {table}"))
        conn.execute(text("SET FOREIGN_KEY_CHECKS=1"))
    yield

@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c
```

`test_meta.py` 测试：
- `test_health_returns_ok`：`GET /api/health` 返回 200 与 `{"status":"ok"}`。
- `test_public_config_has_models_and_no_secrets`：`GET /api/config` 返回 200；`models` 等于 `[{"key":"flash","name":"deepseek-v4.1-flash"},{"key":"pro","name":"deepseek-v-Pro"}]`；`llm_mode=="mock"`、`search_mode=="mock"`、`search_available is True`；响应文本不含 `api_key`、`secret`、`sk-`、`tvly-` 等敏感键名或值。
- `test_initial_migration_creates_tables`：`inspect(engine).get_table_names()` 包含 `users`、`conversations`、`messages`、`alembic_version`。

运行：

```bash
cd backend && .venv/Scripts/python.exe -m pytest tests/test_meta.py -v
```

预期：FAIL（`app.core.config` 等模块不存在）。

- [ ] **步骤 4：实现后端配置、数据库模型、迁移与 meta 路由**

`app/core/config.py` 使用 `SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")`；默认值按设计 §7.3，`jwt_secret` 默认 `"dev-only-change-me"`，`.env.example` 提醒必须替换。`database_url` 用 `sqlalchemy.engine.URL.create("mysql+pymysql", username=..., password=..., host=..., port=..., database=..., query={"charset": "utf8mb4"})` 生成，避免密码特殊字符转义问题。`search_available` 为 `search_provider == "mock" or bool(tavily_api_key)`。

`app/db/session.py`：`create_engine(settings.database_url, pool_pre_ping=True, pool_recycle=3600)`；`SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)`。

模型使用 SQLAlchemy 2 `Mapped[...]` / `mapped_column`：
- `User`：`id` BigInteger PK；`username` String(32) unique nullable=False；`password_hash` String(255)；`created_at`/`updated_at` DateTime default/onupdate=`utcnow_naive`；`conversations` relationship `cascade="all, delete-orphan", passive_deletes=True`。
- `Conversation`：`id`；`user_id` ForeignKey("users.id", ondelete="CASCADE") nullable=False；`title` String(100) default=`"新对话"`；时间戳；`messages` relationship `order_by="Message.id", cascade="all, delete-orphan", passive_deletes=True`；`Index("ix_conversations_user_updated", "user_id", "updated_at")`。
- `Message`：字段按设计 §7.2；`sources` 用 `sqlalchemy.JSON`；`content` 与 `reasoning` 使用 `from sqlalchemy.dialects.mysql import MEDIUMTEXT` 定义的 `MEDIUMTEXT` 列类型（迁移中用 `mysql.MEDIUMTEXT()`）；`content` nullable=False default `""`；`reasoning` nullable=True；`Index("ix_messages_conversation_id_id", "conversation_id", "id")`。

迁移 `0001_initial_schema.py` 用 `op.create_table` 按设计 §7.2 建三表，所有表带 `mysql_engine="InnoDB", mysql_charset="utf8mb4", mysql_collate="utf8mb4_unicode_ci"`；外键 `ondelete="CASCADE"`；`downgrade()` 按 `messages → conversations → users` 删除。

`app/main.py` 提供 `create_app() -> FastAPI` 与模块级 `app = create_app()`；注册 CORS（`allow_origins=settings.cors_origin_list`、`allow_credentials=False`、`allow_methods=["*"]`、`allow_headers=["*"]`）；`app.include_router(api_router, prefix="/api")`。`api/router.py` 汇总路由，`routes/meta.py` 定义 `GET /health`、`GET /config`，响应 schema `schemas/meta.py` 中 `ModelOption`、`PublicConfig`。

运行：

```bash
cd backend && .venv/Scripts/python.exe -m pytest tests/test_meta.py -v
```

预期：3 passed。

- [ ] **步骤 5：创建前端工程并写失败测试**

`frontend/package.json`：

```json
{
  "name": "deepchat-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-router-dom": "^7.0.0",
    "lucide-react": "^0.468.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@testing-library/jest-dom": "^6.6.0",
    "@testing-library/react": "^16.1.0",
    "@testing-library/user-event": "^14.5.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.0",
    "jsdom": "^25.0.0",
    "tailwindcss": "^4.0.0",
    "typescript": "~5.7.0",
    "vite": "^6.0.0",
    "vitest": "^3.0.0"
  }
}
```

（任务 4 再加入 `react-markdown`、`remark-gfm`、`highlight.js`；任务 7 再加入 `@playwright/test`。实际安装时若次版本更新，保持主版本不变。）

`vite.config.ts`：启用 `react()` 与 `tailwindcss()`；`server.port=5173`；`server.proxy = {"/api": {target: "http://127.0.0.1:8000", changeOrigin: true}}`。
`vitest.config.ts`：`plugins:[react()]`、`environment:"jsdom"`、`globals:true`、`setupFiles:"./tests/setup.ts"`。
`tests/setup.ts`：`import "@testing-library/jest-dom/vitest";`。
`src/index.css`：`@import "tailwindcss";` 与基础 `body` 样式。

`tests/app.test.tsx`：

```tsx
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App";

test("renders chat placeholder at /chat", () => {
  render(<MemoryRouter initialEntries={["/chat"]}><App /></MemoryRouter>);
  expect(screen.getByText("DeepChat")).toBeInTheDocument();
});
```

运行：

```bash
cd frontend && npm install && npm test
```

预期：FAIL（`App.tsx` 尚未实现）。

- [ ] **步骤 6：实现前端最小应用**

`src/main.tsx` 用 `BrowserRouter` 包裹 `<App />` 并引入 `index.css`。`src/App.tsx` 定义 `/chat` 渲染 `ChatPage`，其余 `*` 重定向 `/chat`。`src/pages/ChatPage.tsx` 先只渲染标题 `DeepChat` 与占位说明。`tsconfig.json` 开启 `strict`、`noUnusedLocals`、`noUnusedParameters`、`jsx: "react-jsx"`、`moduleResolution: "bundler"`。

运行：

```bash
cd frontend && npm test && npm run build
```

预期：1 passed；构建成功。

- [ ] **步骤 7：提交并合并**

```bash
git add .gitignore backend frontend
git commit -m "feat: scaffold FastAPI backend, database schema, and React frontend"
git switch dev
git merge --no-ff feature/project-foundation -m "merge: feature/project-foundation into dev"
```

---

## 任务 2：用户注册与登录（后端 + 前端）

**分支：** `feature/auth`

**文件：**
- 创建：`backend/app/core/security.py`、`backend/app/core/deps.py`、`backend/app/schemas/common.py`、`backend/app/schemas/auth.py`、`backend/app/services/__init__.py`、`backend/app/services/auth_service.py`、`backend/app/api/routes/auth.py`
- 创建：`backend/tests/test_auth.py`
- 创建：`frontend/src/types/index.ts`、`frontend/src/lib/http.ts`、`frontend/src/api/auth.ts`、`frontend/src/context/AuthContext.tsx`、`frontend/src/components/layout/ProtectedRoute.tsx`、`frontend/src/pages/LoginPage.tsx`、`frontend/src/pages/RegisterPage.tsx`
- 创建：`frontend/tests/auth-pages.test.tsx`
- 修改：`backend/app/api/router.py`、`frontend/src/App.tsx`、`frontend/tests/app.test.tsx`

**接口：**
- `security.py`：`hash_password(password: str) -> str`、`verify_password(password: str, password_hash: str) -> bool`、`create_access_token(user_id: int, expires_minutes: int | None = None) -> str`、`decode_access_token(token: str) -> int`（失败抛 `TokenError`）。使用 `argon2.PasswordHasher()` 与 `PyJWT`（`HS256`，payload `sub=str(user_id)`、`iat`、`exp`）。
- `deps.py`：`get_db() -> Iterator[Session]`；`get_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(HTTPBearer(auto_error=False)), db: Session = Depends(get_db)) -> User`，失败 401 `{"detail":"登录已过期，请重新登录"}`。
- `auth_service.py`：`UsernameTakenError`；`register_user(db, username, password) -> User`；`authenticate_user(db, username, password) -> User | None`。
- API：`POST /api/auth/register`（201，`TokenOut`）、`POST /api/auth/login`（200，`TokenOut`）、`GET /api/auth/me`（`UserOut`）。
- 前端 `AuthContext` 暴露 `{user, status, login, register, logout}`；`status: "loading" | "authenticated" | "unauthenticated"`；token 键 `localStorage["deepseek_token"]`。

- [ ] **步骤 1：创建分支**

```bash
git switch dev && git switch -c feature/auth
```

- [ ] **步骤 2：写后端失败测试**

`backend/tests/test_auth.py` 至少包含以下测试（用 `client` 夹具，注册账号 `alice` / `secret123`）：

```python
def test_register_hashes_password_and_returns_working_token(client):
    r = client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    assert r.status_code == 201
    data = r.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == "alice"
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"})
    assert me.status_code == 200 and me.json()["username"] == "alice"
    row = SessionLocal().execute(text("SELECT password_hash FROM users WHERE username='alice'")).one()
    assert row[0] != "secret123" and row[0].startswith("$argon2")

@pytest.mark.parametrize("username,password", [("alice", "secret123")])
def test_register_duplicate_username_conflicts_case_insensitively(client, username, password):
    assert client.post("/api/auth/register", json={"username": "Alice", "password": password}).status_code == 201
    r = client.post("/api/auth/register", json={"username": "alice", "password": password})
    assert r.status_code == 409 and r.json()["detail"] == "用户名已存在"

@pytest.mark.parametrize("payload", [
    {"username": "ab", "password": "secret123"},
    {"username": "bad name", "password": "secret123"},
    {"username": "alice", "password": "12345"},
])
def test_register_validation(client, payload):
    assert client.post("/api/auth/register", json=payload).status_code == 422

def test_login_and_wrong_password(client):
    client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    ok = client.post("/api/auth/login", json={"username": "alice", "password": "secret123"})
    assert ok.status_code == 200 and ok.json()["access_token"]
    for creds in ({"username": "alice", "password": "wrong123"}, {"username": "nobody", "password": "secret123"}):
        bad = client.post("/api/auth/login", json=creds)
        assert bad.status_code == 401 and bad.json()["detail"] == "用户名或密码错误"

def test_me_requires_valid_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-token"}).status_code == 401
    r = client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    uid = r.json()["user"]["id"]
    expired = create_access_token(uid, expires_minutes=-1)
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert resp.status_code == 401 and resp.json()["detail"] == "登录已过期，请重新登录"
```

运行 `cd backend && .venv/Scripts/python.exe -m pytest tests/test_auth.py -v`，预期：FAIL。

- [ ] **步骤 3：实现后端认证**

`schemas/common.py` 提供 `to_utc_iso(dt: datetime) -> str`（`dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")`）与 `ORMModel(BaseModel)`（`ConfigDict(from_attributes=True)`）。`schemas/auth.py`：`RegisterIn`（`username: str = Field(pattern=r"^[\w\u4e00-\u9fff]{3,24}$")`、`password: str = Field(min_length=6, max_length=72)`）；`LoginIn`（`username: str = Field(min_length=1, max_length=64)`、`password: str = Field(min_length=1, max_length=128)`）；`UserOut`（`id, username, created_at`，序列化 UTC）；`TokenOut`（`access_token, token_type="bearer", user: UserOut`）。

`register_user` 先查重名（利用数据库 `utf8mb4_unicode_ci` 的大小写不敏感比较），再 `hash_password`、插入、`commit`；捕获 `IntegrityError` 时 `rollback` 并抛 `UsernameTakenError`。`authenticate_user` 按用户名查用户，用户不存在时仍对固定假哈希调用一次 `verify_password` 以避免明显时序差异，失败返回 `None`。

`routes/auth.py`：`register` 捕获 `UsernameTakenError -> HTTPException(409, "用户名已存在")`，成功返回 201；`login` 失败统一 401 `"用户名或密码错误"`；`me` 返回当前用户。

运行 `pytest tests/test_auth.py -v`，预期：全部 passed。

- [ ] **步骤 4：写前端失败测试**

`frontend/tests/auth-pages.test.tsx`：`vi.mock("../src/api/auth")`，`beforeEach` 清空 `localStorage`。辅助函数渲染 `<AuthProvider><MemoryRouter initialEntries={[...]}><Routes>...`。
- `登录成功跳转到 /chat`：mock `login` 解析为 `{access_token:"t", token_type:"bearer", user:{id:1, username:"alice", created_at:"..."}}`；输入用户名/密码点击“登录”；断言出现 `chat-home` 且 `localStorage.getItem("deepseek_token") === "t"`。
- `登录失败展示后端错误`：mock `login` 拒绝 `new ApiError(401, "用户名或密码错误")`；断言页面显示该文案。
- `注册成功跳转`、`两次密码不一致不调用接口`（显示“两次输入的密码不一致”，`register` 未被调用）、`提交中按钮禁用`。

运行 `cd frontend && npm test -- tests/auth-pages.test.tsx`，预期：FAIL。

- [ ] **步骤 5：实现前端认证**

`lib/http.ts`：
- 常量 `TOKEN_KEY = "deepseek_token"`、`API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api"`；`ApiError extends Error { status: number }`；`getToken/setToken/clearToken`。
- `request<T>(path: string, options: RequestInit = {}): Promise<T>`：自动加 `Content-Type: application/json` 与 `Authorization: Bearer <token>`；解析响应；非 2xx 读取 `detail`（数组取第一条 `msg`）抛 `ApiError(status, message)`；当请求带过 token 且收到 401 时 `window.dispatchEvent(new Event("deepseek:unauthorized"))`。
- `parseErrorResponse(response: Response): Promise<ApiError>` 从 `response.json().detail` 提取中文消息；无 JSON 时兜底 `请求失败（${response.status}）`。任务 4 的 `streamChat` 复用此函数。

`api/auth.ts`：`login(username, password)`、`register(username, password)`、`fetchMe()`，均走 `request`。

`AuthContext.tsx`：`useEffect` 启动时有 token 则 `fetchMe`，成功 `authenticated`，失败清除 token 并 `unauthenticated`；无 token 直接 `unauthenticated`。`login/register` 调 API、`setToken`、设置 user；`logout` 清除 token 与 user。监听 `window` 的 `deepseek:unauthorized` 执行登出清理。

`ProtectedRoute.tsx`：`status==="loading"` 显示“加载中…”；未登录 `<Navigate to="/login" replace />`；已登录 `<Outlet />`。

`LoginPage.tsx` / `RegisterPage.tsx`：居中卡片、品牌 `DeepChat`、带 label 的输入框（“用户名”“密码”，注册页多“确认密码”）、提交按钮（“登录”“注册”）、切换链接、`role="alert"` 错误区；提交中禁用按钮。登录/注册成功 `navigate("/chat", {replace:true})`。已登录访问这两页重定向 `/chat`。注册页提交前校验两次密码一致与密码长度 ≥ 6。

`App.tsx` 路由：`/login`、`/register` 公开；`/chat`、`/chat/:conversationId` 包在 `ProtectedRoute` 内渲染 `ChatPage`；`*` 重定向 `/chat`。更新 `app.test.tsx`：无 token 访问 `/chat` 应重定向显示登录页标题“登录”。

运行：

```bash
cd frontend && npm test -- tests/auth-pages.test.tsx tests/app.test.tsx
```

预期：全部 passed。

- [ ] **步骤 6：提交并合并**

```bash
git add backend frontend
git commit -m "feat: add user registration and JWT login across backend and frontend"
git switch dev
git merge --no-ff feature/auth -m "merge: feature/auth into dev"
```

---

## 任务 3：会话管理（后端 + 前端）

**分支：** `feature/conversations`

**文件：**
- 创建：`backend/app/schemas/chat.py`（先定义 `SourceItem`、`MessageOut`）、`backend/app/schemas/conversation.py`、`backend/app/services/conversation_service.py`、`backend/app/api/routes/conversations.py`
- 创建：`backend/tests/test_conversations.py`
- 创建：`frontend/src/api/conversations.ts`、`frontend/src/api/meta.ts`、`frontend/src/components/layout/Sidebar.tsx`
- 创建：`frontend/tests/sidebar.test.tsx`
- 修改：`backend/app/api/router.py`、`frontend/src/types/index.ts`、`frontend/src/pages/ChatPage.tsx`、`frontend/src/App.tsx`、`frontend/tests/app.test.tsx`

**接口：**
- `conversation_service.py`：`DEFAULT_TITLE = "新对话"`；`list_conversations(db, user_id) -> list[Conversation]`；`create_conversation(db, user_id) -> Conversation`；`get_conversation_or_raise(db, user_id, conversation_id) -> Conversation`（不存在或非本人抛 404 `"会话不存在"`）；`get_conversation_detail(db, user_id, conversation_id) -> Conversation`（预加载 messages）；`update_conversation_title(db, user_id, conversation_id, title) -> Conversation`；`delete_conversation(db, user_id, conversation_id) -> None`；`build_auto_title(content: str) -> str`。
- API：`GET/POST /api/conversations`、`GET/PATCH/DELETE /api/conversations/{id}` 按设计 §7.4；`ConversationOut{id,title,created_at,updated_at}`；`ConversationDetailOut = ConversationOut + messages: list[MessageOut]`；`MessageOut{id, role, content, reasoning, sources, model_key, thinking_enabled, web_search_enabled, status, created_at}`，时间带 `Z`。
- 前端 `api/conversations.ts`：`listConversations()`, `createConversation()`, `getConversation(id)`, `renameConversation(id, title)`, `deleteConversation(id)`。
- 前端 `api/meta.ts`：`fetchPublicConfig(): Promise<PublicConfig>`，`PublicConfig = {models: {key: "flash"|"pro"; name: string}[]; llm_mode: string; search_mode: string; search_available: boolean}`。

- [ ] **步骤 1：创建分支**

```bash
git switch dev && git switch -c feature/conversations
```

- [ ] **步骤 2：写后端失败测试**

`backend/tests/test_conversations.py` 使用辅助函数注册两个用户 `alice`、`bob` 并返回带 `Authorization` 的 headers。测试：

```python
def test_create_list_rename_delete_flow(client, alice_headers):
    assert client.get("/api/conversations", headers=alice_headers).json() == []
    created = client.post("/api/conversations", headers=alice_headers)
    assert created.status_code == 201
    cid = created.json()["id"]
    assert created.json()["title"] == "新对话"
    assert [c["id"] for c in client.get("/api/conversations", headers=alice_headers).json()] == [cid]
    renamed = client.patch(f"/api/conversations/{cid}", headers=alice_headers, json={"title": "  我的会话  "})
    assert renamed.status_code == 200 and renamed.json()["title"] == "我的会话"
    assert client.delete(f"/api/conversations/{cid}", headers=alice_headers).status_code == 204
    assert client.get(f"/api/conversations/{cid}", headers=alice_headers).status_code == 404

def test_list_sorted_by_updated_at_desc(client, alice_headers):
    # 创建三个会话，直接改 DB 的 updated_at 为 2026-01-01/02/03，断言返回顺序为 03、02、01

def test_other_users_conversation_is_hidden(client, alice_headers, bob_headers):
    cid = client.post("/api/conversations", headers=alice_headers).json()["id"]
    for method, path, kwargs in [
        ("get", f"/api/conversations/{cid}", {}),
        ("patch", f"/api/conversations/{cid}", {"json": {"title": "hacked"}}),
        ("delete", f"/api/conversations/{cid}", {}),
    ]:
        r = getattr(client, method)(path, headers=bob_headers, **kwargs)
        assert r.status_code == 404 and r.json()["detail"] == "会话不存在"
    assert client.get(f"/api/conversations/{cid}", headers=alice_headers).json()["title"] == "新对话"

@pytest.mark.parametrize("title", ["", "   ", "x" * 101])
def test_rename_validation(client, alice_headers, title):
    cid = client.post("/api/conversations", headers=alice_headers).json()["id"]
    assert client.patch(f"/api/conversations/{cid}", headers=alice_headers, json={"title": title}).status_code == 422

def test_delete_cascades_messages(client, alice_headers):
    # 创建会话，直接用 SessionLocal 插入一条 user 与一条 assistant 消息；DELETE 后断言 messages 表对应行数为 0

@pytest.mark.parametrize("content,expected", [
    ("你好", "你好"),
    ("第一行\n第二行", "第一行"),
    ("a" * 30, "a" * 30),
    ("a" * 31, "a" * 30 + "…"),
])
def test_build_auto_title(content, expected):
    assert build_auto_title(content) == expected

def test_conversations_require_auth(client):
    assert client.get("/api/conversations").status_code == 401
```

运行 `pytest tests/test_conversations.py -v`，预期：FAIL。

- [ ] **步骤 3：实现后端会话管理**

`schemas/conversation.py`：`ConversationOut`、`ConversationDetailOut`、`ConversationUpdateIn`（`title: str`，`field_validator` 去首尾空白，空或长度 > 100 抛 `ValueError("标题长度需为 1-100 个字符")`）。`MessageOut` 的 `sources` 用 `list[SourceItem] | None`，`SourceItem{index:int, title:str, url:str, snippet:str}`。`ConversationDetailOut` 用 `get_conversation_detail` 返回的已加载 messages，避免额外查询。

`conversation_service.py`：所有查询都带 `Conversation.user_id == user_id`；`get_conversation_detail` 用 `select(Conversation).options(selectinload(Conversation.messages)).where(...)`；`build_auto_title` 取 `content.strip().splitlines()[0].strip()`，超过 30 字符截为前 30 字符 + `"…"`；`update_conversation_title` 同时更新 `updated_at=utcnow_naive()`；`delete_conversation` 提交后返回。

`routes/conversations.py`：所有路由 `Depends(get_current_user)`；`DELETE` 返回 `Response(status_code=204)`；依赖 `get_db`。

运行 `pytest tests/test_conversations.py -v`，预期：全部 passed。

- [ ] **步骤 4：写前端失败测试**

`frontend/tests/sidebar.test.tsx`（渲染纯展示组件 `Sidebar`，不请求网络）：
- 渲染两个会话，当前会话有 `aria-current="page"`；点击“新建对话”触发 `onNew`；点击另一会话链接触发导航目标。
- 点击 `aria-label="重命名会话"` 打开对话框（输入框 label “会话标题”）；输入 `"  新标题  "` 点击“保存”，断言 `onRename(id, "新标题")` 被调用；输入空白时保存按钮禁用或提示“标题不能为空”。
- 点击 `aria-label="删除会话"` 出现确认文案“删除后会话和消息将无法恢复”，点击“删除”调用 `onDelete(id)`，点击“取消”不调用。
- 底部显示用户名与“退出登录”按钮，点击触发 `onLogout`。

运行 `cd frontend && npm test -- tests/sidebar.test.tsx`，预期：FAIL。

- [ ] **步骤 5：实现前端会话管理**

`types/index.ts` 增加 `User`、`PublicConfig`、`SourceItem`、`Message`、`Conversation`、`ConversationDetail`。

`api/conversations.ts` 使用 `request`；DELETE 用 `request<void>` 时允许 204 无正文（`http.ts` 对 204 返回 `undefined as T`）。

`Sidebar.tsx` props：

```ts
interface SidebarProps {
  user: User;
  conversations: Conversation[];
  activeId: number | null;
  loading: boolean;
  open: boolean;
  onClose: () => void;
  onNew: () => void;
  onRename: (id: number, title: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onLogout: () => void;
}
```

样式：宽 260px，浅灰蓝背景，当前会话高亮；会话列表用 `<ul>`，每个会话用 `<li>` 包裹并包含 `Link to={/chat/${id}}`；重命名/删除按钮在 `group` 中悬浮/聚焦可见（移动端常显），`aria-label="重命名会话"` / `"删除会话"`；弹窗用固定遮罩，内部受控输入、错误提示、禁用提交中按钮；删除弹窗按钮文案“取消”“删除”。底部显示 `user.username` 与“退出登录”。`open` 控制小屏抽屉（`fixed inset-y-0 left-0 z-40 ... md:static md:translate-x-0`）。

`ChatPage.tsx`（本任务阶段，任务 4 再接入聊天）：
- 登录用户来自 `useAuth`；挂载时并行 `fetchPublicConfig()` 与 `listConversations()`，失败显示顶部错误条 `role="alert"`。
- 状态：`conversations`、`config`、`activeId = Number(useParams().conversationId) || null`、`mobileSidebarOpen`、`pageError`。
- 路由为 `/chat/:id` 时调用 `getConversation(id)` 更新标题与占位消息区（消息渲染在任务 4 实现，本任务仅保存 `loadedTitle`）；路由为 `/chat` 时清空。
- `handleNew`：`navigate("/chat")` 并关闭移动抽屉；`handleRename` 调 API 成功后替换列表项，失败设 `pageError`；`handleDelete` 成功后从列表移除，若删除的是当前会话则 `navigate("/chat")`；`handleLogout` 调 `logout()`。
- 布局：`<div className="flex h-screen">` + `Sidebar` + 主区；主区顶部有移动端菜单按钮（`aria-label="打开侧边栏"`，`md:hidden`）与会话标题；中间显示欢迎语“今天想聊点什么？”和“DeepChat”品牌（本阶段无输入框）；背景白色，主色 `#4d6bfe` 定义在 `index.css` 的 `@theme` 中（`--color-brand: #4d6bfe`）。

更新 `app.test.tsx`：访问 `/chat` 未登录仍跳登录页；另加已登录场景时 mock `fetch` 返回 `/api/auth/me`、`/api/config`、`/api/conversations`，断言出现“今天想聊点什么？”与“新建对话”。

运行：

```bash
cd frontend && npm test -- tests/sidebar.test.tsx tests/app.test.tsx && npm run build
```

预期：全部 passed，构建成功。

- [ ] **步骤 6：提交并合并**

```bash
git add backend frontend
git commit -m "feat: add conversation CRUD, sidebar, and conversation history loading"
git switch dev
git merge --no-ff feature/conversations -m "merge: feature/conversations into dev"
```

---

## 任务 4：流式对话、Markdown 渲染与模型切换

**分支：** `feature/chat-stream`

**文件：**
- 创建：`backend/app/services/llm/__init__.py`、`backend/app/services/llm/base.py`、`backend/app/services/llm/mock.py`、`backend/app/services/llm/deepseek.py`、`backend/app/services/chat_service.py`、`backend/app/api/routes/chat.py`
- 创建：`backend/tests/test_deepseek_provider.py`、`backend/tests/test_chat_stream.py`
- 创建：`frontend/src/lib/sse.ts`、`frontend/src/lib/format.ts`、`frontend/src/api/chat.ts`、`frontend/src/hooks/useChat.ts`
- 创建：`frontend/src/components/chat/MarkdownRenderer.tsx`、`frontend/src/components/chat/CodeBlock.tsx`、`frontend/src/components/chat/MessageItem.tsx`、`frontend/src/components/chat/MessageList.tsx`、`frontend/src/components/chat/ModelSelector.tsx`、`frontend/src/components/chat/Composer.tsx`
- 创建：`frontend/tests/sse.test.ts`、`frontend/tests/markdown.test.tsx`、`frontend/tests/composer.test.tsx`
- 修改：`backend/app/core/deps.py`、`backend/app/api/router.py`、`backend/app/schemas/chat.py`、`frontend/package.json`、`frontend/src/index.css`、`frontend/src/types/index.ts`、`frontend/src/pages/ChatPage.tsx`、`frontend/tests/app.test.tsx`

**接口（本任务阶段版本，任务 5/6 扩展）：**
- `llm/base.py`：`ChatMessage{role: Literal["system","user","assistant"], content: str}`（frozen dataclass）、`class LLMError(Exception)`、`class LLMProvider(Protocol): def stream_chat(self, *, model_key: Literal["flash","pro"], messages: list[ChatMessage]) -> Iterator[str]`。
- `llm/deepseek.py`：`DeepSeekProvider(settings: Settings, client: httpx.Client | None = None)`；`MockLLMProvider(settings: Settings)`。
- `core/deps.py`：`get_llm_provider() -> LLMProvider`（`llm_provider=="mock"` 返回 `MockLLMProvider`，否则 `DeepSeekProvider`）。
- `schemas/chat.py`：本任务 `ChatStreamIn{content: str, model: Literal["flash","pro"] = "flash"}`（`content` 去首尾空白后 1–8000 字符，否则 422）。
- `chat_service.py`：`PreparedChat` dataclass（`conversation_id`, `content`, `model_key`, `auto_title`, `messages`）；`prepare_chat(db, user_id, conversation_id, content, model_key) -> PreparedChat`（保存用户消息、必要时更新标题并提交、构建最近 `CHAT_CONTEXT_MESSAGES` 条上下文）；`stream_chat_events(prepared: PreparedChat, llm: LLMProvider) -> Iterator[str]`；`sse_event(payload: dict) -> str`。
- SSE 事件本任务：`title`、`content`、`done`、`error`。
- 前端 `lib/sse.ts`：`createSSEParser(onEvent: (event: ChatStreamEvent) => void): { feed(chunk: Uint8Array): void; flush(): void }`。
- 前端 `api/chat.ts`：`streamChat(conversationId: number, payload: {content: string; model: "flash"|"pro"}, handlers: {onEvent; signal?: AbortSignal}): Promise<void>`。
- 前端 `useChat`：见步骤 6。

- [ ] **步骤 1：创建分支并安装前端新依赖**

```bash
git switch dev && git switch -c feature/chat-stream
cd frontend && npm install react-markdown remark-gfm highlight.js
```

- [ ] **步骤 2：写后端失败测试**

`backend/tests/test_deepseek_provider.py` 使用 `httpx.MockTransport`，不访问外网：
- `test_request_uses_mapped_model_and_stream_true`：构造 `Settings(_env_file=None, deepseek_api_key="sk-test", deepseek_model_flash="flash-real", deepseek_model_pro="pro-real")`，provider 注入 `httpx.Client(transport=httpx.MockTransport(handler))`；调用 `list(provider.stream_chat(model_key="pro", messages=[ChatMessage("user","你好")]))`；断言捕获请求 URL 为 `https://api.deepseek.com/chat/completions`，JSON `model=="pro-real"`、`stream is True`、`messages==[{"role":"user","content":"你好"}]`、`Authorization=="Bearer sk-test"`。
- `test_parses_content_sse_and_done`：响应体依次为两个 `choices[0].delta.content` 与 `data: [DONE]`，断言产出 `["你", "好"]`。
- `test_non_200_raises_llm_error_without_key`：返回 401 与包含 `sk-test` 的正文；`pytest.raises(LLMError)`，异常文本包含 `401` 且不含 `sk-test`。
- `test_missing_api_key_raises_llm_error`：Key 为空时抛 `LLMError`，消息含“未配置 DeepSeek API Key”。

`backend/tests/test_chat_stream.py`：
- `test_stream_returns_title_content_done_and_persists`：注册用户 → 创建会话 → `client.stream("POST", f"/api/conversations/{cid}/messages/stream", json={"content":"你好","model":"flash"}, headers=headers)`；解析所有 `data:` JSON；事件顺序为 `title` → 若干 `content` → `done`；`title=="你好"`；拼接 `content` 包含 `deepseek-v4.1-flash`、```python 代码块和表格；DB 中最后一条消息 `role=="assistant"`、`status=="completed"`、`model_key=="flash"`、`thinking_enabled==0`、`web_search_enabled==0`、`content` 等于拼接文本、`reasoning is None`；会话标题变为“你好”；`GET /api/conversations/{cid}` 返回 2 条消息且顺序为 user、assistant。
- `test_model_pro_is_used_when_selected`：请求 `model:"pro"`，响应正文含 `deepseek-v-Pro`，保存消息 `model_key=="pro"`。
- `test_long_first_message_auto_title_truncates`：内容 40 个 `a`，标题事件与 DB 标题均为前 30 个 `a` + `…`。
- `test_custom_title_is_not_overwritten`：先 PATCH 标题为“自定义”，再发消息，不出现 `title` 事件且标题保持“自定义”。
- `test_blank_content_rejected`：`content:"   "` 返回 422 且消息数为 0；`model:"other"` 返回 422；`content` 长 8001 返回 422。
- `test_stream_requires_auth_and_ownership`：无 token 401；`bob` 向 `alice` 的会话发消息 404 `"会话不存在"` 且不新增用户消息。
- `test_history_context_includes_text_and_skips_empty_assistant`：先完成一轮对话；直接用 `SessionLocal` 插入一条 `content=""`、`reasoning="只有思考"` 的 assistant 消息；再用注入的捕获提供方（`app.dependency_overrides[get_llm_provider]` 返回产出 `"ok"` 的假提供方）发送第二条；断言提供方收到的 `messages` 最后一条是当前用户消息，之前包含第一轮 user 和 assistant 正文，不包含空 content 的助手消息。
- `test_llm_error_emits_error_event_without_assistant`：override 提供方 `stream_chat` 抛 `LLMError("模型服务返回错误（500）")`；事件含 `{"type":"error","message":"模型服务返回错误（500）"}`；无 assistant 消息落库，user 消息保留。
- `test_error_after_partial_content_saves_error_status`：假提供方先产出 `"部分"` 再抛 `LLMError("中断")`；事件含 content 与 error；助手消息 `status=="error"`、`content=="部分"`。
- `test_closed_generator_saves_stopped_partial`：直接构造 `PreparedChat` 并调用 `stream_chat_events`，假提供方无限产出 `"片段"`；`next(events)` 取到 title 后再取到第一个 content；`events.close()`；断言数据库最后助手消息 `status=="stopped"`、`content=="片段"`。（测试中使用 `SessionLocal`，注意先关闭旧连接或 `expire_all`。）

运行 `pytest tests/test_deepseek_provider.py tests/test_chat_stream.py -v`，预期：FAIL。

- [ ] **步骤 3：实现后端流式对话**

`llm/base.py` 按上述接口；`llm/deepseek.py`：
- 无 Key 抛 `LLMError("未配置 DeepSeek API Key，请在后端 .env 中配置")`。
- `stream_chat` 按设计 §7.6 发请求；未注入 client 时在方法内创建 `httpx.Client(timeout=httpx.Timeout(connect=10, read=120, write=30, pool=10))` 并用 `finally` 关闭；注入 client 时不关闭。
- 逐行解析：跳过空行与 `:` 开头注释；只处理 `data:` 前缀；`[DONE]` 结束；JSON 解析失败抛 `LLMError("模型服务返回了无法解析的数据")`；读取 `choices[0].delta.content` 产出非空字符串；`error` 字段转 `LLMError(str(error)[:200])`。
- 非 2xx：读取正文并截断 200 字符组成 `LLMError(f"模型服务返回错误（{resp.status_code}）")`，绝不包含请求头/Key。

`llm/mock.py`：`stream_chat` 取 `messages` 中最后一条 `role=="user"` 的 `content`，截取前 30 字符并换行替换为空格，得到 `preview`；`display = settings.deepseek_model_flash if model_key=="flash" else settings.deepseek_model_pro`。正文模板：

````markdown
### 关于「{preview}」的回答

当前使用模型：**{display}**。

- 支持流式 Markdown 渲染
- 支持标题、列表、行内代码 `example`
- 支持代码块与表格

```python
def hello(name: str) -> str:
    return f"Hello, {name}!"
```

| 功能 | 状态 |
| --- | --- |
| 流式输出 | 正常 |
| 模型切换 | 正常 |
````

将正文切成每段 8 个字符的块，逐块 `yield`；若 `settings.mock_stream_delay_ms > 0` 则每块前 `time.sleep(delay_ms / 1000)`。

`core/deps.py` 增加 `get_llm_provider`（可 `lru_cache`，返回无状态对象）。

`chat_service.py`：
- `prepare_chat`：先用 `get_conversation_or_raise` 校验归属；查询会话消息数判断是否首条；`auto_title = build_auto_title(content)` 仅当消息数为 0 且 `conversation.title == DEFAULT_TITLE`，否则 `None`；插入用户消息（`role="user"`, `status="completed"`）；有 `auto_title` 则设置标题；更新 `updated_at`；`db.commit()`。
- 提交后查询最近 `settings.chat_context_messages` 条（按 `id DESC` 取再反转），映射为 `ChatMessage`：user 全部保留；assistant 仅保留 `content.strip()` 非空者，且只发送 `content`。确保最后一条是当前用户消息。
- `stream_chat_events`：先生成 `title` 事件（若有）；`SessionLocal()` 在生成器内部创建，`finally: db.close()`；迭代 `llm.stream_chat(...)`，逐块产出 `content` 事件并累积。
  - 正常结束且 `content_parts` 非空：调用 `_save_assistant(...)` 保存 `status="completed"`、`model_key`、`thinking_enabled=False`、`web_search_enabled=False`，更新会话 `updated_at`，产出 `{"type":"done","message_id": id}`。
  - 正常结束但正文为空：产出 `{"type":"error","message":"模型未返回内容，请稍后重试"}`，不保存助手消息。
  - `except GeneratorExit`：若已有正文则保存 `status="stopped"`（不 yield），然后 `raise`。
  - `except LLMError as exc`：若已有正文先保存 `status="error"`；产出 `{"type":"error","message": str(exc)}`。
  - `except Exception`：`logging.exception("chat stream failed")`；若有正文保存 `status="error"`；产出 `{"type":"error","message":"服务暂时不可用，请稍后重试"}`。
  - `_save_assistant(...)` 用生成器自己的会话，提交后返回 `message.id`；保存前更新 `conversation.updated_at`。

`routes/chat.py`：同步 `def` 路由，`POST /conversations/{conversation_id}/messages/stream`；依赖 `get_db`、`get_current_user`、`get_llm_provider`；调用 `prepare_chat` 后返回 `StreamingResponse(stream_chat_events(prepared, llm), media_type="text/event-stream", headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})`。`api/router.py` 挂载。

运行 `pytest tests/test_deepseek_provider.py tests/test_chat_stream.py tests/test_conversations.py tests/test_auth.py -v`，预期：全部 passed。

- [ ] **步骤 4：写前端失败测试**

`frontend/tests/sse.test.ts` 测 `createSSEParser`（用 `TextEncoder` 把字符串编码后可按任意位置切块）：
- 一个事件被拆在两个 `Uint8Array` 块之间，只回调一次且 JSON 正确；
- `\r\n\r\n` 分隔可解析；
- 多行 `data:` 合并后解析；
- 未知 `type` 与非法 JSON 被忽略且不抛错；
- 末尾无空行的完整事件在 `flush()` 后解析；被截断的非法尾块不抛错；
- 非 ASCII 中文在跨字节切分时解码正确（按 UTF-8 字节中间切开测试）。

`frontend/tests/markdown.test.tsx`：
- 渲染 `# 标题\n\n- 一\n- 二\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n行内 `code`` 后，`getByRole("heading", {name:"标题"})`、列表项、表格、行内 code 存在。
- 带 `language-python` 的代码块渲染复制按钮 `getByRole("button", {name:"复制代码"})`；mock `navigator.clipboard.writeText` 后点击，断言以代码文本调用，按钮变为“已复制”。
- `不渲染原始 HTML`：输入 `<script>alert(1)</script>\n\n<img src=x onerror="window.__x=1">`；断言 `container.querySelector("script")`、`container.querySelector("img")` 均为 null，且 `(window as any).__x` 为 undefined（原始 HTML 只能被转义显示或被忽略，不能成为可执行元素）。

`frontend/tests/composer.test.tsx`：
- 输入“你好”按 Enter 调用 `onSend("你好")` 且清空输入框；
- Shift+Enter 不调用 `onSend`，输入框保留换行；
- `IME composing 时 Enter 不发送`：对 textarea 触发 `fireEvent.keyDown(el, { key: "Enter", isComposing: true })`（必要时用 `Object.defineProperty` 注入 `isComposing`），断言 `onSend` 未调用；
- 空白内容按 Enter 不调用 `onSend`；
- `isStreaming=true` 时发送按钮变为“停止生成”，点击调用 `onStop`，模型 `select` 与两个开关均 `toBeDisabled()`；
- 选择 `pro` 触发 `onModelChange("pro")`；点击“深度思考”“联网搜索”触发对应回调。

运行 `cd frontend && npm test -- tests/sse.test.ts tests/markdown.test.tsx tests/composer.test.tsx`，预期：FAIL。

- [ ] **步骤 5：实现前端 SSE、Markdown 与输入组件**

`index.css`：引入 `highlight.js/styles/github.css`（在 `main.tsx` 或 `MarkdownRenderer.tsx` 中 `import`），增加 `.markdown-body` 下标题、段落、列表、表格、引用、`pre`、行内 code 的 Tailwind `@apply` 样式；`@theme` 定义品牌色。

`types/index.ts` 增加：

```ts
export type ModelKey = "flash" | "pro";
export type ChatStreamEvent =
  | { type: "title"; title: string }
  | { type: "content"; text: string }
  | { type: "done"; message_id: number }
  | { type: "error"; message: string };
export interface ChatMessageView extends Message { pending?: boolean; error?: string; }
```

（任务 5/6 再向联合类型中加入 `reasoning`、`sources`、`notice`。）

`lib/sse.ts`：`createSSEParser` 内部 `buffer` 字符串与 `TextDecoder("utf-8")`；`feed(chunk)` 解码 `decoder.decode(chunk, {stream:true})` 追加到 `buffer`，将 `\r\n` 替换为 `\n`，按 `\n\n` 循环切出事件块；`processBlock(block)` 收集 `line.startsWith("data:")` 的行，去掉 `data:` 后至多一个前导空格并 `\n` 拼接，`JSON.parse` 后仅当 `type` 是当前已知集合（任务 4：`title/content/done/error`）才回调；解析异常静默忽略。`flush()` 先 `decoder.decode()` 追加，再处理剩余 `buffer`（若有非空内容则按一个事件块处理）并清空。

`MarkdownRenderer.tsx`：`ReactMarkdown` + `remarkPlugins={[remarkGfm]}`（不启用 `rehype-raw`）；`components` 中：
- `pre: ({children}) => <>{children}</>`；
- `code: ({className, children}) =>` 提取 `/language-([\w-]+)/`，若匹配语言或 `String(children)` 含换行则 `<CodeBlock language={lang} code={String(children).replace(/\n$/, "")} />`，否则 `<code className="...">{children}</code>`；
- `a`: `target="_blank" rel="noreferrer"`。
外层 `div.markdown-body`。

`CodeBlock.tsx`：`{language, code}`；`import hljs from "highlight.js/lib/common"` 并引入 `highlight.js/styles/github.css`。顶部栏显示 `language || "text"` 与复制按钮（`aria-label="复制代码"`），按钮文案“复制”/“已复制”，点击 `navigator.clipboard.writeText(code)` 后 1500ms 恢复。正文为 `<pre><code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} /></pre>`；`highlighted` 的计算：若 `language` 且 `hljs.getLanguage(language)` 为真，用 `hljs.highlight(code, { language }).value`；否则用 `hljs.highlightAuto(code).value`。`highlight.js` 输出已转义 HTML，禁止把未转义的 Markdown 原始内容直接拼进 `innerHTML`。样式基础由 `.markdown-body pre` 提供。

`api/chat.ts`：用 `getToken()` 设置 `Authorization`；`fetch(`${API_BASE}/conversations/${id}/messages/stream`, {method:"POST", headers, body: JSON.stringify(payload), signal})`；`!response.ok` 时 `throw await parseErrorResponse(response)`；`response.body` 为空抛 `ApiError(0,"浏览器不支持流式响应")`；用 `getReader()` 循环 `parser.feed(value)`，结束后 `parser.flush()`；中止时的 `AbortError` 原样抛出。

`ModelSelector.tsx`：`<select aria-label="选择模型" value={model} onChange={...} disabled={disabled}>`，选项来自 `models`，显示 `name`，值为 `key`。

`Composer.tsx` props：

```ts
interface ComposerProps {
  isStreaming: boolean;
  disabled?: boolean;
  model: ModelKey;
  models: { key: ModelKey; name: string }[];
  onModelChange: (m: ModelKey) => void;
  onSend: (content: string) => void;
  onStop: () => void;
}
```

（任务 5/6 再增加 thinking / webSearch 相关 props。）textarea `aria-label="消息输入框"`、placeholder `"给 DeepChat 发送消息"`；受控 `value`；`onKeyDown` 检查 `e.key==="Enter" && !e.shiftKey && !e.nativeEvent.isComposing`；提交 `value.trim()` 非空且非 streaming 时调用 `onSend` 并清空；高度自适应最多 200px；底部工具行左侧 `ModelSelector`，右侧圆形发送按钮（`aria-label="发送消息"`，无内容时禁用）或 `isStreaming` 时停止按钮（`aria-label="停止生成"`，方形图标，调用 `onStop`）。生成中 textarea 仍可输入但不发送。

- [ ] **步骤 6：实现 useChat、消息组件并接入 ChatPage**

`hooks/useChat.ts`：

```ts
interface UseChatOptions {
  conversationId: number | null;
  onCreateConversation: () => Promise<Conversation>;
  onConversationCreated: (conversation: Conversation) => void;
  onTitleUpdated: (conversationId: number, title: string) => void;
  onTurnFinished: (conversationId: number) => void;
  onEnsureError?: (message: string) => void;
}
interface SendOptions { model: ModelKey; }
interface UseChatResult {
  messages: ChatMessageView[];
  isStreaming: boolean;
  loadingHistory: boolean;
  chatError: string | null;
  sendMessage: (content: string, options: SendOptions) => Promise<void>;
  stop: () => void;
  clearError: () => void;
}
```

内部有两个 ref：`streamingConversationIdRef: number | null`（当前流所属会话；流结束后保留，直到切换会话或新建对话）与 `abortRef: AbortController | null`。不变量：**若当前会话正在流式或刚流式完成，`streamingConversationIdRef.current` 等于该会话 id**。

行为：
- 加载 effect（依赖 `[conversationId]`）：
  1. 若 `conversationId !== null && streamingConversationIdRef.current === conversationId`，直接 `return`（新建会话导航或刚流式完的会话不被历史加载覆盖）。
  2. 否则说明已离开旧会话或进入另一个会话：`abortRef.current?.abort()`、`abortRef.current = null`、`streamingConversationIdRef.current = null`、`setIsStreaming(false)`、`setChatError(null)`。
  3. `conversationId === null`：`setMessages([])`、`setLoadingHistory(false)`，返回。
  4. 否则 `setLoadingHistory(true)`，`getConversation(conversationId)`；用 `cancelled` 标志防竞态：成功 `setMessages(detail.messages)`；失败 `setChatError(err instanceof ApiError ? err.message : "加载会话失败，请稍后重试")`；`finally` 中未取消则 `setLoadingHistory(false)`。清理函数设 `cancelled = true`。
- `sendMessage(content, {model})`：若 `isStreaming` 直接返回。
  1. 确定会话 id：若 `conversationId === null`，`try { const conv = await onCreateConversation(); id = conv.id; streamingConversationIdRef.current = id; onConversationCreated(conv); } catch (err) { onEnsureError?.(err instanceof ApiError ? err.message : "创建会话失败，请稍后重试"); return; }`（**先设置 ref 再回调导航**，保证路由 effect 看到 ref 后跳过加载）；否则 `id = conversationId; streamingConversationIdRef.current = id;`。
  2. 函数式追加用户临时消息（`id: -Date.now()`）与助手占位 `{id: -(Date.now()+1), role:"assistant", content:"", reasoning:null, sources:null, model_key:model, thinking_enabled:false, web_search_enabled:false, status:"completed", created_at:new Date().toISOString(), pending:true}`。
  3. `setIsStreaming(true)`、`setChatError(null)`；`const controller = new AbortController(); abortRef.current = controller;`；`let sawDone = false;`。
  4. `await streamChat(id, {content, model}, {onEvent, signal: controller.signal})`。
  5. `onEvent`：先检查 `streamingConversationIdRef.current === id`，否则忽略。用函数式 `setMessages` 更新最后一条助手占位：`content` 追加 `text`；`title` 调用 `onTitleUpdated(id, title)`；`done` 记录 `sawDone = true`，设置 `id=message_id`、`pending=false`、`status="completed"`；`error` 设置 `error=message`、`pending=false`，若正文为空则 `status="error"`。
- `streamChat` 正常 resolve：若 `streamingConversationIdRef.current !== id`（期间已切换会话，effect 已重置状态）直接返回；否则若 `!sawDone`，把最后一条助手占位设为 `pending=false`、`error="连接意外中断，请重试"`；`setIsStreaming(false)`、`abortRef.current = null`、调用 `onTurnFinished(id)`。保留 `streamingConversationIdRef.current = id`。
- `catch (err)`：若 `streamingConversationIdRef.current !== id`（期间已切换会话），直接返回，不更新任何状态。否则若 `err.name === "AbortError"`（用户主动停止，ref 仍等于 id）：函数式更新最后助手占位，若 `content` 非空设 `pending=false, status="stopped"`（保留 reasoning），若 `content` 为空则移除该占位（与后端不保存空正文一致）；`setIsStreaming(false)`、`abortRef.current = null`、`onTurnFinished(id)`。其他错误：设置最后助手占位 `pending=false`、`error = err instanceof ApiError ? err.message : "网络连接失败，请稍后重试"`；`setIsStreaming(false)`、`abortRef.current = null`。
- `stop()`：`abortRef.current?.abort()`。`clearError()`：`setChatError(null)`。
- 切换/新建会话时 effect 会 abort 旧流并把 `streamingConversationIdRef` 清空；旧流的 catch 因 ref 不匹配而不会污染新会话消息。

`MessageItem.tsx` props `{message: ChatMessageView, modelName: string}`：用户消息右对齐（`ml-auto max-w-[85%] rounded-2xl bg-[#eff3ff] px-4 py-2.5`）；助手消息通栏，内容 `MarkdownRenderer`；若 `message.pending && !message.content && !message.error` 显示三点动画与“正在生成回答…”；若 `error` 显示 `role="alert"` 红色错误框（已有正文时在正文下方）；底部 `text-xs text-gray-400` 显示 `modelName`（助手）与 `formatTime(created_at)`；`status==="stopped"` 显示“已停止生成”。`formatTime` 放 `lib/format.ts`（`new Date(iso).toLocaleTimeString("zh-CN", {hour:"2-digit",minute:"2-digit"})`）。

`MessageList.tsx` props `{messages, isStreaming, loading, models}`：加载时显示“加载会话中…”；`div` 滚动容器 `onScroll` 计算 `nearBottom = scrollHeight - scrollTop - clientHeight < 80` 存入 ref；`useEffect([messages])` 在 `nearBottom` 时 `scrollTo({top: scrollHeight})`；消息 `max-w-3xl mx-auto px-4 py-6 space-y-6`。每条助手消息的 `modelName` 按 `message.model_key` 从 `models` 查找（不随底部当前选择变化）。

`ChatPage.tsx` 接入：
- 状态增加 `model`（初始 `localStorage.getItem("deepseek_model")` 为 `pro` 否则 `flash`，切换时写回）、`models`（来自 `config`）；移除任务 3 中 ChatPage 自己拉取会话详情的逻辑，消息统一来自 `useChat`；顶部标题取 `conversations.find(c => c.id === activeId)?.title ?? "新对话"`。
- `useChat({ conversationId: activeId, onCreateConversation: createConversation, onConversationCreated: (conv) => { setConversations(prev => [conv, ...prev.filter(c => c.id !== conv.id)]); navigate(`/chat/${conv.id}`, {replace:true}); }, onTitleUpdated, onTurnFinished, onEnsureError: setPageError })`。
- `onTitleUpdated(id, title)`：替换 `conversations` 中对应项标题，把当前会话移到列表首位（若不在首位）。
- `onTurnFinished`：`void listConversations().then(setConversations).catch(() => {})` 刷新排序。
- 顶部错误条显示 `pageError ?? chatError`。
- 主区：`<MessageList ...>` 位于 `flex-1 overflow-y-auto`；无消息且非加载时显示空状态欢迎语；`<Composer isStreaming={isStreaming} model={model} models={models} onModelChange={...} onSend={(text)=>sendMessage(text,{model})} onStop={stop} />` 固定在底部居中 `max-w-3xl`。
- 新建对话按钮导航 `/chat`；切换会话链接由 Sidebar 完成；`useChat` 在 conversationId 变化时中止旧流。

运行：

```bash
cd frontend && npm test -- tests/sse.test.ts tests/markdown.test.tsx tests/composer.test.tsx tests/sidebar.test.tsx tests/auth-pages.test.tsx tests/app.test.tsx && npm run build
```

预期：全部 passed，构建成功。

- [ ] **步骤 7：提交并合并**

```bash
git add backend frontend
git commit -m "feat: add SSE chat streaming, model switching, and streaming Markdown UI"
git switch dev
git merge --no-ff feature/chat-stream -m "merge: feature/chat-stream into dev"
```

---

## 任务 5：深度思考（后端 + 前端）

**分支：** `feature/deep-thinking`

**文件：**
- 修改：`backend/app/services/llm/base.py`、`backend/app/services/llm/deepseek.py`、`backend/app/services/llm/mock.py`、`backend/app/schemas/chat.py`、`backend/app/services/chat_service.py`、`backend/app/api/routes/chat.py`
- 修改/创建测试：`backend/tests/test_deepseek_provider.py`、`backend/tests/test_chat_stream.py`
- 创建：`frontend/src/components/chat/ThinkingPanel.tsx`、`frontend/tests/thinking.test.tsx`
- 修改：`frontend/src/types/index.ts`、`frontend/src/components/chat/Composer.tsx`、`frontend/src/components/chat/MessageItem.tsx`、`frontend/src/components/chat/MessageList.tsx`、`frontend/src/hooks/useChat.ts`、`frontend/src/pages/ChatPage.tsx`、`frontend/src/lib/sse.ts`、`frontend/src/api/chat.ts`、`frontend/tests/composer.test.tsx`、`frontend/tests/app.test.tsx`（若受 mock 影响）

**接口（最终版）：**
- `llm/base.py`：`StreamChunk(kind: Literal["reasoning","content"], text: str)`；`LLMProvider.stream_chat(*, model_key, messages, thinking: bool) -> Iterator[StreamChunk]`。
- `ChatStreamIn`：`content`、`model`、`thinking: bool = False`。
- SSE 事件增加 `{"type":"reasoning","text":"..."}`。
- 前端 `useChat` 的 `SendOptions` 增加 `thinking: boolean`；`streamChat` payload 增加 `thinking: boolean`。
- 前端 `Composer` props 增加 `thinking: boolean`、`onThinkingChange: (v: boolean) => void`。

- [ ] **步骤 1：创建分支并写后端失败测试**

```bash
git switch dev && git switch -c feature/deep-thinking
```

在 `test_deepseek_provider.py` 中更新已有调用增加 `thinking=False`，并新增：
- `test_thinking_false_does_not_add_thinking_body`：请求 JSON 不含 `thinking` 键。
- `test_thinking_true_merges_configured_body`：`deepseek_thinking_body='{"thinking":{"type":"enabled"},"extra":1}'`、`thinking=True`；断言请求 JSON 同时包含 `thinking=={"type":"enabled"}`、`extra==1`、`model`、`stream`。
- `test_invalid_thinking_body_config_raises_llm_error`：配置 `"not-json"` 且 `thinking=True`；`LLMError` 消息含“深度思考请求参数配置无效”；不发请求。
- `test_parses_reasoning_content_and_reasoning_fallback`：SSE delta 依次含 `reasoning_content:"思"`、`reasoning:"考"`、`content:"答"`；产出 `[StreamChunk("reasoning","思"), StreamChunk("reasoning","考"), StreamChunk("content","答")]`。

在 `test_chat_stream.py` 中更新旧请求默认可不带 `thinking`（默认 false），并新增：
- `test_deep_thinking_streams_reasoning_then_content`：请求 `thinking:true`；事件先出现若干 `reasoning`，之后出现 `content`，二者 `text` 拼接后 reasoning 含“正在分析问题”且 content 含 `deepseek-v4.1-flash`；保存的助手消息 `reasoning` 等于拼接思考文本、`thinking_enabled==1`、`status=="completed"`；`GET /api/conversations/{id}` 返回该消息含相同 `reasoning`。
- `test_thinking_false_has_no_reasoning_events`：事件无 `reasoning`，保存消息 `reasoning is None`、`thinking_enabled==0`。
- `test_thinking_only_response_is_treated_as_empty_error`：override 提供方为产出 `StreamChunk("reasoning","只有思考")` 后结束；事件含 `reasoning` 与 `error`（“模型未返回内容，请稍后重试”）；不保存 assistant 消息。
- `test_reasoning_is_excluded_from_followup_context`：先开深度思考完成一轮，再发一条普通消息（捕获假提供方）；断言第二轮 `messages` 中历史 assistant 仅有 `content` 且 `ChatMessage` 无 reasoning 字段/不包含思考文本。
- `test_thinking_must_be_boolean`：`thinking:"yes"` 返回 422。

运行后端测试，预期：FAIL。

- [ ] **步骤 2：实现后端深度思考**

`base.py` 增加 `StreamChunk` 并改接口签名（`thinking: bool`）。`DeepSeekProvider.stream_chat`：
- 构建 body 时若 `thinking=True`，执行 `json.loads(settings.deepseek_thinking_body)`，要求结果是 `dict`，否则抛 `LLMError("深度思考请求参数配置无效")`；用 `body.update(parsed)` 合并，不得覆盖 `model`/`messages`/`stream`（若配置含这三个键也照常覆盖？——**实现要求：先合并配置，再写回 `model`、`messages`、`stream` 三个固定字段**）。
- 解析 delta：`reasoning = delta.get("reasoning_content") or delta.get("reasoning")`，非空字符串产出 `StreamChunk("reasoning", reasoning)`；`content` 非空产出 `StreamChunk("content", content)`。

`MockLLMProvider.stream_chat`：接受 `thinking`；若为 True，先将固定思考文本切成小段产出 `StreamChunk("reasoning", ...)`：
`["正在分析问题：先理解用户意图，", "再组织回答结构。\n", "检查 Markdown 输出格式。"]`；延迟规则同样适用；之后再按任务 4 产出 `StreamChunk("content", chunk)`。

`ChatStreamIn` 增加 `thinking: bool = False`（Pydantic 默认严格模式不转换字符串 "yes"，可保持默认 lax：`"yes"` 会变 True？——`pydantic` v2 bool 默认接受 `"yes"`/`"on"`；为满足 422 测试，设置 `model_config = ConfigDict(strict=True)` 或对 `thinking` 用 `StrictBool`。采用 `thinking: StrictBool = False`、`model: Literal["flash","pro"]`、`content: str` 自行 `field_validator` 去空白并校验长度）。`model` 的 Literal 在 strict 下仍接受字符串。实现后确认 `thinking:"yes"` 返回 422。

`routes/chat.py` 传 `payload.thinking` 给 `prepare_chat`；`PreparedChat` 增加 `thinking`；`stream_chat_events` 调用 `llm.stream_chat(..., thinking=prepared.thinking)`，迭代 `StreamChunk`：`reasoning` → 累积并产出 `{"type":"reasoning","text":chunk.text}`；`content` → 累积并产出 `content` 事件；保存助手消息时写入 `reasoning="".join(reasoning_parts) or None`、`thinking_enabled=prepared.thinking`；空正文仍按任务 4 规则报错且不保存（即使仅有 reasoning）。

运行 `pytest tests/test_deepseek_provider.py tests/test_chat_stream.py -v`，预期：全部 passed。

- [ ] **步骤 3：写前端失败测试**

`frontend/tests/thinking.test.tsx`：
```tsx
test("流式时自动展开，完成后可折叠", () => {
  const { rerender } = render(<ThinkingPanel reasoning="正在分析问题" isStreaming defaultExpanded />);
  expect(screen.getByText("深度思考中…")).toBeInTheDocument();
  expect(screen.getByText("正在分析问题")).toBeVisible();
  rerender(<ThinkingPanel reasoning="正在分析问题" isStreaming={false} defaultExpanded />);
  expect(screen.getByText("已深度思考")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /已深度思考/ }));
  expect(screen.queryByText("正在分析问题")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /已深度思考/ }));
  expect(screen.getByText("正在分析问题")).toBeVisible();
});
test("历史消息默认折叠", () => {
  render(<ThinkingPanel reasoning="历史思考" isStreaming={false} defaultExpanded={false} />);
  expect(screen.queryByText("历史思考")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button"));
  expect(screen.getByText("历史思考")).toBeInTheDocument();
});
test("无思考内容时不渲染", () => {
  const { container } = render(<ThinkingPanel reasoning="" isStreaming={false} />);
  expect(container).toBeEmptyDOMElement();
});
```

`composer.test.tsx` 增加：渲染 `thinking={false}`，点击“深度思考”调用 `onThinkingChange(true)`；`thinking={true}` 时按钮 `aria-pressed="true"`；生成中“深度思考”按钮禁用。

运行前端测试，预期：FAIL。

- [ ] **步骤 4：实现前端深度思考**

- `types/index.ts`：`ChatStreamEvent` 增加 `{ type: "reasoning"; text: string }`；`Message` 已有 `reasoning`、`thinking_enabled`。
- `lib/sse.ts` 已知事件集合加入 `"reasoning"`。
- `api/chat.ts` payload 类型增加 `thinking: boolean`。
- `useChat`：`SendOptions{model, thinking}`；请求体传 `thinking`；助手占位 `thinking_enabled: options.thinking`；`onEvent` 处理 `reasoning`：追加到 `reasoning` 字符串（`(m.reasoning ?? "") + e.text`）；`AbortError` 分支若 `content` 为空则移除占位（即使有 reasoning），与后端不保存规则一致。
- `ThinkingPanel.tsx` props `{reasoning: string; isStreaming: boolean; defaultExpanded?: boolean}`：`reasoning` 为空返回 `null`；`const [expanded, setExpanded] = useState(defaultExpanded ?? isStreaming)`；按钮（`type="button"`, `aria-expanded={expanded}`）显示图标 + `isStreaming ? "深度思考中…" : "已深度思考"` + 旋转 Chevron；`expanded` 时渲染 `<div className="whitespace-pre-wrap text-sm text-gray-500 ...">{reasoning}</div>`（流式中末尾可加闪烁光标样式）。
- `MessageItem`：助手消息有 `reasoning` 或（`message.thinking_enabled && message.pending`）时在正文上方渲染 `<ThinkingPanel reasoning={message.reasoning || "正在思考…"} isStreaming={!!message.pending} defaultExpanded={!!message.pending} />`；历史助手消息 `pending` 为假，`defaultExpanded=false`。
- `Composer`：props 增加 `thinking`、`onThinkingChange`；工具行加入按钮（`type="button"`, `aria-pressed={thinking}`, `disabled={isStreaming}`, 文案“深度思考”）；点击 `onThinkingChange(!thinking)`。
- `ChatPage`：状态 `thinking`（`useState(false)`）；发送时 `sendMessage(text, {model, thinking})`；`<Composer thinking={thinking} onThinkingChange={setThinking} ... />`；`MessageList`/`MessageItem` 不需要改签名，模型名照旧传入。
- 更新 `app.test.tsx` 的 fetch mock：`/api/config` 若涉及，无需变；确保聊天页测试仍通过。

运行：

```bash
cd frontend && npm test -- tests/thinking.test.tsx tests/composer.test.tsx tests/sse.test.ts tests/app.test.tsx && npm run build
```

预期：全部 passed，构建成功。

- [ ] **步骤 5：提交并合并**

```bash
git add backend frontend
git commit -m "feat: add deep thinking stream, toggle, and collapsible reasoning panel"
git switch dev
git merge --no-ff feature/deep-thinking -m "merge: feature/deep-thinking into dev"
```

---

## 任务 6：Tavily 联网搜索与引用来源（后端 + 前端）

**分支：** `feature/web-search`

**文件：**
- 创建：`backend/app/services/search/__init__.py`、`backend/app/services/search/base.py`、`backend/app/services/search/tavily.py`、`backend/app/services/search/mock.py`
- 创建：`backend/tests/test_tavily_provider.py`、`backend/tests/test_chat_search.py`
- 创建：`frontend/src/components/chat/SourceList.tsx`、`frontend/tests/source-list.test.tsx`
- 修改：`backend/app/core/deps.py`、`backend/app/schemas/chat.py`、`backend/app/services/chat_service.py`、`backend/app/api/routes/chat.py`
- 修改：`frontend/src/types/index.ts`、`frontend/src/lib/sse.ts`、`frontend/src/api/chat.ts`、`frontend/src/hooks/useChat.ts`、`frontend/src/components/chat/Composer.tsx`、`frontend/src/components/chat/MessageItem.tsx`、`frontend/src/components/chat/MessageList.tsx`、`frontend/src/pages/ChatPage.tsx`、`frontend/tests/composer.test.tsx`、`frontend/tests/app.test.tsx`（若受影响）

**接口（最终版）：**
- `search/base.py`：`SearchResult{title, url, snippet}`（frozen dataclass）、`SearchError`、`SearchProvider.search(query: str, max_results: int) -> list[SearchResult]`。
- `search/tavily.py`：`TavilySearchProvider(settings: Settings, client: httpx.Client | None = None)`；`search/mock.py`：`MockSearchProvider(settings: Settings)`。
- `core/deps.py`：`get_search_provider() -> SearchProvider`。
- `ChatStreamIn` 增加 `web_search: StrictBool = False`。
- SSE 增加 `{"type":"sources","items":[{index,title,url,snippet}]}` 与 `{"type":"notice","message":"..."}`。
- 前端 `Message` 增加 `notice?: string`（客户端字段）；`useChat` 的 `SendOptions` 增加 `webSearch: boolean`；`streamChat` payload 增加 `web_search: boolean`；`Composer` props 增加 `webSearch: boolean`、`onWebSearchChange`。

- [ ] **步骤 1：创建分支并写后端失败测试**

```bash
git switch dev && git switch -c feature/web-search
```

`backend/tests/test_tavily_provider.py`（`httpx.MockTransport`）：
- `test_search_sends_expected_request_and_maps_results`：Settings `tavily_api_key="tvly-test"`、`tavily_api_url="https://api.tavily.com/search"`；调用 `provider.search("今天天气", 5)`；断言请求 JSON `api_key=="tvly-test"`、`query=="今天天气"`、`max_results==5`、`search_depth=="basic"`；响应 `{"results":[{"title":"天气","url":"https://example.com/a","content":"晴"},{"title":"预报","url":"https://example.com/b","content":"多云"}]}`；断言返回两条且 `SearchResult("天气","https://example.com/a","晴")`。
- `test_snippet_truncated_to_300_chars`：content 为 400 个字符，断言 `len(snippet)==300`。
- `test_missing_key_raises_search_error`：空 Key 抛 `SearchError`，消息含“未配置 Tavily API Key”。
- `test_non_200_and_bad_json_raise_search_error_without_key`：500 响应体含 `tvly-test` → `SearchError` 不含 key；响应体 `"not json"` → `SearchError`。

`backend/tests/test_chat_search.py`（默认 Mock 提供方）：
- `test_search_success_emits_sources_and_injects_context`：请求 `web_search:true`；事件中 `sources` 出现在第一个 `content` 之前，`items` 长度为 2，`index` 为 1、2，`url` 为 `https://example.com/mock-1`、`.../mock-2`，标题含“模拟搜索结果”；保存的助手消息 `sources` 等于事件 items、`web_search_enabled==1`；`GET /api/conversations/{id}` 返回 `sources` 数组。
- `test_search_results_are_sent_to_llm_as_system_context`：override `get_llm_provider` 捕获 messages；override `get_search_provider` 返回固定结果 `[SearchResult("标题一","https://a.test","摘要一")]`；发送 `web_search:true`；断言捕获 messages 中：历史之后、最后一条用户消息之前有一条 `role=="system"`，内容包含 `[1] 标题：标题一`、`URL：https://a.test`、`摘要：摘要一` 与引用标注要求；最后一条是用户消息。
- `test_empty_search_results_emits_empty_sources_and_still_answers`：override 搜索返回 `[]`；事件含 `{"type":"sources","items":[]}`，无 `notice`，有 content 与 done。
- `test_search_failure_emits_notice_and_still_answers`：override 搜索抛 `SearchError("搜索服务不可用")`；事件含 `notice`（`message=="联网搜索暂不可用，已跳过搜索继续回答"`）且仍有 content 与 done；无 sources 事件；助手消息 `status=="completed"`、`sources is None`、`web_search_enabled==1`。
- `test_search_false_skips_search_and_has_no_sources`：override 搜索为断言被调用即失败的替身；`web_search:false` 正常回答，无 sources/notice。
- `test_web_search_must_be_boolean`：`web_search:"yes"` 返回 422。

运行后端测试，预期：FAIL。

- [ ] **步骤 2：实现后端联网搜索**

`search/base.py` 按接口定义。`TavilySearchProvider.search`：
- 无 Key 抛 `SearchError("未配置 Tavily API Key，请在后端 .env 中配置")`。
- `with client...` 模式同 DeepSeekProvider（未注入时创建并关闭）。
- POST JSON `{"api_key": key, "query": query, "max_results": max_results, "search_depth": "basic"}`；`headers={"Content-Type":"application/json"}`。
- 捕获 `httpx.HTTPError` 转 `SearchError("联网搜索服务请求失败，请稍后重试")`；非 2xx 读取正文截断 200 字符转 `SearchError(f"联网搜索服务返回错误（{status}）")`（不含 key）；JSON 解析失败或 `results` 不是列表转 `SearchError("联网搜索服务返回了无法解析的数据")`。
- 每条取 `str(item.get("title",""))[:200]`、`str(item.get("url",""))`、`str(item.get("content",""))[:300]`；跳过缺少 URL 的项；结果数量不超过 `max_results`。

`MockSearchProvider.search(query, max_results)`：返回 `[SearchResult(title=f"模拟搜索结果 1：{query[:20]}", url="https://example.com/mock-1", snippet="这是第一条模拟搜索摘要，用于验证联网搜索结果注入与引用展示。"), SearchResult(title=f"模拟搜索结果 2：{query[:20]}", url="https://example.com/mock-2", snippet="这是第二条模拟搜索摘要。")]`，再按 `max_results` 截断（默认 5 返回 2 条）。

`core/deps.py` 增加 `get_search_provider`（mock 返回 `MockSearchProvider`，否则 `TavilySearchProvider`）。

`ChatStreamIn` 增加 `web_search: StrictBool = False`。`PreparedChat` 增加 `web_search: bool`。`routes/chat.py` 注入 `search=Depends(get_search_provider)` 并把 `payload.web_search` 传给 `prepare_chat` 与 `stream_chat_events(prepared, llm, search)`。

`chat_service.py`：
- 新增 `inject_search_context(messages: list[ChatMessage], items: list[SourceItem]) -> list[ChatMessage]`：若 `messages` 为空或最后一条不是 user，直接返回原列表副本（防御性）；把系统消息插到最后一条用户消息之前。系统消息正文按设计 §7.7 模板；空 items 时正文为“未检索到相关网络结果。请根据已有知识回答，并说明未检索到相关来源。”，不加编号列表。
- `stream_chat_events(prepared, llm, search=None)`：
  - `title` 事件之后、调用 LLM 之前：若 `prepared.web_search`：`search is None` 或调用抛 `SearchError` → 产出 `{"type":"notice","message":"联网搜索暂不可用，已跳过搜索继续回答"}`，不改变上下文；成功 → `items = [SourceItem(index=i+1, title=r.title, url=r.url, snippet=r.snippet) for i, r in enumerate(results)]`，产出 `{"type":"sources","items":[item.model_dump() for item in items]}`，`context_messages = inject_search_context(prepared.messages, items)`（空结果也注入空结果提示）。未开启则 `items=[]` 且不调用搜索。
  - 调用 LLM 使用 `context_messages`；保存助手消息时 `sources=[item.model_dump() for item in items] if items else None`、`web_search_enabled=prepared.web_search`。注意搜索失败时 `items=[]`，`sources` 为 `None`；搜索成功但空结果时 `sources=[]`（需区分：用 `searched_ok: bool` 决定 `[]` 还是 `None`）。
  - 其余错误/停止逻辑不变。

运行 `pytest tests/test_tavily_provider.py tests/test_chat_search.py tests/test_chat_stream.py -v`，预期：全部 passed。

- [ ] **步骤 3：写前端失败测试**

`frontend/tests/source-list.test.tsx`：
- 空数组渲染 `null`（container 为空）。
- 两条来源渲染标题“参考来源”、序号 1/2、标题文本、链接 `href`；每个链接 `target="_blank"`、`rel` 含 `noreferrer`。

`composer.test.tsx` 增加：`webSearch={false}` 点击“联网搜索”调用 `onWebSearchChange(true)`；`webSearch={true}` 时 `aria-pressed="true"`；生成中禁用。

运行前端测试，预期：FAIL。

- [ ] **步骤 4：实现前端联网搜索展示**

- `types/index.ts`：`ChatStreamEvent` 增加 `{type:"sources"; items: SourceItem[]}` 与 `{type:"notice"; message: string}`；`ChatMessageView` 增加 `notice?: string`。
- `lib/sse.ts` 已知事件集合加入 `"sources"`、`"notice"`。
- `api/chat.ts` payload 增加 `web_search: boolean`。
- `useChat`：`SendOptions{model, thinking, webSearch}`；请求体 `web_search: options.webSearch`；助手占位 `web_search_enabled: options.webSearch`；`onEvent`：`sources` 设置 `sources: e.items`；`notice` 设置 `notice: e.message`。
- `SourceList.tsx` props `{sources: SourceItem[]}`；空返回 `null`；标题“参考来源”；每条 `<a href={url} target="_blank" rel="noreferrer">` 显示序号、标题，`snippet` 小字可选显示。
- `MessageItem.tsx`：助手消息在正文之后（错误/停止提示之前）渲染 `<SourceList sources={message.sources ?? []} />`；若有 `message.notice` 渲染黄色提示条（`role="status"`）。ThinkingPanel 保持在正文上方。
- `Composer`：工具行加入“联网搜索”开关（`type="button"`, `aria-pressed={webSearch}`, `disabled={isStreaming}`），点击 `onWebSearchChange(!webSearch)`。
- `ChatPage`：状态 `webSearch`（`useState(false)`）；发送 `sendMessage(text, {model, thinking, webSearch})`；传 props 给 `Composer`。
- 更新受影响测试中的 `Composer` 渲染 props（必需传 `thinking/onThinkingChange/webSearch/onWebSearchChange`）。

运行：

```bash
cd frontend && npm test -- tests/source-list.test.tsx tests/composer.test.tsx tests/sse.test.ts tests/thinking.test.tsx tests/app.test.tsx && npm run build
```

预期：全部 passed，构建成功。

- [ ] **步骤 5：提交并合并**

```bash
git add backend frontend
git commit -m "feat: add Tavily web search, source citations, and graceful fallback"
git switch dev
git merge --no-ff feature/web-search -m "merge: feature/web-search into dev"
```

---

## 任务 7：端到端验证、README 与收尾

**分支：** `feature/verification`

**文件：**
- 创建：`README.md`、`frontend/playwright.config.ts`、`frontend/e2e/start-backend.mjs`、`frontend/e2e/helpers.ts`、`frontend/e2e/auth.spec.ts`、`frontend/e2e/chat.spec.ts`、`frontend/e2e/conversations.spec.ts`
- 修改：`frontend/package.json`（加入 `@playwright/test` 与 `e2e` 脚本）、发现缺陷时的对应实现与测试文件

**E2E 运行约定：**
- 使用独立测试库 `deepseek_chat_test`，后端环境：`DB_NAME=deepseek_chat_test`、`LLM_PROVIDER=mock`、`SEARCH_PROVIDER=mock`、`JWT_SECRET=e2e-secret-key-with-at-least-32-chars`、`MOCK_STREAM_DELAY_MS=25`。
- 后端由 `frontend/e2e/start-backend.mjs` 启动：脚本定位 `../../backend`，使用 `process.env.E2E_BACKEND_PYTHON` 或 `backend/.venv/Scripts/python.exe`，先在 `backend` 目录执行 `-m alembic upgrade head`（失败则退出），再 `spawn` `-m uvicorn app.main:app --host 127.0.0.1 --port 8000` 并透传退出码；环境变量在脚本内合并上述测试配置。参考实现：

```js
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../backend");
const python = process.env.E2E_BACKEND_PYTHON || path.join(backendDir, ".venv", "Scripts", "python.exe");
const env = {
  ...process.env,
  DB_NAME: "deepseek_chat_test",
  LLM_PROVIDER: "mock",
  SEARCH_PROVIDER: "mock",
  JWT_SECRET: "e2e-secret-key-with-at-least-32-chars",
  MOCK_STREAM_DELAY_MS: "25",
};
const migrate = spawnSync(python, ["-m", "alembic", "upgrade", "head"], { cwd: backendDir, env, stdio: "inherit" });
if (migrate.status !== 0) process.exit(migrate.status ?? 1);
const server = spawn(python, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"], { cwd: backendDir, env, stdio: "inherit" });
server.on("exit", (code) => process.exit(code ?? 1));
```

- 后端 `webServer`：`command: "node e2e/start-backend.mjs"`，`url: "http://127.0.0.1:8000/api/health"`，`reuseExistingServer: false`，`timeout: 120_000`。
- 前端 `webServer`：`command: "npm run dev -- --host 127.0.0.1 --port 5173"`，`url: "http://127.0.0.1:5173"`，`reuseExistingServer: false`，`timeout: 120_000`。
- 自动化测试前先手动运行一次 `node e2e/start-backend.mjs` 验证迁移与启动（确认后 Ctrl+C 结束），再交给 Playwright 的 `webServer` 管理。

- [ ] **步骤 1：创建分支并安装 Playwright**

```bash
git switch dev && git switch -c feature/verification
cd frontend && npm install -D @playwright/test && npx playwright install chromium
```

若 Chromium 下载失败，停止并告知用户网络/镜像问题，不得跳过 E2E 声称验证通过。

- [ ] **步骤 2：编写 Playwright 配置与 E2E 测试**

`playwright.config.ts`：`testDir: "./e2e"`；`timeout: 60_000`；`expect.timeout: 10_000`；`use { baseURL: "http://127.0.0.1:5173", trace: "retain-on-failure", screenshot: "only-on-failure" }`；`projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]`；`webServer` 为数组：`[{ command: "node e2e/start-backend.mjs", url: "http://127.0.0.1:8000/api/health", reuseExistingServer: false, timeout: 120_000 }, { command: "npm run dev -- --host 127.0.0.1 --port 5173", url: "http://127.0.0.1:5173", reuseExistingServer: false, timeout: 120_000 }]`。前端开发服务器需确保使用 5173 端口且代理到 8000。

`e2e/helpers.ts`：
```ts
export function uniqueUsername(prefix = "e2e"): string {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}
export async function registerUser(page: Page, username = uniqueUsername()): Promise<string> {
  await page.goto("/register");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码", { exact: true }).fill("secret123");
  await page.getByLabel("确认密码").fill("secret123");
  await page.getByRole("button", { name: "注册" }).click();
  await page.waitForURL(/\/chat/);
  return username;
}
export async function sendMessage(page: Page, text: string): Promise<void> {
  await page.getByLabel("消息输入框").fill(text);
  await page.getByLabel("消息输入框").press("Enter");
}
```

`e2e/auth.spec.ts`：
- `注册、退出、错误密码与重新登录`：注册新用户 → URL `/chat`，页面可见欢迎语“今天想聊点什么？”与用户名；点击“退出登录” → 跳 `/login`；输入用户名 + `wrong123` 点击“登录” → 显示“用户名或密码错误”；改为 `secret123` 登录 → 进入 `/chat`。

`e2e/chat.spec.ts`（每个测试独立注册新用户）：
- `流式 Markdown 渲染与刷新恢复`：发送“你好，介绍一下流式渲染” → 等待助手消息出现 `deepseek-v4.1-flash`、标题“关于”和代码块中的 `def hello`；`getByRole("button", { name: "复制代码" })` 存在；`page.reload()` 后消息与代码块仍在。
- `模型切换为 Pro`：`getByLabel("选择模型")` `selectOption("pro")`；发送“测试模型” → 等待助手正文含 `deepseek-v-Pro`；刷新后仍含 `deepseek-v-Pro`。
- `深度思考面板`：点击 `getByRole("button", { name: "深度思考" })`（断言 `aria-pressed="true"`）；发送“思考一下” → 等待“已深度思考”出现；面板内“正在分析问题”可见；点击“已深度思考”后该文本不可见，再次点击恢复。
- `联网搜索来源`：点击“联网搜索”（`aria-pressed="true"`）；发送“今天有什么新闻” → 等待“参考来源”出现，链接 `https://example.com/mock-1` 可见且 `target="_blank"`；助手正文含 `deepseek-v4.1-flash`。
- `停止生成保留部分内容`：在输入框输入长问题并回车后，立即等待 `getByRole("button", { name: "停止生成" })` 并点击；断言页面最终出现“已停止生成”，助手区域仍有部分正文（non-empty）；等待约 1000ms 后刷新页面，仍能看到该用户消息与已停止的部分回答及“已停止生成”（后端保存状态为 `stopped`；若 Mock 流在点击前已结束，可调大 `MOCK_STREAM_DELAY_MS` 至 40 重新运行，不得删除该测试）。

`e2e/conversations.spec.ts`：
- `自动标题、重命名、删除与多会话切换`：
  1. 注册新用户；发送“帮我写一段介绍流式渲染的文字”；等待侧边栏出现标题（自动标题为“帮我写一段介绍流式渲染的文字”，若超过 30 字符则按设计截断；本句 14 字不截断）且助手回复完成。
  2. 定位 `const item = page.locator("li", { hasText: "帮我写一段介绍流式渲染的文字" });`，点击其中的 `getByRole("button", { name: "重命名会话" })` → 对话框 `getByLabel("会话标题")` 填入“测试会话” → 点击“保存” → 侧边栏与顶部标题显示“测试会话”。
  3. `page.reload()` → 会话列表有“测试会话”，点击后历史消息可见。
  4. 点击“新建对话” → 欢迎语出现；发送“第二个会话” → 侧边栏出现两个会话（“第二个会话”和“测试会话”）；点击“测试会话”链接，历史消息恢复。
  5. 定位 `const item = page.locator("li", { hasText: "测试会话" });`，点击其中的 `getByRole("button", { name: "删除会话" })` → 对话框内点击 `getByRole("button", { name: "删除", exact: true })` → 跳转 `/chat`，侧边栏不再有“测试会话”，只剩“第二个会话”；刷新后仍如此。

- [ ] **步骤 3：运行 E2E 并修复缺陷**

```bash
cd frontend && npx playwright test
```

预期：全部 passed。失败时阅读 trace/截图，修复代码并在同分支补/改测试，重新运行；不得通过放宽断言或跳过测试来“通过”。

- [ ] **步骤 4：编写 README**

`README.md` 使用中文，包含：
- 项目简介、功能列表、截图占位可省略；
- 技术栈与目录结构；
- 分支规范：`main` 只读（仅一次空初始提交）、`dev`、`feature/*`、合并命令示例；
- 环境要求：Python 3.13、Node 24、MySQL 5.7；
- 数据库初始化 SQL（创建 `deepseek_chat` 与 `deepseek_chat_test`，`CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`）；
- 后端启动：`cd backend`、创建 venv、安装依赖、复制 `.env.example` 为 `.env` 并填写 DB/JWT；`alembic upgrade head`；`uvicorn app.main:app --reload --port 8000`；说明 Mock 模式配置（`LLM_PROVIDER=mock`、`SEARCH_PROVIDER=mock`）与真实模式配置（DeepSeek、Tavily Key、模型 ID、`DEEPSEEK_THINKING_BODY`）；
- 前端启动：`cd frontend && npm install && npm run dev`，访问 `http://localhost:5173`；
- 测试命令：后端 `pytest`、前端 `npm test`、`npm run build`、E2E `npx playwright test`（说明 E2E 使用测试库与 Mock，需 Chromium，后端 venv 路径如不同需调整 `playwright.config.ts` 中 `webServer` 命令）；
- 文档链接 `docs/design.md`、`docs/plan.md`；
- 已知限制：真实 DeepSeek/Tavily 未联调则注明“待 Key 冒烟”，本地演示级安全，不含会话搜索/置顶/导出等。

- [ ] **步骤 5：完整验证并收集证据**

依次运行并记录实际输出：

```bash
cd backend && .venv/Scripts/python.exe -m pytest -v
cd ../frontend && npm test && npm run build && npx playwright test
git switch dev
git log --oneline --decorate -12
git log --oneline main
```

预期：
- 后端全部测试 passed；
- 前端 Vitest 全部 passed，`npm run build` 无 TypeScript/构建错误；
- Playwright 全部 passed；
- `git log --oneline main` 只有一条 `chore: initialize repository`；`dev` 包含所有 feature 合并提交。

- [ ] **步骤 6：提交并合并**

```bash
git add README.md frontend
git commit -m "test: add Playwright E2E coverage and project runbook"
git switch dev
git merge --no-ff feature/verification -m "merge: feature/verification into dev"
git status --short --branch
```

---

## 完成定义

- [ ] `GET /api/health`、注册、登录、`/me` 正常。
- [ ] 会话新建、列表、自动标题、重命名、删除、历史恢复正常，越权返回 404。
- [ ] 对话以 SSE 流式返回，前端逐块渲染 Markdown，代码块可复制，刷新后保留。
- [ ] `deepseek-v4.1-flash` 与 `deepseek-v-Pro` 可切换，消息记录实际模型。
- [ ] 深度思考开启时先流式展示思考内容，面板可折叠，历史消息可展开查看。
- [ ] 联网搜索开启时展示 Tavily/Mock 来源卡片；失败时提示并继续回答。
- [ ] 停止生成后保留部分内容并标记“已停止生成”，刷新不丢已保存部分。
- [ ] 后端 pytest、前端 Vitest、构建、Playwright E2E 全部通过。
- [ ] `main` 仅一条空初始提交；所有功能提交在 `feature/*` 并通过 `--no-ff` 合并到 `dev`。
- [ ] README 包含可复现的启动、配置、测试说明，并如实标注真实接口是否已联调。
