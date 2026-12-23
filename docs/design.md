# DeepChat（DeepSeek 风格聊天工具）规划设计文档

- 日期：2026-12-23
- 状态：待评审
- 仓库：`deepseek-chat`（前端、后端、文档同仓库）
- 配套计划：[`docs/plan.md`](./plan.md)

## 1. 意图与背景

用户希望拥有一个类似 DeepSeek 网页版的聊天工具：登录后可以创建会话，在对话中切换模型、按需开启深度思考和联网搜索，并看到带思考过程、引用来源和 Markdown 排版的流式回答。

这是一个从零开始的全栈项目，用于展示完整的 AI 聊天产品能力，而不是只做一个调用模型接口的 Demo。因此除了“能聊起来”，还要求：

- 用户可以注册、登录，数据按用户隔离；
- 会话和消息真正落库，刷新页面后可恢复；
- 流式输出、深度思考、联网搜索、模型切换均可独立开关并正常工作；
- 研发过程严格遵循 `main` / `dev` / `feature/*` 分支规范；
- 先产出 vibe coding 规划设计与实施计划文档，再按任务分支开发和验证。

## 2. 目标

1. **账号体系**：用户名 + 密码注册、登录、JWT 鉴权、退出登录。
2. **会话管理**：新建会话、侧边栏列表、首条消息自动生成标题、重命名、删除、历史消息持久化与恢复。
3. **流式对话**：基于 SSE 的流式回复，前端边接收边渲染 Markdown（标题、列表、表格、引用、行内代码、代码块高亮与复制）。
4. **模型切换**：在 `deepseek-flash` 与 `deepseek-v4-pro` 之间切换；每个请求携带所选模型，回答保存所用模型。
5. **深度思考**：独立开关。开启后模型思考内容通过单独事件流式返回，前端用可折叠面板展示。
6. **联网搜索**：独立开关。开启后先调用 Tavily 检索，把整理后的结果和编号注入上下文，回答标注引用，前端展示来源卡片。
7. **配置化与可测试**：DeepSeek、Tavily、MySQL 连接均通过后端环境变量配置；无真实 Key 时可用 Mock 提供方跑通全部自动化测试和浏览器验证。
8. **工程规范**：`main` 只保留一次空初始提交；每个任务从 `dev` 新建 `feature/*` 分支，完成后合并回 `dev`，全程不修改、不提交、不推送 `main`。

## 3. 非目标（本期不做）

- 不做会话搜索、置顶、导出/导入、消息编辑与重新生成（用户明确只选“核心会话管理”）。
- 不做第三方登录、邮箱/短信验证码、找回密码、个人资料修改。
- 不做文件/图片上传、多模态输入、语音、AI 绘画。
- 不做管理后台、计费、配额、多租户、国际化。
- 不做生产级部署、HTTPS 终止、反向代理、限流与审计；README 只提供本地开发运行方式。
- 不保证对接真实 DeepSeek/Tavily 服务已联调成功；真实接口行为需用户提供 Key 后再做冒烟验证，自动化验证使用 Mock 提供方。

## 4. 反目标（即使技术上可行也算失败）

- 前端代码、响应或日志中出现 DeepSeek / Tavily 的 API Key。
- 任何用户能够读取、修改、删除其他用户的会话或消息。
- 刷新页面后会话或消息丢失，或流式回答结束后数据库里没有对应记录。
- 直接向 `main` 提交代码，或绕过 `feature/*` 分支在 `dev` 上直接开发功能。
- 为了“像 DeepSeek”引入重型框架或大量无关依赖，导致启动复杂、测试不稳定。
- 把未经验证的模型名写死在多个位置；模型 ID 与思考参数必须集中配置。

## 5. 约束

来自用户和环境的约束：

- 前端：React 19 + TypeScript + Vite + Tailwind CSS，自行实现 DeepSeek 风格界面。
- 后端：FastAPI + SQLAlchemy 2 + PyMySQL + Alembic，Python 3.13（本机已安装）。
- 数据库：本机 phpStudy MySQL 5.7.26（端口 3306，字符集必须使用 `utf8mb4` / `utf8mb4_unicode_ci`，不能使用 MySQL 8 专有排序规则）。本机没有 Docker。
- 前端环境：Node.js 24、npm 11。
- 登录方式：用户名 + 密码；密码 Argon2 哈希；JWT 鉴权。
- Key 管理：服务端统一 `.env`，前端不接触 Key。
- 联网搜索：Tavily。
- 模型名称与思考接口规则尚未核实：模型 ID、Base URL、思考参数 JSON 均可在 `.env` 配置；默认按 OpenAI 兼容的 `/chat/completions` 接口实现。
- 分支约束：`main` 允许一次空初始提交（用户已确认），此后禁止任何提交/推送；`dev` 为集成分支；所有任务在 `feature/*` 开发并合并回 `dev`。
- 新文件夹：`C:\Users\Administrator\Desktop\技能\deepseek-chat`。

## 6. 实现方案与取舍

