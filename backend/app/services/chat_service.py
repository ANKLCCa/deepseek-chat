import json
import logging
from dataclasses import dataclass
from typing import Iterator, Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.base import utcnow_naive
from app.db.session import SessionLocal
from app.models.conversation import Conversation
from app.models.message import Message
from app.schemas.chat import SourceItem
from app.services.conversation_service import (
    DEFAULT_TITLE,
    build_auto_title,
    get_conversation_or_raise,
)
from app.services.llm.base import ChatMessage, LLMError, LLMProvider
from app.services.search.base import SearchProvider
from app.services.stream_cancel import CancelToken, release_cancel_token

logger = logging.getLogger(__name__)


@dataclass
class PreparedChat:
    conversation_id: int
    content: str
    model_key: Literal["flash", "pro"]
    auto_title: str | None
    messages: list[ChatMessage]
    thinking: bool = False
    web_search: bool = False


def sse_event(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def prepare_chat(
    db: Session,
    user_id: int,
    conversation_id: int,
    content: str,
    model_key: Literal["flash", "pro"],
    thinking: bool = False,
    web_search: bool = False,
) -> PreparedChat:
    settings = get_settings()
    conversation = get_conversation_or_raise(db, user_id, conversation_id)
    existing_count = db.scalar(
        select(func.count()).select_from(Message).where(Message.conversation_id == conversation_id)
    )
    auto_title = (
        build_auto_title(content)
        if existing_count == 0 and conversation.title == DEFAULT_TITLE
        else None
    )

    db.add(
        Message(
            conversation_id=conversation_id,
            role="user",
            content=content,
            status="completed",
        )
    )
    if auto_title:
        conversation.title = auto_title
    conversation.updated_at = utcnow_naive()
    db.commit()

    rows = list(
        db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.id.desc())
            .limit(settings.chat_context_messages)
        ).all()
    )
    rows.reverse()

    messages: list[ChatMessage] = []
    for row in rows:
        if row.role == "user":
            messages.append(ChatMessage(role="user", content=row.content))
        elif row.role == "assistant" and row.content.strip():
            messages.append(ChatMessage(role="assistant", content=row.content))

    return PreparedChat(
        conversation_id=conversation_id,
        content=content,
        model_key=model_key,
        auto_title=auto_title,
        messages=messages,
        thinking=thinking,
        web_search=web_search,
    )


def inject_search_context(messages: list[ChatMessage], items: list[SourceItem]) -> list[ChatMessage]:
    if not messages or messages[-1].role != "user":
        return list(messages)
    if items:
        lines = [
            "你已获得以下联网搜索结果。请结合结果回答用户问题，并在使用到某条结果时用 [编号] 标注引用（例如 [1]）。不要编造未出现在结果中的来源。"
        ]
        for item in items:
            lines.append(f"[{item.index}] 标题：{item.title}\nURL：{item.url}\n摘要：{item.snippet}")
        content = "\n".join(lines)
    else:
        content = "未检索到相关网络结果。请根据已有知识回答，并说明未检索到相关来源。"
    return [*messages[:-1], ChatMessage("system", content), messages[-1]]


def _persist_assistant(
    db: Session,
    prepared: PreparedChat,
    *,
    content: str,
    status: str,
    reasoning: str | None = None,
    sources: list[dict] | None = None,
) -> int:
    message = Message(
        conversation_id=prepared.conversation_id,
        role="assistant",
        content=content,
        reasoning=reasoning or None,
        sources=sources,
        model_key=prepared.model_key,
        thinking_enabled=prepared.thinking,
        web_search_enabled=prepared.web_search,
        status=status,
    )
    db.add(message)
    conversation = db.get(Conversation, prepared.conversation_id)
    if conversation is not None:
        conversation.updated_at = utcnow_naive()
    db.commit()
    db.refresh(message)
    return message.id


def stream_chat_events(
    prepared: PreparedChat,
    llm: LLMProvider,
    search: SearchProvider | None = None,
    cancel_token: CancelToken | None = None,
) -> Iterator[str]:
    settings = get_settings()
    db = SessionLocal()
    content_parts: list[str] = []
    reasoning_parts: list[str] = []

    def is_cancelled() -> bool:
        return cancel_token is not None and cancel_token.event.is_set()

    try:
        if prepared.auto_title:
            yield sse_event({"type": "title", "title": prepared.auto_title})

        if is_cancelled():
            return

        messages = prepared.messages
        sources_payload: list[dict] | None = None
        if prepared.web_search:
            search_ok = False
            results = []
            if search is not None:
                try:
                    results = search.search(prepared.content, settings.search_max_results)
                    search_ok = True
                except Exception:
                    logger.warning("web search failed; continuing without search context", exc_info=True)
            if is_cancelled():
                return
            if search_ok:
                items = [
                    SourceItem(index=i + 1, title=result.title, url=result.url, snippet=result.snippet)
                    for i, result in enumerate(results)
                ]
                sources_payload = [item.model_dump() for item in items]
                yield sse_event({"type": "sources", "items": sources_payload})
                messages = inject_search_context(prepared.messages, items)
            else:
                yield sse_event({"type": "notice", "message": "联网搜索暂不可用，已跳过搜索继续回答"})

        if is_cancelled():
            return

        try:
            cancelled = False
            for chunk in llm.stream_chat(
                model_key=prepared.model_key,
                messages=messages,
                thinking=prepared.thinking,
            ):
                if is_cancelled():
                    cancelled = True
                    break
                if chunk.kind == "reasoning":
                    reasoning_parts.append(chunk.text)
                    yield sse_event({"type": "reasoning", "text": chunk.text})
                else:
                    content_parts.append(chunk.text)
                    yield sse_event({"type": "content", "text": chunk.text})
                if is_cancelled():
                    cancelled = True
                    break
            if cancelled:
                message_id = None
                if content_parts:
                    message_id = _persist_assistant(
                        db,
                        prepared,
                        content="".join(content_parts),
                        reasoning="".join(reasoning_parts) or None,
                        sources=sources_payload,
                        status="stopped",
                    )
                yield sse_event({"type": "stopped", "message_id": message_id})
                return
        except GeneratorExit:
            if content_parts:
                _persist_assistant(
                    db,
                    prepared,
                    content="".join(content_parts),
                    reasoning="".join(reasoning_parts) or None,
                    sources=sources_payload,
                    status="stopped",
                )
            raise
        except LLMError as exc:
            if content_parts:
                _persist_assistant(
                    db,
                    prepared,
                    content="".join(content_parts),
                    reasoning="".join(reasoning_parts) or None,
                    sources=sources_payload,
                    status="error",
                )
            yield sse_event({"type": "error", "message": str(exc) or "模型服务暂时不可用，请稍后重试"})
            return
        except Exception:
            logger.exception("chat stream failed")
            if content_parts:
                _persist_assistant(
                    db,
                    prepared,
                    content="".join(content_parts),
                    reasoning="".join(reasoning_parts) or None,
                    sources=sources_payload,
                    status="error",
                )
            yield sse_event({"type": "error", "message": "服务暂时不可用，请稍后重试"})
            return

        text = "".join(content_parts)
        if not text:
            yield sse_event({"type": "error", "message": "模型未返回内容，请稍后重试"})
            return

        message_id = _persist_assistant(
            db,
            prepared,
            content=text,
            reasoning="".join(reasoning_parts) or None,
            sources=sources_payload,
            status="completed",
        )
        yield sse_event({"type": "done", "message_id": message_id})
    finally:
        db.close()
        if cancel_token is not None:
            release_cancel_token(prepared.conversation_id, cancel_token)
