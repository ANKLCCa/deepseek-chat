import { useEffect, useRef } from "react";
import type { ChatMessageView, ModelOption } from "../../types";
import MessageItem from "./MessageItem";

interface MessageListProps {
  messages: ChatMessageView[];
  isStreaming: boolean;
  loading: boolean;
  models: ModelOption[];
}

export default function MessageList({ messages, isStreaming, loading, models }: MessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);

  useEffect(() => {
    const el = containerRef.current;
    if (el && nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-gray-400">加载会话中…</div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-busy={isStreaming}
      onScroll={(e) => {
        const el = e.currentTarget;
        nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        {messages.map((message, index) => {
          const modelName =
            models.find((item) => item.key === message.model_key)?.name ?? message.model_key ?? "";
          return <MessageItem key={`${message.id}-${index}`} message={message} modelName={modelName} />;
        })}
      </div>
    </div>
  );
}
