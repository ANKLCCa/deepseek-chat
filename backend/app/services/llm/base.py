from dataclasses import dataclass
from typing import Iterator, Literal, Protocol


@dataclass(frozen=True)
class ChatMessage:
    role: Literal["system", "user", "assistant"]
    content: str


class LLMError(Exception):
    pass


class LLMProvider(Protocol):
    def stream_chat(
        self,
        *,
        model_key: Literal["flash", "pro"],
        messages: list[ChatMessage],
    ) -> Iterator[str]: ...
