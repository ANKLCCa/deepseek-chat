import { ArrowUp, Globe, Lightbulb, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { ModelKey, ModelOption } from "../../types";
import { isImeComposing } from "../../lib/ime";
import ModelSelector from "./ModelSelector";

interface ComposerProps {
  isStreaming: boolean;
  disabled?: boolean;
  model: ModelKey;
  models: ModelOption[];
  thinking: boolean;
  webSearch: boolean;
  onModelChange: (model: ModelKey) => void;
  onThinkingChange: (thinking: boolean) => void;
  onWebSearchChange: (webSearch: boolean) => void;
  onSend: (content: string) => void;
  onStop: () => void;
}

export default function Composer({
  isStreaming,
  disabled = false,
  model,
  models,
  thinking,
  webSearch,
  onModelChange,
  onThinkingChange,
  onWebSearchChange,
  onSend,
  onStop,
}: ComposerProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const canSend = value.trim().length > 0 && !isStreaming && !disabled;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  function submit() {
    const text = value.trim();
    if (!text || isStreaming || disabled) return;
    onSend(text);
    setValue("");
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !isImeComposing(e)) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4">
      <div className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm transition focus-within:border-brand/50 focus-within:ring-2 focus-within:ring-brand/10">
        <textarea
          ref={textareaRef}
          aria-label="消息输入框"
          placeholder="给 DeepChat 发送消息"
          rows={1}
          maxLength={8000}
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          className="max-h-[200px] min-h-[44px] w-full resize-none bg-transparent px-1 py-1 text-sm leading-relaxed outline-none placeholder:text-gray-400 disabled:opacity-60"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <ModelSelector model={model} models={models} disabled={isStreaming || disabled} onChange={onModelChange} />
            <button
              type="button"
              aria-pressed={thinking}
              disabled={isStreaming || disabled}
              onClick={() => onThinkingChange(!thinking)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                thinking
                  ? "border-brand/40 bg-[#eef2ff] font-medium text-brand"
                  : "border-gray-200 bg-white text-gray-600 hover:border-brand/30"
              }`}
            >
              <Lightbulb size={13} aria-hidden="true" />
              深度思考
            </button>
            <button
              type="button"
              aria-pressed={webSearch}
              disabled={isStreaming || disabled}
              onClick={() => onWebSearchChange(!webSearch)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                webSearch
                  ? "border-brand/40 bg-[#eef2ff] font-medium text-brand"
                  : "border-gray-200 bg-white text-gray-600 hover:border-brand/30"
              }`}
            >
              <Globe size={13} aria-hidden="true" />
              联网搜索
            </button>
          </div>
          <div className="flex items-center gap-2">
            {isStreaming ? (
              <button
                type="button"
                aria-label="停止生成"
                onClick={onStop}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-900 text-white transition hover:bg-gray-700"
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="发送消息"
                disabled={!canSend}
                onClick={submit}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
              >
                <ArrowUp size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-gray-400">Enter 发送，Shift + Enter 换行</p>
    </div>
  );
}
