import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import SourceList from "../src/components/chat/SourceList";
import type { SourceItem } from "../src/types";

const sources: SourceItem[] = [
  { index: 1, title: "来源一", url: "https://example.com/1", snippet: "摘要一" },
  { index: 2, title: "来源二", url: "https://example.com/2", snippet: "摘要二" },
];

test("空数组不渲染", () => {
  const { container } = render(<SourceList sources={[]} />);
  expect(container).toBeEmptyDOMElement();
});

test("渲染参考来源与安全的外链属性", () => {
  render(<SourceList sources={sources} />);
  expect(screen.getByText("参考来源")).toBeInTheDocument();
  expect(screen.getByText("1")).toBeInTheDocument();
  expect(screen.getByText("2")).toBeInTheDocument();
  for (const source of sources) {
    const link = screen.getByRole("link", { name: new RegExp(source.title) });
    expect(link).toHaveAttribute("href", source.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noreferrer");
  }
});
