from datetime import datetime

from pydantic import BaseModel, Field, field_serializer

from app.schemas.common import ORMModel, to_utc_iso


class RegisterIn(BaseModel):
    username: str = Field(pattern="^[\\w\u4e00-\u9fff]{3,24}$")
    password: str = Field(min_length=6, max_length=72)


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class UserOut(ORMModel):
    id: int
    username: str
    created_at: datetime

    @field_serializer("created_at")
    def _serialize_created_at(self, value: datetime) -> str:
        return to_utc_iso(value)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
