from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, StrictBool, field_serializer, field_validator

from app.schemas.common import ORMModel, to_utc_iso


class SourceItem(BaseModel):
    index: int
    title: str
    url: str
    snippet: str


class MessageOut(ORMModel):
    id: int
    role: str
    content: str
    reasoning: str | None = None
    sources: list[SourceItem] | None = None
    model_key: str | None = None
    thinking_enabled: bool
    web_search_enabled: bool
    status: str
    created_at: datetime

    @field_serializer("created_at")
    def _serialize_created_at(self, value: datetime) -> str:
        return to_utc_iso(value)


class ChatStreamIn(BaseModel):
    content: str
    model: Literal["flash", "pro"] = "flash"
    thinking: StrictBool = False
    web_search: StrictBool = False
    stream_id: str | None = Field(default=None, max_length=64)

    @field_validator("content")
    @classmethod
    def _validate_content(cls, value: str) -> str:
        text = value.strip()
        if not text or len(text) > 8000:
            raise ValueError("消息内容长度需为 1-8000 个字符")
        return text


class ChatCancelIn(BaseModel):
    stream_id: str | None = Field(default=None, max_length=64)
