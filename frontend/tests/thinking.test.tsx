import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import ThinkingPanel from "../src/components/chat/ThinkingPanel";

test("流式时自动展开，完成后可折叠", () => {
  const { rerender } = render(<ThinkingPanel reasoning="正在分析问题" isStreaming defaultExpanded />);
  expect(screen.getByText("深度思考中…")).toBeInTheDocument();
  expect(screen.getByText("正在分析问题")).toBeVisible();

  rerender(<ThinkingPanel reasoning="正在分析问题" isStreaming={false} defaultExpanded />);
  expect(screen.getByText("已深度思考")).toBeInTheDocument();
  const toggle = screen.getByRole("button", { name: /已深度思考/ });
  expect(toggle).toHaveAttribute("aria-expanded", "true");

  fireEvent.click(toggle);
  expect(screen.queryByText("正在分析问题")).not.toBeInTheDocument();
  expect(toggle).toHaveAttribute("aria-expanded", "false");

  fireEvent.click(toggle);
  expect(screen.getByText("正在分析问题")).toBeVisible();
});

test("历史消息默认折叠", () => {
  render(<ThinkingPanel reasoning="历史思考" isStreaming={false} defaultExpanded={false} />);
  expect(screen.queryByText("历史思考")).not.toBeInTheDocument();
  const toggle = screen.getByRole("button");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  expect(screen.getByText("历史思考")).toBeInTheDocument();
});

test("无思考内容时不渲染", () => {
  const { container } = render(<ThinkingPanel reasoning="" isStreaming={false} />);
  expect(container).toBeEmptyDOMElement();
});