### 方案 A（采用）：前后端分离单仓库 + REST/SSE + 提供方适配层

- 仓库内 `frontend/`、`backend/`、`docs/` 三个顶层目录。
- 后端分层：`api/routes`（HTTP/SSE 入口）→ `services`（业务）→ `models`（ORM）与 `services/llm`、`services/search`（外部提供方适配）。
- 聊天流式接口使用 `POST + SSE`，前端用 `fetch` 读取 `ReadableStream` 并逐块解析 JSON 事件。
- 后端采用同步 SQLAlchemy + 同步 httpx，SSE 生成器为同步生成器，由 Starlette 在线程池中迭代，避免 Windows 下异步 MySQL 驱动和事件循环阻塞问题。
- 前端不引入状态管理框架，使用 React Context 保存登录态、自定义 `useChat` Hook 管理当前对话流。

**理由**：栈固定、依赖少、接口清晰；同步栈对 Python 3.13 + MySQL 5.7 + Windows 最稳；SSE 对单向 token 流足够，鉴权用请求头即可。

### 方案 B（否决）：WebSocket 全双工

需要额外处理连接鉴权、心跳、重连、消息序号和断线续传，而本产品只有“客户端发一次请求、服务端持续推送”的单向流，复杂度与收益不匹配。

### 方案 C（否决）：引入 LangChain 等编排框架或“工具调用式搜索”

编排框架增加大量抽象和依赖，对自定义模型名和思考参数反而难以掌控；“让模型自行决定是否调用搜索工具”依赖模型工具调用能力，而当前两个模型 ID 的真实规则未知，稳定性不如“先检索、再回答”。本期采用确定性更高的前置检索。

## 7. 总体架构

```text
浏览器（React 19 + Vite + Tailwind）
  │  JSON / SSE（Authorization: Bearer <JWT>）
  ▼
FastAPI（/api）
  ├── auth routes ──────► AuthService ──► users 表
  ├── conversation routes ► ConversationService ──► conversations / messages 表
  ├── chat SSE route ───► ChatService
  │                          ├── SearchProvider（Tavily / Mock）
  │                          └── LLMProvider（DeepSeek / Mock）
  └── config route ─────► 公开模型名称与提供方模式（不含 Key）
                              │
                              ▼
                         MySQL 5.7
```

### 7.1 目录结构

```text
deepseek-chat/
├── backend/
│   ├── app/
│   │   ├── main.py                 # create_app、CORS、路由挂载、异常处理
│   │   ├── core/
│   │   │   ├── config.py           # Settings、模型列表、数据库 URL
│   │   │   ├── security.py         # Argon2 哈希、JWT 签发/校验
│   │   │   └── deps.py             # get_db、get_current_user、提供方依赖
│   │   ├── db/
│   │   │   ├── base.py             # Base、UTC now 工具
│   │   │   └── session.py          # Engine、SessionLocal
│   │   ├── models/
│   │   │   ├── user.py
│   │   │   ├── conversation.py
│   │   │   └── message.py
│   │   ├── schemas/
│   │   │   ├── common.py           # UTC 时间序列化基类
│   │   │   ├── auth.py
│   │   │   ├── conversation.py
│   │   │   └── chat.py
│   │   ├── api/
│   │   │   ├── router.py
│   │   │   └── routes/
│   │   │       ├── auth.py
│   │   │       ├── conversations.py
│   │   │       ├── chat.py
│   │   │       └── meta.py         # /api/health、/api/config
│   │   └── services/
│   │       ├── auth_service.py
│   │       ├── conversation_service.py
│   │       ├── chat_service.py     # 编排检索、LLM、持久化、SSE 事件
│   │       ├── llm/
│   │       │   ├── base.py         # ChatMessage、StreamChunk、LLMProvider、异常
│   │       │   ├── deepseek.py     # OpenAI 兼容流式适配器
│   │       │   └── mock.py         # 本地模拟流
│   │       └── search/
│   │           ├── base.py         # SearchResult、SearchProvider、异常
│   │           ├── tavily.py
│   │           └── mock.py
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/0001_initial_schema.py
│   ├── alembic.ini
│   ├── tests/
│   │   ├── conftest.py
│   │   ├── test_meta.py
│   │   ├── test_auth.py
│   │   ├── test_conversations.py
│   │   ├── test_chat_stream.py
│   │   ├── test_deepseek_provider.py
│   │   ├── test_tavily_provider.py
│   │   └── test_chat_search.py
│   ├── requirements.txt
│   ├── pytest.ini
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx                 # 路由
│   │   ├── index.css               # Tailwind、Markdown 代码高亮样式
│   │   ├── types/index.ts
│   │   ├── lib/
│   │   │   ├── http.ts             # fetch 封装、错误归一化
│   │   │   ├── sse.ts              # SSE 增量解析器
│   │   │   └── format.ts           # 时间、标题截断
│   │   ├── api/
│   │   │   ├── auth.ts
│   │   │   ├── conversations.ts
│   │   │   ├── meta.ts             # 公开配置（模型显示名）
│   │   │   └── chat.ts             # streamChat（POST + ReadableStream）
│   │   ├── context/AuthContext.tsx
│   │   ├── hooks/useChat.ts
│   │   ├── pages/
│   │   │   ├── LoginPage.tsx
│   │   │   ├── RegisterPage.tsx
│   │   │   └── ChatPage.tsx
│   │   └── components/
│   │       ├── layout/Sidebar.tsx
│   │       ├── layout/ProtectedRoute.tsx
│   │       ├── chat/MessageList.tsx
│   │       ├── chat/MessageItem.tsx
│   │       ├── chat/MarkdownRenderer.tsx
│   │       ├── chat/CodeBlock.tsx
│   │       ├── chat/ThinkingPanel.tsx
│   │       ├── chat/SourceList.tsx
│   │       ├── chat/Composer.tsx
│   │       └── chat/ModelSelector.tsx
│   ├── tests/
│   │   ├── setup.ts
│   │   ├── app.test.tsx
│   │   ├── auth-pages.test.tsx
│   │   ├── sidebar.test.tsx
│   │   ├── sse.test.ts
│   │   ├── markdown.test.tsx
│   │   ├── composer.test.tsx
│   │   ├── thinking.test.tsx
│   │   └── source-list.test.tsx
│   ├── e2e/
│   │   ├── start-backend.mjs       # E2E 后端迁移与启动脚本
│   │   ├── helpers.ts
│   │   ├── auth.spec.ts
│   │   ├── chat.spec.ts
│   │   └── conversations.spec.ts
│   ├── playwright.config.ts
│   ├── vite.config.ts
│   ├── vitest.config.ts
│   ├── tsconfig.json
│   ├── package.json
│   └── index.html
├── docs/
│   ├── design.md
│   └── plan.md
├── .gitignore
└── README.md
```

