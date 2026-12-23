import { useCallback, useEffect, useRef, useState } from "react";
import { cancelStream, streamChat } from "../api/chat";
import { getConversation } from "../api/conversations";
import { ApiError } from "../lib/http";
import type { ChatMessageView, Conversation, ModelKey } from "../types";

interface UseChatOptions {
  conversationId: number | null;
  onCreateConversation: () => Promise<Conversation>;
  onConversationCreated: (conversation: Conversation) => void;
  onTitleUpdated: (conversationId: number, title: string) => void;
  onTurnFinished: (conversationId: number) => void;
  onEnsureError?: (message: string) => void;
}

export interface SendOptions {
  model: ModelKey;
  thinking: boolean;
  webSearch: boolean;
}

export interface UseChatResult {
  messages: ChatMessageView[];
  isStreaming: boolean;
  loadingHistory: boolean;
  chatError: string | null;
  sendMessage: (content: string, options: SendOptions) => Promise<void>;
  stop: () => void;
  clearError: () => void;
}

function toMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function updateLastAssistant(
  messages: ChatMessageView[],
  updater: (message: ChatMessageView) => ChatMessageView,
): ChatMessageView[] {
  let index = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") {
      index = i;
      break;
    }
  }
  if (index === -1) return messages;
  const next = messages.slice();
  next[index] = updater(next[index]);
  return next;
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name?: unknown }).name === "AbortError"
  );
}

