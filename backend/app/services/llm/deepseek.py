import json
from typing import Iterator, Literal

import httpx

from app.core.config import Settings
from app.services.llm.base import ChatMessage, LLMError, StreamChunk


class DeepSeekProvider:
    def __init__(self, settings: Settings, client: httpx.Client | None = None) -> None:
        self._settings = settings
        self._client = client

    def _model_id(self, model_key: str) -> str:
        if model_key == "pro":
            return self._settings.deepseek_model_pro
        return self._settings.deepseek_model_flash

    def _build_body(
        self, model_key: Literal["flash", "pro"], messages: list[ChatMessage], thinking: bool
    ) -> dict:
        settings = self._settings
        body: dict = {
            "model": self._model_id(model_key),
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "stream": True,
        }
        if thinking:
            try:
                parsed = json.loads(settings.deepseek_thinking_body)
            except json.JSONDecodeError as exc:
                raise LLMError("深度思考请求参数配置无效") from exc
            if not isinstance(parsed, dict):
                raise LLMError("深度思考请求参数配置无效")
            body.update(parsed)
            body["model"] = self._model_id(model_key)
            body["messages"] = [{"role": m.role, "content": m.content} for m in messages]
            body["stream"] = True
        return body

    def stream_chat(
        self,
        *,
        model_key: Literal["flash", "pro"],
        messages: list[ChatMessage],
        thinking: bool,
    ) -> Iterator[StreamChunk]:
        settings = self._settings
        if not settings.deepseek_api_key:
            raise LLMError("未配置 DeepSeek API Key，请在后端 .env 中配置")

        body = self._build_body(model_key, messages, thinking)
        url = settings.deepseek_base_url.rstrip("/") + "/chat/completions"
        headers = {
            "Authorization": f"Bearer {settings.deepseek_api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        }

        client = self._client
        owns_client = client is None
        if client is None:
            client = httpx.Client(timeout=httpx.Timeout(connect=10, read=120, write=30, pool=10))
        try:
            with client.stream("POST", url, json=body, headers=headers) as response:
                if response.status_code >= 400:
                    response.read()
                    raise LLMError(f"模型服务返回错误（{response.status_code}）")
                for line in response.iter_lines():
                    text = line.strip()
                    if not text or text.startswith(":"):
                        continue
                    if not text.startswith("data:"):
                        continue
                    data = text[5:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        payload = json.loads(data)
                    except json.JSONDecodeError as exc:
                        raise LLMError("模型服务返回了无法解析的数据") from exc
                    if not isinstance(payload, dict):
                        continue
                    if payload.get("error"):
                        raise LLMError(str(payload["error"])[:200])
                    choices = payload.get("choices") or []
                    if not choices:
                        continue
                    delta = choices[0].get("delta") or {}
                    reasoning = delta.get("reasoning_content") or delta.get("reasoning")
                    if isinstance(reasoning, str) and reasoning:
                        yield StreamChunk("reasoning", reasoning)
                    content = delta.get("content")
                    if isinstance(content, str) and content:
                        yield StreamChunk("content", content)
        except httpx.HTTPError as exc:
            raise LLMError("模型服务请求失败，请稍后重试") from exc
        finally:
            if owns_client:
                client.close()