### 7.2 数据库模型（MySQL 5.7，InnoDB，`utf8mb4_unicode_ci`）

**users**

| 列 | 类型 | 约束 |
|---|---|---|
| id | BIGINT | 主键，自增 |
| username | VARCHAR(32) | 唯一，非空（排序规则下不区分大小写） |
| password_hash | VARCHAR(255) | 非空 |
| created_at | DATETIME | 非空，UTC |
| updated_at | DATETIME | 非空，UTC |

**conversations**

| 列 | 类型 | 约束 |
|---|---|---|
| id | BIGINT | 主键，自增 |
| user_id | BIGINT | 外键 → users.id，索引 |
| title | VARCHAR(100) | 非空，默认 `新对话` |
| created_at | DATETIME | 非空，UTC |
| updated_at | DATETIME | 非空，UTC；联合索引 `(user_id, updated_at)` |

**messages**

| 列 | 类型 | 约束 |
|---|---|---|
| id | BIGINT | 主键，自增 |
| conversation_id | BIGINT | 外键 → conversations.id，`ON DELETE CASCADE`；联合索引 `(conversation_id, id)` |
| role | VARCHAR(16) | 非空，`user` / `assistant` |
| content | MEDIUMTEXT | 非空，默认空串 |
| reasoning | MEDIUMTEXT | 可空 |
| sources | JSON | 可空，元素为 `{index,title,url,snippet}` |
| model_key | VARCHAR(16) | 可空，`flash` / `pro` |
| thinking_enabled | TINYINT(1) | 非空，默认 0 |
| web_search_enabled | TINYINT(1) | 非空，默认 0 |
| status | VARCHAR(16) | 非空，`completed` / `stopped` / `error`；用户消息固定 `completed` |
| created_at | DATETIME | 非空，UTC |

说明：

- 所有时间以 UTC 无时区值存入 `DATETIME`，API 输出 ISO 8601 字符串并以 `Z` 结尾，前端按本地时区展示。
- 助手消息的 `reasoning` 不进入后续对话上下文，避免推理模型拒绝历史思考内容；只回传 `role=assistant` 的 `content`。
- 删除会话依赖数据库外键级联和 ORM 级联双重保障。

### 7.3 后端配置项（`backend/.env`）

```dotenv
APP_ENV=development
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=deepseek_chat

JWT_SECRET=replace-with-a-long-random-string
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=10080

LLM_PROVIDER=deepseek              # deepseek | mock
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL_FLASH=deepseek-flash
DEEPSEEK_MODEL_PRO=deepseek-v4-pro
DEEPSEEK_THINKING_BODY={"thinking":{"type":"enabled"}}
CHAT_CONTEXT_MESSAGES=20

SEARCH_PROVIDER=tavily             # tavily | mock
TAVILY_API_URL=https://api.tavily.com/search
TAVILY_API_KEY=
SEARCH_MAX_RESULTS=5
```

