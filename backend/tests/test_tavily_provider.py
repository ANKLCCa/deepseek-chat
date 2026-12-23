import json

import httpx
import pytest

from app.core.config import Settings
from app.services.search.base import SearchError, SearchResult
from app.services.search.tavily import TavilySearchProvider


def make_settings(**overrides):
    values = {
        "_env_file": None,
        "tavily_api_key": "tvly-test",
        "tavily_api_url": "https://api.tavily.com/search",
    }
    values.update(overrides)
    return Settings(**values)


def make_provider(handler, **overrides):
    captured = {}

    def wrapped(request: httpx.Request) -> httpx.Response:
        captured["request"] = request
        return handler(request)

    client = httpx.Client(transport=httpx.MockTransport(wrapped))
    provider = TavilySearchProvider(make_settings(**overrides), client=client)
    return provider, captured


def test_search_sends_expected_request_and_maps_results():
    def handler(request):
        return httpx.Response(
            200,
            json={
                "results": [
                    {"title": "天气", "url": "https://example.com/a", "content": "晴"},
                    {"title": "预报", "url": "https://example.com/b", "content": "多云"},
                ]
            },
        )

    provider, captured = make_provider(handler)
    results = provider.search("今天天气", 5)
    request = captured["request"]
    assert str(request.url) == "https://api.tavily.com/search"
    assert request.method == "POST"
    body = json.loads(request.content)
    assert body["api_key"] == "tvly-test"
    assert body["query"] == "今天天气"
    assert body["max_results"] == 5
    assert body["search_depth"] == "basic"
    assert results == [
        SearchResult("天气", "https://example.com/a", "晴"),
        SearchResult("预报", "https://example.com/b", "多云"),
    ]


def test_snippet_truncated_to_300_chars_and_missing_url_skipped():
    long_content = "字" * 400

    def handler(request):
        return httpx.Response(
            200,
            json={
                "results": [
                    {"title": "长摘要", "url": "https://example.com/long", "content": long_content},
                    {"title": "无链接", "content": "忽略我"},
                    {"title": "第三条", "url": "https://example.com/c", "content": "短"},
                    {"title": "第四条", "url": "https://example.com/d", "content": "超出数量"},
                ]
            },
        )

    provider, _ = make_provider(handler)
    results = provider.search("查询", 2)
    assert len(results) == 2
    assert results[0].snippet == "字" * 300
    assert results[1] == SearchResult("第三条", "https://example.com/c", "短")


def test_missing_key_raises_search_error():
    def fail_handler(request):
        raise AssertionError("request should not be sent without api key")

    provider, _ = make_provider(fail_handler, tavily_api_key="")
    with pytest.raises(SearchError) as exc_info:
        provider.search("查询", 5)
    assert "未配置 Tavily API Key" in str(exc_info.value)


def test_non_200_and_bad_json_raise_search_error_without_key():
    provider, _ = make_provider(lambda request: httpx.Response(500, text="server error tvly-test"))
    with pytest.raises(SearchError) as exc_info:
        provider.search("查询", 5)
    message = str(exc_info.value)
    assert "500" in message
    assert "tvly-test" not in message

    provider2, _ = make_provider(lambda request: httpx.Response(200, text="not json"))
    with pytest.raises(SearchError) as exc_info2:
        provider2.search("查询", 5)
    assert "无法解析" in str(exc_info2.value)


def test_network_error_raises_search_error():
    def handler(request):
        raise httpx.ConnectError("boom", request=request)

    provider, _ = make_provider(handler)
    with pytest.raises(SearchError) as exc_info:
        provider.search("查询", 5)
    assert "请求失败" in str(exc_info.value)
