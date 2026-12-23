import type { ComponentProps } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, test, vi } from "vitest";
import Sidebar from "../src/components/layout/Sidebar";
import type { Conversation, User } from "../src/types";

const user: User = { id: 1, username: "alice", created_at: "2026-01-01T00:00:00Z" };
const conversations: Conversation[] = [
  { id: 1, title: "第一个会话", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" },
  { id: 2, title: "第二个会话", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" },
];

function renderSidebar(overrides: Partial<ComponentProps<typeof Sidebar>> = {}) {
  const props = {
    user,
    conversations,
    activeId: 1,
    loading: false,
    open: false,
    onClose: vi.fn(),
    onNew: vi.fn(),
    onRename: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn().mockResolvedValue(undefined),
    onLogout: vi.fn(),
    ...overrides,
  };
  render(
    <MemoryRouter>
      <Sidebar {...props} />
    </MemoryRouter>,
  );
  return props;
}

test("渲染会话列表、当前项和新建入口", async () => {
  const props = renderSidebar();
  const activeLink = screen.getByRole("link", { name: "第一个会话" });
  expect(activeLink).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "第二个会话" })).toHaveAttribute("href", "/chat/2");
  await userEvent.setup().click(screen.getByRole("button", { name: "新建对话" }));
  expect(props.onNew).toHaveBeenCalledTimes(1);
});

test("重命名会话提交去除首尾空白并校验空白", async () => {
  const userEventSetup = userEvent.setup();
  const props = renderSidebar();
  await userEventSetup.click(screen.getAllByRole("button", { name: "重命名会话" })[0]);
  const input = screen.getByLabelText("会话标题");
  await userEventSetup.clear(input);
  await userEventSetup.type(input, "   ");
  await userEventSetup.click(screen.getByRole("button", { name: "保存" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("标题不能为空");
  expect(props.onRename).not.toHaveBeenCalled();

  await userEventSetup.clear(input);
  await userEventSetup.type(input, "  新标题  ");
  await userEventSetup.click(screen.getByRole("button", { name: "保存" }));
  await waitFor(() => expect(props.onRename).toHaveBeenCalledWith(1, "新标题"));
});

test("删除会话需要确认，取消不调用", async () => {
  const userEventSetup = userEvent.setup();
  const props = renderSidebar();
  await userEventSetup.click(screen.getAllByRole("button", { name: "删除会话" })[0]);
  expect(screen.getByText(/删除后会话和消息将无法恢复/)).toBeInTheDocument();
  await userEventSetup.click(screen.getByRole("button", { name: "取消" }));
  expect(props.onDelete).not.toHaveBeenCalled();

  await userEventSetup.click(screen.getAllByRole("button", { name: "删除会话" })[0]);
  await userEventSetup.click(screen.getByRole("button", { name: /^删除$/ }));
  await waitFor(() => expect(props.onDelete).toHaveBeenCalledWith(1));
});

test("重命名输入框在 IME 组合输入时按 Enter 不提交", async () => {
  const userEventSetup = userEvent.setup();
  const props = renderSidebar();
  await userEventSetup.click(screen.getAllByRole("button", { name: "重命名会话" })[0]);
  const input = screen.getByLabelText("会话标题");
  await userEventSetup.clear(input);
  await userEventSetup.type(input, "abc");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  expect(props.onRename).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

test("生成中的会话禁用删除按钮", () => {
  renderSidebar({ busyId: 1 });
  const deleteButtons = screen.getAllByRole("button", { name: "删除会话" });
  expect(deleteButtons[0]).toBeDisabled();
  expect(deleteButtons[1]).toBeEnabled();
});

test("底部显示用户名并支持退出登录", async () => {
  const props = renderSidebar();
  expect(screen.getByText("alice")).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "退出登录" }));
  expect(props.onLogout).toHaveBeenCalledTimes(1);
});
