import threading
from dataclasses import dataclass, field


@dataclass
class CancelToken:
    event: threading.Event = field(default_factory=threading.Event)
    done: threading.Event = field(default_factory=threading.Event)


_lock = threading.Lock()
_tokens: dict[int, CancelToken] = {}


def register_cancel_token(conversation_id: int) -> CancelToken:
    token = CancelToken()
    with _lock:
        _tokens[conversation_id] = token
    return token


def cancel_stream(conversation_id: int, timeout: float = 2.0) -> bool:
    with _lock:
        token = _tokens.get(conversation_id)
    if token is None:
        return False
    token.event.set()
    token.done.wait(timeout)
    return True


def release_cancel_token(conversation_id: int, token: CancelToken) -> None:
    with _lock:
        if _tokens.get(conversation_id) is token:
            _tokens.pop(conversation_id, None)
    token.done.set()
