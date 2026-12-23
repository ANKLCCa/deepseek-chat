import type { SourceItem } from "../../types";

interface SourceListProps {
  sources: SourceItem[];
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export default function SourceList({ sources }: SourceListProps) {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-4">
      <h4 className="mb-2 text-xs font-medium text-gray-500">参考来源</h4>
      <div className="grid gap-2 sm:grid-cols-2">
        {sources.map((source) => (
          <a
            key={`${source.index}-${source.url}`}
            href={source.url}
            target="_blank"
            rel="noreferrer"
            className="group flex gap-2 rounded-xl border border-gray-200 bg-[#fafbfc] p-2.5 transition hover:border-brand/40 hover:bg-[#f4f7ff]"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e8edff] text-[11px] font-medium text-brand">
              {source.index}
            </span>
            <span className="min-w-0">
              <span className="line-clamp-2 block text-xs font-medium leading-snug text-gray-700 group-hover:text-brand">
                {source.title}
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-gray-400">{hostnameOf(source.url)}</span>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
