import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import * as authApi from "../src/api/auth";
import { AuthProvider } from "../src/context/AuthContext";
import { ApiError } from "../src/lib/http";
import LoginPage from "../src/pages/LoginPage";
import RegisterPage from "../src/pages/RegisterPage";

vi.mock("../src/api/auth", () => ({
  login: vi.fn(),
  register: vi.fn(),
  fetchMe: vi.fn(),
}));

const mockedAuth = vi.mocked(authApi);

const alice = { id: 1, username: "alice", created_at: "2026-01-01T00:00:00Z" };

function renderPage(path: string, routePath: string, element: ReactNode) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path="/chat" element={<div>chat-home</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

test("登录成功跳转到 /chat 并保存 token", async () => {
  mockedAuth.login.mockResolvedValue({ access_token: "t", token_type: "bearer", user: alice });
  const user = userEvent.setup();
  renderPage("/login", "/login", <LoginPage />);

  await user.type(screen.getByLabelText("用户名"), "alice");
  await user.type(screen.getByLabelText("密码", { exact: true }), "secret123");
  await user.click(screen.getByRole("button", { name: "登录" }));

  expect(await screen.findByText("chat-home")).toBeInTheDocument();
  expect(localStorage.getItem("deepseek_token")).toBe("t");
  expect(mockedAuth.login).toHaveBeenCalledWith("alice", "secret123");
});

test("登录失败展示后端错误", async () => {
  mockedAuth.login.mockRejectedValue(new ApiError(401, "用户名或密码错误"));
  const user = userEvent.setup();
  renderPage("/login", "/login", <LoginPage />);

  await user.type(screen.getByLabelText("用户名"), "alice");
  await user.type(screen.getByLabelText("密码", { exact: true }), "wrong123");
  await user.click(screen.getByRole("button", { name: "登录" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("用户名或密码错误");
});

test("注册成功跳转到 /chat", async () => {
  mockedAuth.register.mockResolvedValue({ access_token: "t2", token_type: "bearer", user: alice });
  const user = userEvent.setup();
  renderPage("/register", "/register", <RegisterPage />);

  await user.type(screen.getByLabelText("用户名"), "alice");
  await user.type(screen.getByLabelText("密码", { exact: true }), "secret123");
  await user.type(screen.getByLabelText("确认密码"), "secret123");
  await user.click(screen.getByRole("button", { name: "注册" }));

  expect(await screen.findByText("chat-home")).toBeInTheDocument();
  expect(localStorage.getItem("deepseek_token")).toBe("t2");
  expect(mockedAuth.register).toHaveBeenCalledWith("alice", "secret123");
});

test("两次密码不一致不调用接口", async () => {
  const user = userEvent.setup();
  renderPage("/register", "/register", <RegisterPage />);

  await user.type(screen.getByLabelText("用户名"), "alice");
  await user.type(screen.getByLabelText("密码", { exact: true }), "secret123");
  await user.type(screen.getByLabelText("确认密码"), "secret456");
  await user.click(screen.getByRole("button", { name: "注册" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("两次输入的密码不一致");
  expect(mockedAuth.register).not.toHaveBeenCalled();
});

test("注册页客户端校验用户名格式与密码长度", async () => {
  const user = userEvent.setup();
  renderPage("/register", "/register", <RegisterPage />);

  await user.type(screen.getByLabelText("用户名"), "ab");
  await user.type(screen.getByLabelText("密码", { exact: true }), "secret123");
  await user.type(screen.getByLabelText("确认密码"), "secret123");
  await user.click(screen.getByRole("button", { name: "注册" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("用户名需为 3-24 位中文、字母、数字或下划线");
  expect(mockedAuth.register).not.toHaveBeenCalled();

  const username = screen.getByLabelText("用户名");
  await user.clear(username);
  await user.type(username, "alice");
  const password = screen.getByLabelText("密码", { exact: true });
  const confirm = screen.getByLabelText("确认密码");
  const longPassword = "a".repeat(73);
  await user.clear(password);
  await user.type(password, longPassword);
  await user.clear(confirm);
  await user.type(confirm, longPassword);
  await user.click(screen.getByRole("button", { name: "注册" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("密码长度需为 6-72 个字符");
  expect(mockedAuth.register).not.toHaveBeenCalled();
});

test("提交中按钮禁用", async () => {
  mockedAuth.login.mockReturnValue(new Promise(() => {}));
  const user = userEvent.setup();
  renderPage("/login", "/login", <LoginPage />);

  await user.type(screen.getByLabelText("用户名"), "alice");
  await user.type(screen.getByLabelText("密码", { exact: true }), "secret123");
  const button = screen.getByRole("button", { name: "登录" });
  await user.click(button);

  expect(button).toBeDisabled();
});
