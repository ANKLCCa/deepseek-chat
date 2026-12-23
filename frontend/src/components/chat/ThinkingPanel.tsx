import { ChevronDown, Lightbulb } from "lucide-react";
import { useState } from "react";

interface ThinkingPanelProps {
  reasoning: string;
  isStreaming: boolean;
  defaultExpanded?: boolean;
}

export default function ThinkingPanel({ reasoning, isStreaming, defaultExpanded }: ThinkingPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded ?? isStreaming);

  if (!reasoning) return null;

  return (
    <div className="mb-3 rounded-xl border border-gray-200 bg-[#fafbfc]">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-gray-600 transition hover:bg-gray-50"
      >
        <Lightbulb size={14} className="shrink-0 text-brand" aria-hidden="true" />
        <span className="font-medium">{isStreaming ? "深度思考中…" : "已深度思考"}</span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`ml-auto shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      {expanded && (
        <div className="whitespace-pre-wrap border-t border-gray-100 px-3 py-2.5 text-sm leading-relaxed text-gray-500">
          {reasoning}
          {isStreaming && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-gray-400 align-middle" />}
        </div>
      )}
    </div>
  );
}