- `.env` 不提交；仓库只提交 `.env.example`。
- `DEEPSEEK_THINKING_BODY` 为深度思考开启时合并进请求体的 JSON 对象，默认 `{"thinking":{"type":"enabled"}}`。拿到真实接口文档后只改配置，不改代码。
- `model_key` 到真实模型 ID 的映射由后端完成：`flash → DEEPSEEK_MODEL_FLASH`，`pro → DEEPSEEK_MODEL_PRO`。前端只能提交 `flash` / `pro`。

### 7.4 API 设计

统一前缀 `/api`。除注册/登录/健康检查/公开配置外均要求 `Authorization: Bearer <JWT>`。错误统一 `{"detail": "中文可读信息"}`；参数校验错误返回 422。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 返回 `{status:"ok"}` |
| GET | `/api/config` | 返回公开配置：`models:[{key,name}]`、`llm_mode`、`search_mode`、`search_available`，不含 Key |
| POST | `/api/auth/register` | 请求 `{username,password}`；成功 201，返回 `{access_token,token_type,user}`；用户名冲突 409 |
| POST | `/api/auth/login` | 同上请求；成功 200 返回 token；失败 401 `用户名或密码错误` |
| GET | `/api/auth/me` | 返回当前用户 `{id,username,created_at}` |
| GET | `/api/conversations` | 当前用户会话列表，按 `updated_at DESC, id DESC`；项含 `id,title,created_at,updated_at` |
| POST | `/api/conversations` | 新建空会话，返回 201 和会话对象（标题固定为 `新对话`） |
| GET | `/api/conversations/{id}` | 返回会话及按 `id ASC` 的消息列表；非本人或不存在返回 404 |
| PATCH | `/api/conversations/{id}` | 请求 `{title}`，去掉首尾空白后 1–100 字符；返回更新后的会话 |
| DELETE | `/api/conversations/{id}` | 删除会话及消息，返回 204；非本人或不存在返回 404 |
| POST | `/api/conversations/{id}/messages/stream` | 发送消息并返回 `text/event-stream` |
| POST | `/api/conversations/{id}/messages/cancel` | 请求停止当前生成流；请求体可选 `{stream_id}` 指定具体流，等待后端保存已生成部分后返回 `{cancelled: bool}` |

**发送消息请求体**

```json
{
  "content": "用户输入，1–8000 字符，去除首尾空白后非空",
  "model": "flash",
  "thinking": false,
  "web_search": false
}
```

**校验规则**

- `username`：3–24 个字符，仅允许中文、英文字母、数字、下划线，即 `^[\w\u4e00-\u9fff]{3,24}$`。
- `password`：6–72 个字符。
- `model`：只接受 `flash` 或 `pro`。
- 鉴权失败 401 `登录已过期，请重新登录`（token 无效/过期/缺失）。
- 访问不属于当前用户的会话统一 404 `会话不存在`，不泄露资源是否存在。
- 删除当前会话后消息级联删除。

### 7.5 SSE 协议

响应头：`Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-cache`、`X-Accel-Buffering: no`。

每个事件为一行 JSON 数据加空行：

```text
data: {"type":"reasoning","text":"..."}

data: {"type":"content","text":"..."}

```

事件类型：

| type | 载荷 | 说明 |
|---|---|---|
| `title` | `{title}` | 首条消息触发自动标题，前端更新侧边栏和顶部标题 |
| `sources` | `{items:[{index,title,url,snippet}]}` | 联网搜索完成后、生成回答前发送 |
| `notice` | `{message}` | 非致命降级提示，如“联网搜索暂不可用，已跳过搜索继续回答” |
| `reasoning` | `{text}` | 深度思考增量文本 |
| `content` | `{text}` | 正式回答增量文本（Markdown 原文） |
| `done` | `{message_id}` | 助手消息已落库，流正常结束 |
| `stopped` | `{message_id}` | 用户主动停止；已生成部分保存为 `stopped` 后发出；正文为空时 `message_id` 为 `null` 且不保存助手消息 |
| `error` | `{message}` | 致命错误，前端展示中文错误信息；流结束 |

**处理顺序**

1. 校验登录、会话归属、请求体。
2. 保存用户消息；若会话标题仍是 `新对话` 且此前没有消息，则把首条用户消息首行截断到 30 个字符作为标题（超出加 `…`），更新 `updated_at`，加入 `title` 事件。
3. 构建历史上下文：按时间顺序取最近 `CHAT_CONTEXT_MESSAGES` 条消息；用户消息保留，助手消息只取非空 `content`（跳过空内容），过滤空正文。生成器内部维护独立数据库会话，启动时已提交用户消息与会话更新。
4. 若 `web_search=true`：用最新用户消息调用搜索提供方。
   - 成功：保存来源列表，发出 `sources` 事件，并向上下文追加一条系统消息，列出编号结果（标题、URL、摘要，单条摘要截断到 500 字符），要求模型用 `[编号]` 标注引用、不得编造来源。
   - 失败（无 Key、网络错误、非 2xx、响应格式错误）：发出 `notice`，不中断回答，继续不带搜索上下文调用模型。
