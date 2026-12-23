from app.core.config import Settings
from app.services.search.base import SearchResult


class MockSearchProvider:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def search(self, query: str, max_results: int) -> list[SearchResult]:
        if max_results <= 0:
            return []
        preview = query[:20]
        results = [
            SearchResult(
                title=f"模拟搜索结果 1：{preview}",
                url="https://example.com/mock-1",
                snippet="这是第一条模拟搜索摘要，用于验证联网搜索结果注入与引用展示。",
            ),
            SearchResult(
                title=f"模拟搜索结果 2：{preview}",
                url="https://example.com/mock-2",
                snippet="这是第二条模拟搜索摘要。",
            ),
        ]
        return results[:max_results]
