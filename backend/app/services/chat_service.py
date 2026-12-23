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
from app.services.conversation_service import (
    DEFAULT_TITLE,
    build_auto_title,
    get_conversation_or_raise,
)
from app.services.llm.base import ChatMessage, LLMError, LLMProvider

logger = logging.getLogger(__name__)


@dataclass
class PreparedChat:
    conversation_id: int
    content: str
    model_key: Literal["flash", "pro"]
    auto_title: str | None
    messages: list[ChatMessage]
    thinking: bool = False


def sse_event(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def prepare_chat(
    db: Session,
    user_id: int,
    conversation_id: int,
    content: str,
    model_key: Literal["flash", "pro"],
    thinking: bool = False,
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
    )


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
        web_search_enabled=False,
        status=status,
    )
    db.add(message)
    conversation = db.get(Conversation, prepared.conversation_id)
    if conversation is not None:
        conversation.updated_at = utcnow_naive()
    db.commit()
    db.refresh(message)
    return message.id


def stream_chat_events(prepared: PreparedChat, llm: LLMProvider) -> Iterator[str]:
    db = SessionLocal()
    content_parts: list[str] = []
    reasoning_parts: list[str] = []
    try:
        if prepared.auto_title:
            yield sse_event({"type": "title", "title": prepared.auto_title})

        try:
            for chunk in llm.stream_chat(
                model_key=prepared.model_key,
                messages=prepared.messages,
                thinking=prepared.thinking,
            ):
                if chunk.kind == "reasoning":
                    reasoning_parts.append(chunk.text)
                    yield sse_event({"type": "reasoning", "text": chunk.text})
                else:
                    content_parts.append(chunk.text)
                    yield sse_event({"type": "content", "text": chunk.text})
        except GeneratorExit:
            if content_parts:
                _persist_assistant(
                    db,
                    prepared,
                    content="".join(content_parts),
                    reasoning="".join(reasoning_parts) or None,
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
            status="completed",
        )
        yield sse_event({"type": "done", "message_id": message_id})
    finally:
        db.close()
