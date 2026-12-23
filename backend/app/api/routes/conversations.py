from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.conversation import (
    ConversationDetailOut,
    ConversationOut,
    ConversationUpdateIn,
)
from app.services import conversation_service

router = APIRouter(prefix="/conversations", tags=["conversations"])


@router.get("", response_model=list[ConversationOut])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ConversationOut]:
    items = conversation_service.list_conversations(db, current_user.id)
    return [ConversationOut.model_validate(item) for item in items]


@router.post("", response_model=ConversationOut, status_code=201)
def create_conversation(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationOut:
    conversation = conversation_service.create_conversation(db, current_user.id)
    return ConversationOut.model_validate(conversation)


@router.get("/{conversation_id}", response_model=ConversationDetailOut)
def get_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetailOut:
    conversation = conversation_service.get_conversation_detail(db, current_user.id, conversation_id)
    return ConversationDetailOut.model_validate(conversation)


@router.patch("/{conversation_id}", response_model=ConversationOut)
def rename_conversation(
    conversation_id: int,
    payload: ConversationUpdateIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationOut:
    conversation = conversation_service.update_conversation_title(
        db, current_user.id, conversation_id, payload.title
    )
    return ConversationOut.model_validate(conversation)


@router.delete("/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    conversation_service.delete_conversation(db, current_user.id, conversation_id)
    return Response(status_code=204)
