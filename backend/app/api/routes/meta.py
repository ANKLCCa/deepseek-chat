from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.meta import ModelOption, PublicConfig

router = APIRouter(tags=["meta"])


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/config", response_model=PublicConfig)
def public_config() -> PublicConfig:
    settings = get_settings()
    return PublicConfig(
        models=[ModelOption(**item) for item in settings.model_options],
        llm_mode=settings.llm_provider,
        search_mode=settings.search_provider,
        search_available=settings.search_available,
    )
