from pydantic import BaseModel


class ModelOption(BaseModel):
    key: str
    name: str


class PublicConfig(BaseModel):
    models: list[ModelOption]
    llm_mode: str
    search_mode: str
    search_available: bool
