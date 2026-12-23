from datetime import datetime

from pydantic import BaseModel, field_serializer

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
