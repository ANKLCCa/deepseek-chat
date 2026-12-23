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
  historyReady: boolean;
  chatError: string | null;
  sendMessage: (content: string, options: SendOptions) => Promise<void>;
  stop: () => void;
  clearError: () => void;
}

function newStreamId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function toMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function findLastAssistantIndex(messages: ChatMessageView[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") return i;
  }
  return -1;
}

function updateLastAssistant(
  messages: ChatMessageView[],
  updater: (message: ChatMessageView) => ChatMessageView,
): ChatMessageView[] {
  const index = findLastAssistantIndex(messages);
  if (index === -1) return messages;
  const next = messages.slice();
  next[index] = updater(next[index]);
  return next;
}

function stopLastAssistant(messages: ChatMessageView[]): ChatMessageView[] {
  const index = findLastAssistantIndex(messages);
  if (index === -1) return messages;
  const last = messages[index];
  if (!last.content) return messages.filter((_, i) => i !== index);
  const next = messages.slice();
  next[index] = { ...last, pending: false, status: "stopped" };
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
  const [historyReady, setHistoryReady] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const streamingConversationIdRef = useRef<number | null>(null);
  const activeStreamIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stopRequestedRef = useRef(false);

  const cancelActiveStream = useCallback(() => {
    const activeId = streamingConversationIdRef.current;
    const controller = abortRef.current;
    if (!controller) return;
    if (activeId === null) {
      controller.abort();
      return;
    }
    stopRequestedRef.current = true;
    const streamId = activeStreamIdRef.current;
    void cancelStream(activeId, streamId)
      .catch(() => {})
      .finally(() => controller.abort());
  }, []);

  useEffect(() => {
    if (conversationId !== null && streamingConversationIdRef.current === conversationId) {
      setHistoryReady(true);
      return;
    }
    if (abortRef.current) {
      cancelActiveStream();
      abortRef.current = null;
    }
    streamingConversationIdRef.current = null;
    activeStreamIdRef.current = null;
    setIsStreaming(false);
    setChatError(null);
    setHistoryReady(false);

    if (conversationId === null) {
      setMessages([]);
      setLoadingHistory(false);
      return;
    }

    let cancelled = false;
    setLoadingHistory(true);
    getConversation(conversationId)
      .then((detail) => {
        if (cancelled) return;
        setMessages(detail.messages);
        setHistoryReady(true);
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
      const streamId = activeStreamIdRef.current;
      streamingConversationIdRef.current = null;
      activeStreamIdRef.current = null;
      abortRef.current = null;
      if (!controller) return;
      if (activeId !== null) {
        void cancelStream(activeId, streamId)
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
      if (conversationId !== null && !historyReady) return;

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
      const streamId = newStreamId();
      activeStreamIdRef.current = streamId;
      stopRequestedRef.current = false;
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

      const cleanup = () => {
        setIsStreaming(false);
        if (abortRef.current === controller) abortRef.current = null;
        activeStreamIdRef.current = null;
        stopRequestedRef.current = false;
        onTurnFinished(targetId);
      };

      try {
        await streamChat(
          targetId,
          {
            content,
            model: options.model,
            thinking: options.thinking,
            web_search: options.webSearch,
            stream_id: streamId,
          },
          {
            signal: controller.signal,
            onEvent: (event) => {
              if (abortRef.current !== controller) return;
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
                  const index = findLastAssistantIndex(prev);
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
        if (abortRef.current !== controller) return;
        if (isAbortError(err)) {
          if (!sawDone) setMessages((prev) => stopLastAssistant(prev));
        } else {
          setMessages((prev) =>
            updateLastAssistant(prev, (message) => ({
              ...message,
              pending: false,
              error: toMessage(err, "网络连接失败，请稍后重试"),
            })),
          );
        }
        cleanup();
        return;
      }

      if (abortRef.current !== controller) return;
      if (!sawDone && !sawError && !sawStopped) {
        if (stopRequestedRef.current) {
          setMessages((prev) => stopLastAssistant(prev));
        } else {
          setMessages((prev) =>
            updateLastAssistant(prev, (message) => ({
              ...message,
              pending: false,
              error: "连接意外中断，请重试",
            })),
          );
        }
      }
      cleanup();
    },
    [
      conversationId,
      historyReady,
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

  return {
    messages,
    isStreaming,
    loadingHistory,
    historyReady,
    chatError,
    sendMessage,
    stop,
    clearError,
  };
}
