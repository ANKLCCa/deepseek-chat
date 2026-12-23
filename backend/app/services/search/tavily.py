from typing import Any

import httpx

from app.core.config import Settings
from app.services.search.base import SearchError, SearchResult


class TavilySearchProvider:
    def __init__(self, settings: Settings, client: httpx.Client | None = None) -> None:
        self._settings = settings
        self._client = client

    def search(self, query: str, max_results: int) -> list[SearchResult]:
        settings = self._settings
        if not settings.tavily_api_key:
            raise SearchError("未配置 Tavily API Key，请在后端 .env 中配置")

        body = {
            "api_key": settings.tavily_api_key,
            "query": query,
            "max_results": max_results,
            "search_depth": "basic",
        }
        client = self._client
        owns_client = client is None
        if client is None:
            client = httpx.Client(timeout=httpx.Timeout(connect=10, read=30, write=15, pool=10))
        try:
            try:
                response = client.post(
                    settings.tavily_api_url,
                    json=body,
                    headers={"Content-Type": "application/json"},
                )
            except httpx.HTTPError as exc:
                raise SearchError("联网搜索服务请求失败，请稍后重试") from exc
        finally:
            if owns_client:
                client.close()

        if response.status_code >= 400:
            raise SearchError(f"联网搜索服务返回错误（{response.status_code}）")
        try:
            data: Any = response.json()
        except ValueError as exc:
            raise SearchError("联网搜索服务返回了无法解析的数据") from exc
        if not isinstance(data, dict) or not isinstance(data.get("results"), list):
            raise SearchError("联网搜索服务返回了无法解析的数据")

        mapped: list[SearchResult] = []
        for item in data["results"]:
            if not isinstance(item, dict):
                continue
            url = item.get("url")
            if not isinstance(url, str) or not url.strip():
                continue
            title = str(item.get("title") or "")[:200]
            snippet = str(item.get("content") or "")[:300]
            mapped.append(SearchResult(title=title, url=url.strip(), snippet=snippet))
            if len(mapped) >= max_results:
                break
        return mapped
