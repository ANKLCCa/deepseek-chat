from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict


def to_utc_iso(dt: datetime) -> str:
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)
