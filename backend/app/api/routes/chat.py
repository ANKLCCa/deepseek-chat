from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db, get_llm_provider
from app.models.user import User
from app.schemas.chat import ChatStreamIn
from app.services.chat_service import prepare_chat, stream_chat_events
from app.services.llm.base import LLMProvider

router = APIRouter(prefix="/conversations", tags=["chat"])


@router.post("/{conversation_id}/messages/stream")
def stream_chat(
    conversation_id: int,
    payload: ChatStreamIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    llm: LLMProvider = Depends(get_llm_provider),
) -> StreamingResponse:
    prepared = prepare_chat(
        db, current_user.id, conversation_id, payload.content, payload.model, payload.thinking
    )
    return StreamingResponse(
        stream_chat_events(prepared, llm),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
