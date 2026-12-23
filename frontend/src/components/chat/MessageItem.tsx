import { formatTime } from "../../lib/format";
import type { ChatMessageView } from "../../types";
import MarkdownRenderer from "./MarkdownRenderer";
import SourceList from "./SourceList";
import ThinkingPanel from "./ThinkingPanel";

interface MessageItemProps {
  message: ChatMessageView;
  modelName: string;
}

export default function MessageItem({ message, modelName }: MessageItemProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[#eff3ff] px-4 py-2.5 text-sm leading-relaxed text-gray-900">
          {message.content}
        </div>
      </div>
    );
  }

  const showThinking = Boolean(message.reasoning) || (message.thinking_enabled && Boolean(message.pending));

  return (
    <div className="flex gap-3">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e8edff] text-xs font-semibold text-brand">
        D
      </div>
      <div className="min-w-0 flex-1">
        {showThinking && (
          <ThinkingPanel
            reasoning={message.reasoning || "正在思考…"}
            isStreaming={Boolean(message.pending)}
            defaultExpanded={Boolean(message.pending)}
          />
        )}
        {message.content && <MarkdownRenderer content={message.content} />}
        <SourceList sources={message.sources ?? []} />
        {message.notice && (
          <div
            role="status"
            className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700"
          >
            {message.notice}
          </div>
        )}
        {message.pending && !message.content && !message.error && (
          <p className="text-sm text-gray-400">正在生成回答…</p>
        )}
        {message.error && (
          <div
            role="alert"
            className="mt-2 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600"
          >
            {message.error}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2 text-xs text-gray-400">
          {message.status === "stopped" && <span>已停止生成</span>}
          <span>{modelName}</span>
          <span>{formatTime(message.created_at)}</span>
        </div>
      </div>
    </div>
  );
}
