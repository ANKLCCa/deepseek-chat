import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { ModelKey, ModelOption } from "../../types";
import ModelSelector from "./ModelSelector";

interface ComposerProps {
  isStreaming: boolean;
  disabled?: boolean;
  model: ModelKey;
  models: ModelOption[];
  onModelChange: (model: ModelKey) => void;
  onSend: (content: string) => void;
  onStop: () => void;
}

export default function Composer({
  isStreaming,
  disabled = false,
  model,
  models,
  onModelChange,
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
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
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
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          className="max-h-[200px] min-h-[44px] w-full resize-none bg-transparent px-1 py-1 text-sm leading-relaxed outline-none placeholder:text-gray-400 disabled:opacity-60"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <ModelSelector model={model} models={models} disabled={isStreaming || disabled} onChange={onModelChange} />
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