5. 调用 LLM 提供方流式生成：`reasoning` 块立即转发为 `reasoning` 事件，`content` 块立即转发为 `content` 事件；模型未返回正文前出错则发 `error`，不保存助手消息。
6. 流正常结束：保存助手消息（`status=completed`、模型、开关状态、`reasoning`、`sources`），更新会话 `updated_at`，发 `done`。
7. 主动停止：前端“停止”按钮先调用 `POST /api/conversations/{id}/messages/cancel`，后端通过按会话登记的取消令牌通知生成器；生成器把已收到的部分内容保存为助手消息 `status=stopped`（若正文为空则不保存），发出 `stopped` 事件后结束，取消接口等待保存完成后返回；前端随后中止 fetch（若中途断开，生成器仍有 `GeneratorExit` 兜底）。
8. 上游中途错误：若已有部分内容，保存为 `status=error` 后再发 `error`；否则只发 `error`。无论成功、中断还是出错，都要关闭上游 HTTP 流和数据库会话。
9. 空 `content` 的助手消息不保存；前端收到 `error` 后在当前临时消息位展示错误，刷新后仅保留已落库内容。

### 7.6 模型与搜索适配层

**LLM 接口（`app/services/llm/base.py`）**

```python
@dataclass(frozen=True)
class ChatMessage:
    role: Literal["system", "user", "assistant"]
    content: str

@dataclass(frozen=True)
class StreamChunk:
    kind: Literal["reasoning", "content"]
    text: str

class LLMError(Exception): ...

class LLMProvider(Protocol):
    def stream_chat(
        self,
        *,
        model_key: Literal["flash", "pro"],
        messages: list[ChatMessage],
        thinking: bool,
    ) -> Iterator[StreamChunk]: ...
```

- **DeepSeekProvider**：`httpx.Client(timeout=httpx.Timeout(connect=10, read=120, write=30, pool=10))` 向 `{DEEPSEEK_BASE_URL}/chat/completions` 发 POST，请求体包含 `model`（映射后的真实 ID）、`messages`、`stream: true`，`thinking=true` 时把 `DEEPSEEK_THINKING_BODY` 解析结果合并进请求体。逐行读取 SSE `data:`；忽略空行、注释行和 `[DONE]`；从 `choices[0].delta` 中读取 `reasoning_content`（兼容 `reasoning`）与 `content`，分别产出 `StreamChunk("reasoning", ...)` 与 `StreamChunk("content", ...)`；非 200 抛出带状态码和截断响应正文的 `LLMError`，但不包含 API Key。
- **MockLLMProvider**：不发网络请求。按顺序产出：
  - `thinking=true` 时先产出两段固定思考文本（包含“正在分析问题”与“组织回答结构”）；
  - 再分段产出 Markdown 正文，包含一段中文说明、用户输入回显、二级标题、列表、行内代码、一个 ```python 代码块和表格，用于验证 Markdown 流式渲染；
  - 正文中回显当前模型显示名（`deepseek-flash` 或 `deepseek-v4-pro`），用于 E2E 断言模型切换；
  - E2E/开发设置 `MOCK_STREAM_DELAY_MS=0` 默认不延迟；本地手动演示可用 `MOCK_STREAM_DELAY_MS=15` 观察流式效果。

**Search 接口（`app/services/search/base.py`）**

```python
@dataclass(frozen=True)
class SearchResult:
    title: str
    url: str
    snippet: str

class SearchError(Exception): ...

class SearchProvider(Protocol):
    def search(self, query: str, max_results: int) -> list[SearchResult]: ...
```

- **TavilySearchProvider**：POST `TAVILY_API_URL`，JSON body `{"api_key": ..., "query": query, "max_results": max_results, "search_depth": "basic"}`；从响应 `results[]` 读取 `title`、`url`、`content`，摘要截断到 300 字符；缺少 Key、超时、非 2xx、解析失败均抛出 `SearchError`（消息不含 Key）。
- **MockSearchProvider**：返回 2 条确定性结果，标题含“模拟搜索结果”，URL 使用 `https://example.com/mock-1`、`https://example.com/mock-2`，摘要与查询相关，便于 E2E 断言来源卡片。
- 提供方通过 FastAPI 依赖 `get_llm_provider()`、`get_search_provider()` 获取，测试可用 `app.dependency_overrides` 注入失败替身。

### 7.7 历史上下文与联网搜索细节

- 上下文消息顺序：历史消息（若有）→ 联网搜索系统消息（若有）→ 最新用户消息。最新用户消息先落库，再统一从数据库读取，保证顺序一致。
- 搜索查询词就是最新一条用户消息的纯文本（不做改写）。
- 系统消息模板：

```text
你已获得以下联网搜索结果。请结合结果回答用户问题，并在使用到某条结果时用 [编号] 标注引用（例如 [1]）。不要编造未出现在结果中的来源。
[1] 标题：...
URL：...
摘要：...
```

