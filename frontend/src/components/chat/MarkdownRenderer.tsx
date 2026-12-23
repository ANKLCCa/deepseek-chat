import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import CodeBlock from "./CodeBlock";

const components: Components = {
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children }) => {
    const match = /language-([\w-]+)/.exec(className ?? "");
    const raw = String(children);
    const text = raw.replace(/\n$/, "");
    if (match || raw.includes("\n")) {
      return <CodeBlock language={(match?.[1] ?? "").toLowerCase()} code={text} />;
    }
    return (
      <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[0.9em] text-[#c7254e]">
        {children}
      </code>
    );
  },
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer" className="text-brand hover:underline">
      {children}
    </a>
  ),
};

export default function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
