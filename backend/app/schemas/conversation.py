from datetime import datetime

from pydantic import BaseModel, field_serializer, field_validator

from app.schemas.chat import MessageOut
from app.schemas.common import ORMModel, to_utc_iso


class ConversationOut(ORMModel):
    id: int
    title: str
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def _serialize_times(self, value: datetime) -> str:
        return to_utc_iso(value)


class ConversationDetailOut(ConversationOut):
    messages: list[MessageOut] = []


class ConversationUpdateIn(BaseModel):
    title: str

    @field_validator("title")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        title = value.strip()
        if not title or len(title) > 100:
            raise ValueError("标题长度需为 1-100 个字符")
        return title