- 搜索成功但结果为空：发送 `sources` 事件（空数组）并追加一条“未检索到相关结果”的提示给模型，不视为失败。
- 搜索总是在调用模型之前完成，因此用户会先看到短暂“正在搜索…”状态或等待后直接收到 `sources`。

### 7.8 前端交互设计

**视觉方向**：参考 DeepSeek 网页版的克制风格。浅色背景（`#ffffff` / `#f7f8fa`），主色蓝 `#4d6bfe`，侧边栏浅灰蓝，圆角输入框，正文最大宽度约 768px 居中；使用 `lucide-react` 图标。深色模式非本期目标。

**路由**

- `/login`：登录页；已登录访问则跳转 `/chat`。
- `/register`：注册页；已登录访问则跳转 `/chat`。
- `/chat`：新对话空状态。
- `/chat/:conversationId`：已有对话。
- 未登录访问 `/chat*` 跳转 `/login`；登录后回到原目标路径（简单实现：回 `/chat`）。

**AuthContext**

- 启动时读取 `localStorage["deepseek_token"]`，有 token 就调用 `/api/auth/me` 校验；失败则清除并视为未登录。
- 提供 `login`、`register`、`logout`；API 层收到 401 时触发全局回调或跳转登录。

**ChatPage 状态**

- 登录后左侧固定 260px 侧边栏（小屏 `<768px` 折叠为抽屉，通过顶部按钮打开）：品牌区、`新建对话` 按钮、会话列表（当前项高亮、悬浮显示重命名/删除按钮）、底部当前用户名与退出按钮。
- 右侧聊天区：顶部移动端菜单按钮 + 当前会话标题；中间消息列表；底部输入区。
- 空状态：居中显示欢迎语“今天想聊点什么？”和简短说明；输入框位于下方居中。进入 `/chat` 时先显示“正在新建对话…”，草稿会话创建并加载完成后再显示空状态与输入区。
- 新建对话：进入 `/chat` 或点击“新建对话”时，前端立即 `POST /api/conversations` 创建“新对话”草稿会话并 `navigate('/chat/{id}', {replace:true})`；用户发送首条消息时 URL 不再变化，避免路由切换重挂载页面而中断流。若当前已经是空白的“新对话”，再次点击“新建对话”复用当前会话。已有会话发送消息时同样不改变 URL。
- 消息展示：
  - 用户消息靠右，浅蓝气泡；助手消息通栏左对齐，无重边框。
  - 助手消息顶部显示**思考面板**（有 reasoning 时）：流式期间自动展开并显示“深度思考中…”，完成后标题变为“已深度思考”，可折叠/展开；保存后的历史消息默认折叠。
  - 正文用 `MarkdownRenderer` 渲染；`CodeBlock` 带语言标签与“复制”按钮。
  - 来源：正文下方显示“参考来源”卡片列表，可点击 `target="_blank" rel="noreferrer"` 打开。
  - 助手消息底部灰色小字显示模型显示名与时间；停止生成的部分显示“已停止生成”。
  - 助手错误：若已有部分内容，保留内容并在下方显示红色错误提示；若尚无内容，在助手位置显示错误卡片。
- 输入区（Composer）：
  - 自适应高度 textarea（最多约 200px）；`Enter` 发送、`Shift+Enter` 换行；发送中按钮变为“停止”（方形图标），点击后先调用取消接口等待后端保存已生成部分，再 `AbortController.abort()` 并标记为已停止。
  - 底部工具行：模型下拉（显示 `deepseek-flash`、`deepseek-v4-pro`，选择持久化到 `localStorage["deepseek_model"]`，默认 `flash`）；“深度思考”开关；“联网搜索”开关（含地球图标）。生成中禁用模型切换和两个开关，但允许停止、切换其他会话或新建对话（切换前先中止当前流）。
  - 空输入或纯空白不可发送。
- 自动滚动：流式输出时若用户停留在底部附近则自动跟随；用户主动向上滚动后停止强制滚动。
- 删除/重命名：重命名使用弹窗内联输入并校验 1–100 字符；删除使用确认弹窗；失败展示 toast/内联错误，不破坏当前列表。

**Markdown 渲染**

- `react-markdown` + `remark-gfm`；代码块由自定义 `CodeBlock` 调用 `highlight.js` 高亮；不启用原始 HTML（不引入 `rehype-raw`），降低 XSS 风险。
- 代码块组件从 `className` 中识别语言；复制按钮调用 `navigator.clipboard.writeText`，成功后短暂显示“已复制”。
- 链接统一 `target="_blank" rel="noreferrer"`。
- 表格、引用、任务列表套用 Tailwind 样式；流式未闭合的代码围栏由 react-markdown 按其当前解析结果渲染，不额外做特殊补全。

**SSE 客户端（`lib/sse.ts`）**

