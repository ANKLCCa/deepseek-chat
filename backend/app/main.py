from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.router import api_router
from app.core.config import get_settings

_FIELD_MESSAGES = {
    "username": "用户名需为 3-24 位中文、字母、数字或下划线",
    "password": "密码长度需为 6-72 个字符",
    "title": "标题长度需为 1-100 个字符",
    "content": "消息内容长度需为 1-8000 个字符",
    "model": "模型参数不合法",
    "thinking": "开关参数必须为布尔值",
    "web_search": "开关参数必须为布尔值",
    "stream_id": "流标识不合法",
}


def _validation_detail(exc: RequestValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "请求参数不合法"
    first = errors[0]
    ctx = first.get("ctx") or {}
    ctx_error = ctx.get("error")
    if ctx_error is not None:
        text = str(ctx_error)
        prefix = "Value error, "
        if text.startswith(prefix):
            text = text[len(prefix) :]
        if text:
            return text
    err_type = first.get("type", "")
    loc = [str(item) for item in first.get("loc", []) if item not in ("body", "query", "path")]
    field_name = loc[-1] if loc else ""
    if err_type == "missing":
        return f"缺少必填字段：{field_name}" if field_name else "缺少必填请求参数"
    if field_name in _FIELD_MESSAGES:
        return _FIELD_MESSAGES[field_name]
    return "请求参数不合法"


async def _handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": _validation_detail(exc)})


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(title="DeepChat API")
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.add_exception_handler(RequestValidationError, _handle_validation_error)
    application.include_router(api_router, prefix="/api")
    return application


app = create_app()
