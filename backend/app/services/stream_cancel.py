import threading
from dataclasses import dataclass, field


@dataclass
class CancelToken:
    event: threading.Event = field(default_factory=threading.Event)
    done: threading.Event = field(default_factory=threading.Event)


_lock = threading.Lock()
_tokens: dict[str | int, CancelToken] = {}


def register_cancel_token(key: str | int) -> CancelToken:
    token = CancelToken()
    with _lock:
        _tokens[key] = token
    return token


def cancel_stream(key: str | int, timeout: float = 2.0) -> bool:
    with _lock:
        token = _tokens.get(key)
    if token is None:
        return False
    token.event.set()
    token.done.wait(timeout)
    return True


def release_cancel_token(key: str | int, token: CancelToken) -> None:
    with _lock:
        if _tokens.get(key) is token:
            _tokens.pop(key, None)
    token.done.set()