- 纯函数/增量解析器：接收任意切分的 `Uint8Array` 块，使用 `TextDecoder(stream: true)` 解码，按 `\n\n` 切分事件，兼容 `\r\n`；每个事件取 `data:` 行拼接为 JSON 解析；忽略无法解析的未知事件类型；流结束时冲刷残留缓冲。
- `api/chat.ts` 的 `streamChat` 用 `fetch` + `AbortSignal`，检查 `response.ok`，非 2xx 读取 JSON `detail` 抛错；循环读取 body，把解析出的事件回调给 `useChat`。
- 对用户可见错误做中文归一化：网络失败 →“网络连接失败，请稍后重试”；401 →“登录已过期，请重新登录”；其他使用后端 `detail` 或兜底文案。

### 7.9 安全设计

- 密码使用 Argon2id（`argon2-cffi` 的 `PasswordHasher`），绝不存明文或可逆加密。
- JWT 使用 HS256，密钥来自环境变量 / `.env`（开发用默认占位值，必须在 `.env` 中替换）；payload 含 `sub`（用户 ID 字符串）、`iat`、`exp`；校验失败/过期统一 401。
- 所有会话查询强制拼接 `user_id = current_user.id`，避免越权（IDOR）。
- DeepSeek、Tavily Key 只在后端使用；`/api/config` 只暴露模式、模型显示名、搜索是否可用（有 Key 或 Mock），不返回任何密钥片段。
- CORS 仅允许配置中的前端源；只允许必要方法和请求头。
- 后端日志不记录请求体中的密码、token、API Key；上游错误信息截断，且不包含请求头。
- Markdown 不解析原始 HTML，链接加 `noreferrer`。
- 本期不实现登录限流、验证码、CSRF（JWT 放 Authorization 头而非 Cookie）。

## 8. 测试与验收策略

### 8.1 自动化测试

**后端（pytest）**：使用真实 MySQL 测试库 `deepseek_chat_test`（需预先创建），通过环境变量在导入应用前切换到测试库，并设置 `LLM_PROVIDER=mock`、`SEARCH_PROVIDER=mock`、`SEARCH_MAX_RESULTS=5`、`JWT_SECRET=test-secret`。测试夹具在会话开始时执行 `alembic upgrade head`，每个测试前清空 `messages`、`conversations`、`users` 并重置自增。

覆盖：

- 健康检查与公开配置不含敏感字段；
- 注册（成功、重名、非法用户名/密码）、登录（成功、错误密码、不存在用户）、`/me`（有效、缺失、篡改 token）；
- 会话 CRUD、排序、自动标题、重命名校验、越权访问返回 404、删除级联；
- SSE 流：事件顺序、内容拼接、`done`、落库字段、自动标题事件、空/超长输入、模型映射、上下文消息结构（不含 reasoning）、Mock 思考事件；
- 深度思考：开启时请求体合并配置的思考 JSON、`reasoning_content` 与 `reasoning` 字段解析、DB 保存 reasoning、非 200 错误、中途异常、提前关闭生成器保存 `stopped`；
- 联网搜索：成功后 `sources` 事件与系统消息注入、空结果、失败/无 Key 时 `notice` 并继续回答、Mock 搜索；
- DeepSeekProvider 与 TavilyProvider 使用 `httpx.MockTransport` 做协议级测试，不访问外网。

**前端（Vitest + Testing Library）**：

- SSE 增量解析：事件跨块切分、`\r\n`、多行 data、未知事件、结尾残留；
- `MarkdownRenderer` / `CodeBlock`：GFM 标题、列表、表格、代码高亮、复制按钮、不渲染 `<script>`；
- `ThinkingPanel`：流式中自动展开、完成后可折叠；
- `Composer`：Enter 发送、Shift+Enter 换行、空白禁用、生成中显示停止、开关与模型选择回调；
- 登录/注册页：提交调用 API、错误展示、成功跳转（mock fetch）。

**E2E（Playwright，Chromium）**：后端以 Mock 提供方启动、MySQL 使用测试库或开发库（每个 E2E 生成唯一用户名），Vite 开发服务器代理 `/api`。覆盖：

1. 注册 → 自动进入聊天 → 退出 → 错误密码提示 → 正确登录；
2. 新建对话 → 发送消息 → 流式 Markdown 渲染 → 代码块复制 → 刷新后消息仍在；
3. 切换 `deepseek-v4-pro` → 回复中回显模型名；再次发送使用 Pro；
4. 开启深度思考 → 思考面板出现且可折叠，面板内文字可见；
5. 开启联网搜索 → 来源卡片出现且链接正确；
6. 停止生成 / 或慢速 Mock 下中止（可选，通过 `MOCK_STREAM_DELAY_MS` 配置）；
7. 自动标题、重命名、删除会话、新建第二个会话并切换。

### 8.2 真实服务冒烟（需用户提供）

- 用户启动 MySQL 并提供账号密码后，执行迁移并启动服务。
- 用户在 `backend/.env` 填入 DeepSeek API Key、Base URL（若不同）、Tavily Key 后，手工验证一次 `flash`、`pro`、深度思考、联网搜索的真实调用；如果真实接口的模型名或思考参数与默认不同，只调整 `.env`。
- 真实服务未验证前，交付说明中必须明确标注“Mock 已验证、真实接口待 Key 冒烟”，不得声称真实接口已跑通。