export function useChat({
  conversationId,
  onCreateConversation,
  onConversationCreated,
  onTitleUpdated,
  onTurnFinished,
  onEnsureError,
}: UseChatOptions): UseChatResult {
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(conversationId !== null);
  const [chatError, setChatError] = useState<string | null>(null);
  const streamingConversationIdRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cancelActiveStream = useCallback(() => {
    const activeId = streamingConversationIdRef.current;
    const controller = abortRef.current;
    if (!controller) return;
    if (activeId === null) {
      controller.abort();
      return;
    }
    void cancelStream(activeId)
      .catch(() => {})
      .finally(() => controller.abort());
  }, []);

  useEffect(() => {
    if (conversationId !== null && streamingConversationIdRef.current === conversationId) {
      return;
    }
    if (abortRef.current) {
      cancelActiveStream();
      abortRef.current = null;
    }
    streamingConversationIdRef.current = null;
    setIsStreaming(false);
    setChatError(null);

    if (conversationId === null) {
      setMessages([]);
      setLoadingHistory(false);
      return;
    }

    let cancelled = false;
    setLoadingHistory(true);
    getConversation(conversationId)
      .then((detail) => {
        if (!cancelled) setMessages(detail.messages);
      })
      .catch((err) => {
        if (cancelled) return;
        setMessages([]);
        setChatError(toMessage(err, "加载会话失败，请稍后重试"));
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, cancelActiveStream]);

  useEffect(() => {
    return () => {
      const activeId = streamingConversationIdRef.current;
      const controller = abortRef.current;
      streamingConversationIdRef.current = null;
      abortRef.current = null;
      if (!controller) return;
      if (activeId !== null) {
        void cancelStream(activeId)
          .catch(() => {})
          .finally(() => controller.abort());
      } else {
        controller.abort();
      }
    };
  }, []);

  const sendMessage = useCallback(
    async (content: string, options: SendOptions) => {
      if (isStreaming || abortRef.current) return;

      let id = conversationId;
      if (id === null) {
        try {
          const conv = await onCreateConversation();
          id = conv.id;
          streamingConversationIdRef.current = id;
          onConversationCreated(conv);
        } catch (err) {
          onEnsureError?.(toMessage(err, "创建会话失败，请稍后重试"));
          return;
        }
      } else {
        streamingConversationIdRef.current = id;
      }
      const targetId = id;
      const now = Date.now();
      const createdAt = new Date().toISOString();
      const userView: ChatMessageView = {
        id: -now,
        role: "user",
        content,
        reasoning: null,
        sources: null,
        model_key: options.model,
        thinking_enabled: false,
        web_search_enabled: false,
        status: "completed",
        created_at: createdAt,
      };
      const assistantView: ChatMessageView = {
        id: -(now + 1),
        role: "assistant",
        content: "",
        reasoning: null,
        sources: null,
        model_key: options.model,
        thinking_enabled: options.thinking,
        web_search_enabled: options.webSearch,
        status: "completed",
        created_at: createdAt,
        pending: true,
      };
      setMessages((prev) => [...prev, userView, assistantView]);
      setChatError(null);
      setIsStreaming(true);
      const controller = new AbortController();
      abortRef.current = controller;
      let sawDone = false;
      let sawError = false;
      let sawStopped = false;

      try {
        await streamChat(
          targetId,
          { content, model: options.model, thinking: options.thinking, web_search: options.webSearch },
          {
            signal: controller.signal,
            onEvent: (event) => {
              if (streamingConversationIdRef.current !== targetId) return;
              if (event.type === "title") {
                onTitleUpdated(targetId, event.title);
              } else if (event.type === "sources") {
                setMessages((prev) =>
                  updateLastAssistant(prev, (message) => ({ ...message, sources: event.items })),
                );
              } else if (event.type === "notice") {
                setMessages((prev) =>
                  updateLastAssistant(prev, (message) => ({ ...message, notice: event.message })),
                );
              } else if (event.type === "reasoning") {
                setMessages((prev) =>
                  updateLastAssistant(prev, (message) => ({
                    ...message,
                    reasoning: (message.reasoning ?? "") + event.text,
                  })),
                );
              } else if (event.type === "content") {
                setMessages((prev) =>
                  updateLastAssistant(prev, (message) => ({
                    ...message,
                    content: message.content + event.text,
                  })),
                );
              } else if (event.type === "done") {
                sawDone = true;
                setMessages((prev) =>
                  updateLastAssistant(prev, (message) => ({
                    ...message,
                    id: event.message_id,
                    pending: false,
                    status: "completed",
                  })),
                );
              } else if (event.type === "stopped") {
                sawStopped = true;
                setMessages((prev) => {
                  let index = -1;
                  for (let i = prev.length - 1; i >= 0; i--) {
                    if (prev[i].role === "assistant") {
                      index = i;
                      break;
                    }
                  }
                  if (index === -1) return prev;
                  const last = prev[index];
                  if (!last.content) return prev.filter((_, i) => i !== index);
                  const next = prev.slice();
                  next[index] = {
                    ...last,
                    id: event.message_id ?? last.id,
                    pending: false,
                    status: "stopped",
                  };
                  return next;
                });
              } else if (event.type === "error") {
                sawError = true;
                setMessages((prev) =>
                  updateLastAssistant(prev, (message) => ({
                    ...message,
                    pending: false,
                    error: event.message,
                    status: "error",
                  })),
                );
              }
            },
          },
        );
      } catch (err) {
        if (streamingConversationIdRef.current !== targetId) return;
        if (isAbortError(err)) {
          setMessages((prev) => {
            let index = -1;
            for (let i = prev.length - 1; i >= 0; i--) {
              if (prev[i].role === "assistant") {
                index = i;
                break;
              }
            }
            if (index === -1) return prev;
            const last = prev[index];
            if (!last.content) return prev.filter((_, i) => i !== index);
            const next = prev.slice();
            next[index] = { ...last, pending: false, status: "stopped" };
            return next;
          });
        } else {
          setMessages((prev) =>
            updateLastAssistant(prev, (message) => ({
              ...message,
              pending: false,
              error: toMessage(err, "网络连接失败，请稍后重试"),
            })),
          );
        }
        setIsStreaming(false);
        abortRef.current = null;
        onTurnFinished(targetId);
        return;
      }

      if (streamingConversationIdRef.current !== targetId) return;
      if (!sawDone && !sawError && !sawStopped) {
        setMessages((prev) =>
          updateLastAssistant(prev, (message) => ({
            ...message,
            pending: false,
            error: "连接意外中断，请重试",
          })),
        );
      }
      setIsStreaming(false);
      abortRef.current = null;
      onTurnFinished(targetId);
    },
    [
      conversationId,
      isStreaming,
      onConversationCreated,
      onCreateConversation,
      onEnsureError,
      onTitleUpdated,
      onTurnFinished,
    ],
  );

  const stop = cancelActiveStream;
  const clearError = useCallback(() => setChatError(null), []);

  return { messages, isStreaming, loadingHistory, chatError, sendMessage, stop, clearError };
}
