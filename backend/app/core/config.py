from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    db_host: str = "127.0.0.1"
    db_port: int = 3306
    db_user: str = "root"
    db_password: str = ""
    db_name: str = "deepseek_chat"

    jwt_secret: str = "dev-only-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 10080

    llm_provider: Literal["deepseek", "mock"] = "deepseek"
    deepseek_base_url: str = "https://api.deepseek.com"
    deepseek_api_key: str = ""
    deepseek_model_flash: str = "deepseek-v4.1-flash"
    deepseek_model_pro: str = "deepseek-v-Pro"
    deepseek_thinking_body: str = '{"thinking":{"type":"enabled"}}'
    chat_context_messages: int = 20
    mock_stream_delay_ms: int = 0

    search_provider: Literal["tavily", "mock"] = "tavily"
    tavily_api_url: str = "https://api.tavily.com/search"
    tavily_api_key: str = ""
    search_max_results: int = 5

    @property
    def database_url(self) -> str:
        return URL.create(
            "mysql+pymysql",
            username=self.db_user,
            password=self.db_password,
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
            query={"charset": "utf8mb4"},
        ).render_as_string(hide_password=False)

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]

    @property
    def model_options(self) -> list[dict[str, str]]:
        return [
            {"key": "flash", "name": self.deepseek_model_flash},
            {"key": "pro", "name": self.deepseek_model_pro},
        ]

    @property
    def search_available(self) -> bool:
        return self.search_provider == "mock" or bool(self.tavily_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
