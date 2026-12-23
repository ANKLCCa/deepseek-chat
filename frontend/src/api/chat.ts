import { API_BASE, ApiError, getToken, parseErrorResponse, request } from "../lib/http";
import { createSSEParser } from "../lib/sse";
import type { ChatStreamEvent, ModelKey } from "../types";

export interface ChatRequest {
  content: string;
  model: ModelKey;
  thinking: boolean;
  web_search: boolean;
  stream_id?: string;
}

export interface ChatStreamHandlers {
  onEvent: (event: ChatStreamEvent) => void;
  signal?: AbortSignal;
}

export function cancelStream(
  conversationId: number,
  streamId?: string | null,
): Promise<{ cancelled: boolean }> {
  return request<{ cancelled: boolean }>(`/conversations/${conversationId}/messages/cancel`, {
    method: "POST",
    body: JSON.stringify({ stream_id: streamId ?? null }),
  });
}

export async function streamChat(
  conversationId: number,
  payload: ChatRequest,
  handlers: ChatStreamHandlers,
): Promise<void> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE}/conversations/${conversationId}/messages/stream`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: handlers.signal,
  });

  if (!response.ok) {
    if (response.status === 401 && token) {
      window.dispatchEvent(new Event("deepseek:unauthorized"));
    }
    throw await parseErrorResponse(response);
  }
  if (!response.body) {
    throw new ApiError(0, "浏览器不支持流式响应");
  }

  const parser = createSSEParser(handlers.onEvent);
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) parser.feed(value);
    }
    parser.flush();
  } finally {
    reader.releaseLock();
  }
}
