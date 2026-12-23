import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import Composer from "../src/components/chat/Composer";
import type { ModelKey } from "../src/types";

const models: { key: ModelKey; name: string }[] = [
  { key: "flash", name: "deepseek-v4.1-flash" },
  { key: "pro", name: "deepseek-v-Pro" },
];

function renderComposer(overrides: Partial<ComponentProps<typeof Composer>> = {}) {
  const props = {
    isStreaming: false,
    model: "flash" as ModelKey,
    models,
    thinking: false,
    webSearch: false,
    onModelChange: vi.fn(),
    onThinkingChange: vi.fn(),
    onWebSearchChange: vi.fn(),
    onSend: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  };
  render(<Composer {...props} />);
  return props;
}

test("Enter 发送并清空输入框", async () => {
  const props = renderComposer();
  const input = screen.getByLabelText("消息输入框");
  await userEvent.setup().type(input, "你好{Enter}");
  expect(props.onSend).toHaveBeenCalledWith("你好");
  expect(input).toHaveValue("");
});

test("Shift+Enter 换行不发送", async () => {
  const props = renderComposer();
  const input = screen.getByLabelText("消息输入框");
  await userEvent.setup().type(input, "第一行{Shift>}{Enter}{/Shift}第二行");
  expect(props.onSend).not.toHaveBeenCalled();
  expect(input).toHaveValue("第一行\n第二行");
});

test("IME composing 时 Enter 不发送", () => {
  const props = renderComposer();
  const input = screen.getByLabelText("消息输入框");
  fireEvent.change(input, { target: { value: "ni" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(props.onSend).not.toHaveBeenCalled();
});

test("keyCode 229 的 IME Enter 也不发送", () => {
  const props = renderComposer();
  const input = screen.getByLabelText("消息输入框");
  fireEvent.change(input, { target: { value: "ni" } });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  expect(props.onSend).not.toHaveBeenCalled();
});

test("空白内容不发送", async () => {
  const props = renderComposer();
  await userEvent.setup().type(screen.getByLabelText("消息输入框"), "   {Enter}");
  expect(props.onSend).not.toHaveBeenCalled();
});

test("生成中显示停止按钮且禁用模型选择", async () => {
  const props = renderComposer({ isStreaming: true, model: "pro" });
  expect(screen.queryByRole("button", { name: "发送消息" })).not.toBeInTheDocument();
  const stop = screen.getByRole("button", { name: "停止生成" });
  expect(stop).toBeEnabled();
  expect(screen.getByLabelText("选择模型")).toBeDisabled();
  expect(screen.getByRole("button", { name: "深度思考" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "联网搜索" })).toBeDisabled();
  await userEvent.setup().click(stop);
  expect(props.onStop).toHaveBeenCalledTimes(1);
});

test("深度思考开关触发回调并反映按下状态", async () => {
  const props = renderComposer();
  const toggle = screen.getByRole("button", { name: "深度思考" });
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  await userEvent.setup().click(toggle);
  expect(props.onThinkingChange).toHaveBeenCalledWith(true);
});

test("thinking 为 true 时深度思考按钮处于按下状态", () => {
  renderComposer({ thinking: true });
  const toggle = screen.getByRole("button", { name: "深度思考" });
  expect(toggle).toHaveAttribute("aria-pressed", "true");
});

test("联网搜索开关触发回调并反映按下状态", async () => {
  const props = renderComposer();
  const toggle = screen.getByRole("button", { name: "联网搜索" });
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  await userEvent.setup().click(toggle);
  expect(props.onWebSearchChange).toHaveBeenCalledWith(true);
});

test("webSearch 为 true 时联网搜索按钮处于按下状态", () => {
  renderComposer({ webSearch: true });
  const toggle = screen.getByRole("button", { name: "联网搜索" });
  expect(toggle).toHaveAttribute("aria-pressed", "true");
});

test("切换模型触发回调", async () => {
  const props = renderComposer();
  await userEvent.setup().selectOptions(screen.getByLabelText("选择模型"), "pro");
  expect(props.onModelChange).toHaveBeenCalledWith("pro");
});

test("空内容时发送按钮禁用", () => {
  renderComposer();
  expect(screen.getByRole("button", { name: "发送消息" })).toBeDisabled();
});
