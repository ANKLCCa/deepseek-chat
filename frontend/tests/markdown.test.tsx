import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import MarkdownRenderer from "../src/components/chat/MarkdownRenderer";

test("渲染 GFM 标题、列表、表格与行内代码", () => {
  render(
    <MarkdownRenderer content={"# 标题\n\n- 一\n- 二\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n行内 `code` 文本"} />,
  );
  expect(screen.getByRole("heading", { name: "标题" })).toBeInTheDocument();
  expect(screen.getByText("一")).toBeInTheDocument();
  expect(screen.getByText("二")).toBeInTheDocument();
  expect(screen.getByRole("table")).toBeInTheDocument();
  expect(screen.getByText("code", { selector: "code" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "复制代码" })).not.toBeInTheDocument();
});

test("代码块高亮、复制按钮与复制反馈", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  const code = 'def hello(name: str) -> str:\n    return f"Hello, {name}!"';
  const { container } = render(<MarkdownRenderer content={"```python\n" + code + "\n```"} />);

  expect(container.querySelector("pre code.hljs")).not.toBeNull();
  expect(container.querySelector(".hljs-keyword")).not.toBeNull();

  const button = screen.getByRole("button", { name: "复制代码" });
  fireEvent.click(button);
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(code));
  await waitFor(() => expect(button).toHaveTextContent("已复制"));
});

test("单行无语言标注的围栏代码块仍渲染为代码块", () => {
  render(<MarkdownRenderer content={"```\nhello\n```"} />);
  expect(screen.getByRole("button", { name: "复制代码" })).toBeInTheDocument();
});

test("不渲染原始 HTML", () => {
  const { container } = render(
    <MarkdownRenderer content={'<script>alert(1)</script>\n\n<img src=x onerror="window.__x=1">'} />,
  );
  expect(container.querySelector("script")).toBeNull();
  expect(container.querySelector("img")).toBeNull();
  expect((window as unknown as { __x?: unknown }).__x).toBeUndefined();
});

test("链接在新窗口打开并带 noreferrer", () => {
  render(<MarkdownRenderer content={"[示例](https://example.com)"} />);
  const link = screen.getByRole("link", { name: "示例" });
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noreferrer");
});