### 8.3 需求验收对照

| 需求 | 验收方式 |
|---|---|
| 登录、注册 | 后端接口测试 + 前端组件测试 + E2E 流程 |
| Markdown 流式渲染 | SSE 解析测试 + Markdown 组件测试 + E2E 渲染断言 |
| 深度思考 | 提供方协议测试 + SSE 事件测试 + 前后端联调 E2E |
| 联网搜索 | 提供方协议测试 + 搜索注入/降级测试 + 来源卡片 E2E |
| 会话管理 | CRUD/越权/级联测试 + 侧边栏 E2E（新建、自动标题、重命名、删除、刷新恢复） |
| 模型切换 | 模型映射后端测试 + 请求体测试 + E2E 回显 |

## 9. 分支与交付流程

```text
main（仅一次空初始提交，之后只读）
└── dev（集成分支）
    ├── feature/docs-vibe-coding   设计文档、计划文档
    ├── feature/project-foundation 前后端脚手架、配置、数据库迁移、健康检查
    ├── feature/auth               注册登录（后端 + 前端）
    ├── feature/conversations      会话管理（后端 + 前端）
    ├── feature/chat-stream        模型适配、SSE 流式对话、Markdown 渲染、模型切换
    ├── feature/deep-thinking      深度思考（后端 + 前端）
    ├── feature/web-search         联网搜索（后端 + 前端）
    └── feature/verification       自动化测试补齐、Playwright E2E、README、修复
```

- 每个任务开始前：`git switch dev && git switch -c feature/<name>`；完成并自测通过后：`git switch dev && git merge --no-ff feature/<name>`。本期不删除 feature 分支，便于回溯；不配置远程，不执行任何 push。
- 提交信息使用 Conventional Commits 前缀（`feat:`、`test:`、`docs:`、`chore:`、`fix:`）。
- 任务顺序存在依赖：foundation → auth → conversations → chat-stream → deep-thinking → web-search → verification。每个任务都必须保证 `dev` 上测试可通过。

## 10. 决策归属

### 用户已确认

- React 19 + TypeScript + Vite + Tailwind CSS 自建界面。
- FastAPI + MySQL，使用本机 MySQL 5.7，由用户启动并提供连接信息。
- 用户名 + 密码 + JWT；服务端统一 Key。
- Tavily 联网搜索；可配置的 OpenAI 兼容模型适配层。
- 仅核心会话管理；`main` 允许一次空初始提交。
- 所有任务走 `feature/*` → `dev` 流程。

### 本设计为建造者做的决定（可在评审时推翻）

- 同步 SQLAlchemy/httpx + 同步 SSE 生成器；不使用异步数据库驱动。
- 自动标题取首条用户消息首行前 30 个字符，不额外调用模型生成标题。
- 联网搜索采用“前置检索”，不采用工具调用；失败时降级继续回答并提示。
- 深度思考独立开关对两个模型都可用；默认请求体字段为 `{"thinking":{"type":"enabled"}}`，可配置。
- 会话排序按最近更新时间倒序，不支持置顶；上下文窗口默认最近 20 条。
- 密码规则 6–72 位，用户名 3–24 位；JWT 有效期 7 天；无刷新令牌。
- 采用 `argon2-cffi`、`PyJWT`、`pydantic-settings`、`httpx`、`react-markdown`、`remark-gfm`、`highlight.js`、`lucide-react`、`react-router-dom`。
- 仅浅色主题；小屏侧边栏做基础抽屉适配。
- 文档放在 `docs/design.md`、`docs/plan.md`，不采用 `docs/superpowers/specs` 默认路径。

## 11. 遗留假设与风险

1. **真实模型接口**：已用实际 Key 核实 DeepSeek `/models` 返回 `deepseek-flash`、`deepseek-v4-pro`，流式 `/chat/completions` 与 `{"thinking":{"type":"enabled"}}` 均可用；早期需求中的 `deepseek-v4.1-flash` / `deepseek-v-Pro` 不是有效 API 模型名，已更正为真实模型 ID。Tavily 真实搜索仍待 Key 冒烟验证。
2. **MySQL 5.7 环境**：用户需启动 phpStudy MySQL 并创建 `deepseek_chat`、`deepseek_chat_test` 两个 `utf8mb4` 数据库；未启动时后端与后端测试无法运行。
3. **“无 bug”表述**：通过自动化测试和真实浏览器 E2E 覆盖需求场景，但不能保证不存在未覆盖的缺陷；真实上游接口质量也受外部服务影响。
4. **本地浏览器测试依赖**：Playwright E2E 使用系统 Microsoft Edge（`channel: "msedge"`），需本机安装 Edge；如需 Chromium 可修改配置并执行 `npx playwright install chromium`。
5. **安全边界**：JWT 存于 `localStorage`、无速率限制，属于本地演示级安全设计，不适用于公网生产部署。
