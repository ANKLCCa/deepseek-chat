from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class SearchResult:
    title: str
    url: str
    snippet: str


class SearchError(Exception):
    pass


class SearchProvider(Protocol):
    def search(self, query: str, max_results: int) -> list[SearchResult]: ...
