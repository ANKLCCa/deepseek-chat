from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.db.base import utcnow_naive
from app.models.conversation import Conversation

DEFAULT_TITLE = "新对话"


def list_conversations(db: Session, user_id: int) -> list[Conversation]:
    stmt = (
        select(Conversation)
        .where(Conversation.user_id == user_id)
        .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
    )
    return list(db.scalars(stmt).all())


def create_conversation(db: Session, user_id: int) -> Conversation:
    conversation = Conversation(user_id=user_id, title=DEFAULT_TITLE)
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation


def get_conversation_or_raise(db: Session, user_id: int, conversation_id: int) -> Conversation:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="会话不存在")
    return conversation


def get_conversation_detail(db: Session, user_id: int, conversation_id: int) -> Conversation:
    conversation = db.scalar(
        select(Conversation)
        .options(selectinload(Conversation.messages))
        .where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="会话不存在")
    return conversation


def update_conversation_title(
    db: Session, user_id: int, conversation_id: int, title: str
) -> Conversation:
    conversation = get_conversation_or_raise(db, user_id, conversation_id)
    conversation.title = title
    conversation.updated_at = utcnow_naive()
    db.commit()
    db.refresh(conversation)
    return conversation


def delete_conversation(db: Session, user_id: int, conversation_id: int) -> None:
    conversation = get_conversation_or_raise(db, user_id, conversation_id)
    db.delete(conversation)
    db.commit()


def build_auto_title(content: str) -> str:
    first_line = content.strip().splitlines()[0].strip() if content.strip() else ""
    if len(first_line) > 30:
        return first_line[:30] + "…"
    return first_line or DEFAULT_TITLE
