# DeepChat — DeepSeek 风格 AI 聊天工具

[![CI](https://github.com/ANKLCCa/deepseek-chat/actions/workflows/ci.yml/badge.svg)](https://github.com/ANKLCCa/deepseek-chat/actions/workflows/ci.yml)

DeepChat 是一个前后端分离的全栈 AI 聊天应用：支持注册登录、会话管理、SSE 流式 Markdown 输出、深度思考、Tavily 联网搜索与引用来源，以及 `deepseek-flash` / `deepseek-v4-pro` 双模型切换。

- 规划设计文档：[`docs/design.md`](docs/design.md)
- 实现计划文档：[`docs/plan.md`](docs/plan.md)

## 功能

- 用户名 + 密码注册、登录、退出；Argon2 密码哈希 + JWT 鉴权；数据按用户隔离
- 会话：新建、侧边栏列表、首条消息自动标题、重命名、删除、历史消息持久化与恢复
- 对话：`POST + SSE` 流式输出，Markdown 实时渲染、GFM 表格/列表、代码高亮与复制
- 模型切换：`deepseek-flash`、`deepseek-v4-pro`（真实模型 ID 在 `.env` 配置）
- 深度思考：独立开关，思考过程流式展示在可折叠面板中
- 联网搜索：Tavily 前置检索，结果注入上下文并展示参考来源；搜索失败自动降级并提示
- 可配置的提供方适配层：无真实 Key 时可用 Mock 模式完成全部功能演示与测试

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 19、TypeScript、Vite 6、Tailwind CSS 4、react-markdown、remark-gfm、highlight.js、lucide-react |
| 后端 | Python 3.13、FastAPI、SQLAlchemy 2、PyMySQL、Alembic、Argon2、PyJWT、httpx |
| 数据库 | MySQL 5.7（InnoDB、`utf8mb4` / `utf8mb4_unicode_ci`） |
| 测试 | pytest、Vitest + Testing Library、Playwright（使用系统 Edge） |

## 目录结构

```text
deepseek-chat/
├── backend/                  # FastAPI 后端
│   ├── app/
│   │   ├── api/routes/       # auth / conversations / chat / meta
│   │   ├── core/             # 配置、安全、依赖
│   │   ├── db/               # Base、Engine、Session
│   │   ├── models/           # User / Conversation / Message
│   │   ├── schemas/          # Pydantic 模型
│   │   └── services/         # 业务、LLM 适配、搜索适配
│   ├── alembic/              # 数据库迁移
│   ├── tests/                # 后端测试
│   ├── requirements.txt
│   └── .env.example
├── frontend/                 # React 前端
│   ├── src/
│   │   ├── api/              # HTTP / SSE 接口封装
│   │   ├── components/       # 侧边栏、聊天消息、输入区等
│   │   ├── context/          # AuthContext
│   │   ├── hooks/            # useChat
│   │   ├── lib/              # http、SSE 解析、格式化
│   │   └── pages/            # 登录、注册、聊天页
│   ├── tests/                # Vitest 单元/组件测试
│   └── e2e/                  # Playwright 端到端测试
├── docs/
│   ├── design.md
│   └── plan.md
└── README.md
```

## 环境要求

- Windows（亦适用于 macOS/Linux，命令按平台调整）
- Python 3.13
- Node.js 24 / npm 11
- MySQL 5.7，已启动

## 快速开始

### 1. 创建数据库

使用 MySQL 客户端执行：

```sql
CREATE DATABASE IF NOT EXISTS deepseek_chat
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS deepseek_chat_test
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

`deepseek_chat` 用于开发运行，`deepseek_chat_test` 用于后端测试与 E2E。

### 2. 启动后端

```bash
cd backend
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt   # Linux/macOS: .venv/bin/python
cp .env.example .env
```

编辑 `backend/.env`，至少设置数据库连接和 `JWT_SECRET`：

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=你的MySQL密码
DB_NAME=deepseek_chat
JWT_SECRET=请替换为足够长的随机字符串
```

执行迁移并启动：

```bash
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

健康检查：<http://127.0.0.1:8000/api/health>

#### Mock 模式（不消耗真实 API）

在 `backend/.env` 中设置：

```dotenv
LLM_PROVIDER=mock
SEARCH_PROVIDER=mock
```

即可无 Key 体验流式回答、深度思考、模拟联网搜索、模型切换等全部功能。

#### 真实模型与搜索模式

在 `backend/.env` 中设置：

```dotenv
LLM_PROVIDER=deepseek
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_API_KEY=你的DeepSeekKey
DEEPSEEK_MODEL_FLASH=deepseek-flash
DEEPSEEK_MODEL_PRO=deepseek-v4-pro
DEEPSEEK_THINKING_BODY={"thinking":{"type":"enabled"}}

SEARCH_PROVIDER=tavily
TAVILY_API_URL=https://api.tavily.com/search
TAVILY_API_KEY=你的TavilyKey
SEARCH_MAX_RESULTS=5
```

> 当前 DeepSeek 官方接口 `/models` 返回的模型 ID 为 `deepseek-flash` 与 `deepseek-v4-pro`（早期名称 `deepseek-v4.1-flash` / `deepseek-v-Pro` 会被接口以 400 拒绝）。深度思考请求体 `{"thinking":{"type":"enabled"}}` 已通过真实接口验证。
>
> 自动化测试与浏览器 E2E 使用 Mock 提供方；DeepSeek 真实接口已做流式冒烟验证。Tavily 尚未用真实 Key 联调，填入后如字段有差异只需调整适配层/配置。

### 3. 启动前端

```bash
cd frontend
npm install
npm run dev
```

访问 <http://localhost:5173>。Vite 开发服务器已将 `/api` 代理到 `http://127.0.0.1:8000`。

### 4. 生产构建

```bash
cd frontend
npm run build
```

## Docker 容器化部署

项目提供 `docker-compose.yml`，一条命令启动 MySQL 5.7、FastAPI 后端与 Nginx 前端：

| 服务 | 镜像/构建 | 端口 | 说明 |
|---|---|---|---|
| `mysql` | `mysql:5.7` | `127.0.0.1:3307 → 3306` | 数据卷 `mysql_data`，UTF-8 `utf8mb4` |
| `backend` | `backend/Dockerfile`（python:3.13-slim） | `127.0.0.1:8000 → 8000` | 启动时自动执行 `alembic upgrade head` |
| `frontend` | `frontend/Dockerfile`（node:24 构建 + nginx:1.27） | `${FRONTEND_PORT:-8080} → 80` | 托管静态资源并反向代理 `/api`，SSE 关闭缓冲 |

前置条件：Docker Desktop（Windows）或 Docker Engine + Compose v2。

```bash
# 1. 准备环境变量（根目录 .env 不提交）
cp .env.docker.example .env
# 编辑 .env：至少修改 JWT_SECRET，填入 DEEPSEEK_API_KEY；
# 如需真实联网搜索，设置 SEARCH_PROVIDER=tavily 并填写 TAVILY_API_KEY

# 2. 构建并启动
docker compose up -d --build

# 3. 查看状态与日志
docker compose ps
docker compose logs -f backend

# 4. 访问
# 前端：http://localhost:8080
# 后端健康检查：http://127.0.0.1:8000/api/health
```

停止与清理：

```bash
docker compose down          # 停止容器，保留 MySQL 数据卷
docker compose down -v       # 停止并删除数据卷（会清空数据库）
```

说明：

- 后端镜像以非 root 用户运行，`DEEPSEEK_THINKING_BODY` 等配置均通过根目录 `.env` 注入容器。
- 宿主机 3306 被本机 MySQL 占用时不会冲突：Compose 将 MySQL 映射到 `127.0.0.1:3307`。
- 该 Compose 配置面向 Linux 容器（Windows 需 Docker Desktop 的 Linux containers 模式）；MySQL 5.7 官方镜像仅提供 x86_64。
- `.github/workflows/ci.yml` 在 GitHub Actions 中运行后端 pytest、前端 Vitest/构建，并实际执行 `docker build` 和 `docker compose config` 验证容器配置。

## 测试

### 后端测试（pytest）

确保 MySQL 已启动、`deepseek_chat_test` 存在且 `backend/.env` 中数据库账号可访问。测试夹具会强制切换到测试库、执行 Alembic 迁移、使用 Mock 提供方并清空表数据。

```bash
cd backend
.venv/Scripts/python.exe -m pytest -v
```

### 前端测试（Vitest）

```bash
cd frontend
npm test
```

### 端到端测试（Playwright）

E2E 直接使用系统已安装的 Microsoft Edge（`playwright.config.ts` 中 `channel: "msedge"`），无需下载 Chromium，启动更快。请确保本机已安装 Edge。

```bash
cd frontend
npx playwright test
```

- Playwright 会通过 `e2e/start-backend.mjs` 自动在 8000 端口启动后端（先执行迁移，使用 `deepseek_chat_test` + Mock 提供方），并启动 5173 端口前端。
- 默认使用 `backend/.venv/Scripts/python.exe`；如路径不同，可设置环境变量 `E2E_BACKEND_PYTHON` 指向 Python 可执行文件。
- 失败时产物位于 `frontend/test-results/`，报告位于 `frontend/playwright-report/`。
- 如需改用 Chromium，将 `playwright.config.ts` 的 `channel: "msedge"` 改为 `"chromium"` 并执行 `npx playwright install chromium`。

## 主要配置项

| 变量 | 默认值 | 说明 |
|---|---|---|
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `3306` / `root` / 空 / `deepseek_chat` | MySQL 连接 |
| `JWT_SECRET` | 开发占位值 | JWT 签名密钥，生产必须替换 |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `10080` | 登录有效期（7 天） |
| `LLM_PROVIDER` | `deepseek` | `deepseek` 或 `mock` |
| `DEEPSEEK_MODEL_FLASH` | `deepseek-flash` | Flash 模型真实 ID |
| `DEEPSEEK_MODEL_PRO` | `deepseek-v4-pro` | Pro 模型真实 ID |
| `DEEPSEEK_THINKING_BODY` | `{"thinking":{"type":"enabled"}}` | 深度思考开启时合并进请求体的 JSON |
| `CHAT_CONTEXT_MESSAGES` | `20` | 每次请求带入的最近历史消息条数 |
| `MOCK_STREAM_DELAY_MS` | `0` | Mock 流式输出每块延迟（毫秒），演示可设为 15–40 |
| `SEARCH_PROVIDER` | `tavily` | `tavily` 或 `mock` |
| `SEARCH_MAX_RESULTS` | `5` | 搜索返回条数 |

## API 摘要

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 |
| GET | `/api/config` | 公开配置（模型显示名、模式，不含任何 Key） |
| POST | `/api/auth/register` | 注册并返回 JWT |
| POST | `/api/auth/login` | 登录并返回 JWT |
| GET | `/api/auth/me` | 当前用户 |
| GET/POST | `/api/conversations` | 会话列表 / 新建会话 |
| GET/PATCH/DELETE | `/api/conversations/{id}` | 会话详情与消息 / 重命名 / 删除 |
| POST | `/api/conversations/{id}/messages/stream` | 发送消息并返回 SSE 流 |
| POST | `/api/conversations/{id}/messages/cancel` | 停止当前生成并保存已生成部分 |

SSE 事件（`data: <json>`）：`title`、`sources`、`notice`、`reasoning`、`content`、`done`、`stopped`、`error`。

## 分支规范

```text
main（只读，仅有一条空初始提交）
└── dev（集成分支）
    ├── feature/docs-vibe-coding
    ├── feature/project-foundation
    ├── feature/auth
    ├── feature/conversations
    ├── feature/chat-stream
    ├── feature/deep-thinking
    ├── feature/web-search
    └── feature/verification
```

- `main` 不再接受任何提交、合并或推送。
- 每个任务从 `dev` 新建 `feature/<name>`，完成并自测通过后使用 `git merge --no-ff feature/<name>` 合并回 `dev`。
- 提交信息使用 Conventional Commits：`feat:`、`fix:`、`test:`、`docs:`、`chore:`。

## 已知限制

- DeepSeek 真实接口已用实际 Key 验证模型列表、流式输出与思考参数；Tavily 真实搜索尚未联调，需填入 Tavily Key 后验证。
- 仅浅色主题；不支持会话搜索、置顶、导出、消息编辑/重新生成。
- 不支持第三方登录、找回密码、文件/图片上传。
- JWT 存于 `localStorage`，未实现登录限流与刷新令牌，属于本地演示级安全设计，不适合直接公网生产部署。
- 前端生产构建存在单包超过 500 kB 的提示（主要来自 highlight.js），不影响运行。
