import time
from typing import Iterator, Literal

from app.core.config import Settings
from app.services.llm.base import ChatMessage, StreamChunk


class MockLLMProvider:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _display_name(self, model_key: str) -> str:
        if model_key == "pro":
            return self._settings.deepseek_model_pro
        return self._settings.deepseek_model_flash

    def _build_content(self, preview: str, display: str) -> str:
        return (
            f"### 关于「{preview}」的回答\n\n"
            f"当前使用模型：**{display}**。\n\n"
            "- 支持流式 Markdown 渲染\n"
            "- 支持标题、列表与行内代码 `example`\n"
            "- 支持代码块与表格\n\n"
            "```python\n"
            "def hello(name: str) -> str:\n"
            '    return f"Hello, {name}!"\n'
            "```\n\n"
            "| 功能 | 状态 |\n"
            "| --- | --- |\n"
            "| 流式输出 | 正常 |\n"
            "| 模型切换 | 正常 |\n"
        )

    def stream_chat(
        self,
        *,
        model_key: Literal["flash", "pro"],
        messages: list[ChatMessage],
        thinking: bool = False,
    ) -> Iterator[StreamChunk]:
        delay = self._settings.mock_stream_delay_ms / 1000

        if thinking:
            reasoning_chunks = [
                "正在分析问题：先理解用户意图，",
                "再组织回答结构。\n",
                "检查 Markdown 输出格式。",
            ]
            for piece in reasoning_chunks:
                if delay > 0:
                    time.sleep(delay)
                yield StreamChunk("reasoning", piece)

        last_user = next((m.content for m in reversed(messages) if m.role == "user"), "")
        preview = last_user.replace("\n", " ")[:30]
        content = self._build_content(preview, self._display_name(model_key))
        for index in range(0, len(content), 8):
            if delay > 0:
                time.sleep(delay)
            yield StreamChunk("content", content[index : index + 8])
