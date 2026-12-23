import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "../src/App";
import { AuthProvider } from "../src/context/AuthContext";

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("unauthenticated /chat redirects to login page", () => {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/chat"]}>
        <App />
      </MemoryRouter>
    </AuthProvider>,
  );
  expect(screen.getByRole("heading", { name: "登录" })).toBeInTheDocument();
});

test("authenticated /chat shows welcome and new chat entry", async () => {
  localStorage.setItem("deepseek_token", "t");
  const draft = {
    id: 1,
    title: "新对话",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/me")) {
        return jsonResponse({ id: 1, username: "alice", created_at: "2026-01-01T00:00:00Z" });
      }
      if (url.endsWith("/config")) {
        return jsonResponse({
          models: [
            { key: "flash", name: "deepseek-v4.1-flash" },
            { key: "pro", name: "deepseek-v-Pro" },
          ],
          llm_mode: "mock",
          search_mode: "mock",
          search_available: true,
        });
      }
      if (url.endsWith("/conversations") && method === "POST") return jsonResponse(draft, 201);
      if (url.endsWith("/conversations")) return jsonResponse([]);
      if (url.endsWith("/conversations/1")) return jsonResponse({ ...draft, messages: [] });
      return jsonResponse({ detail: "not found" }, 404);
    }),
  );
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/chat"]}>
        <App />
      </MemoryRouter>
    </AuthProvider>,
  );
  expect(await screen.findByText("今天想聊点什么？")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "新建对话" })).toBeInTheDocument();
  expect(screen.getByText("alice")).toBeInTheDocument();
});

test("draft conversation creation failure shows retry and recovers", async () => {
  localStorage.setItem("deepseek_token", "t");
  const draft = {
    id: 1,
    title: "新对话",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
  let attempts = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/me")) {
        return jsonResponse({ id: 1, username: "alice", created_at: "2026-01-01T00:00:00Z" });
      }
      if (url.endsWith("/config")) {
        return jsonResponse({
          models: [{ key: "flash", name: "deepseek-v4.1-flash" }],
          llm_mode: "mock",
          search_mode: "mock",
          search_available: true,
        });
      }
      if (url.endsWith("/conversations") && method === "POST") {
        attempts += 1;
        if (attempts === 1) return jsonResponse({ detail: "创建会话失败，请稍后重试" }, 500);
        return jsonResponse(draft, 201);
      }
      if (url.endsWith("/conversations")) return jsonResponse([]);
      if (url.endsWith("/conversations/1")) return jsonResponse({ ...draft, messages: [] });
      return jsonResponse({ detail: "not found" }, 404);
    }),
  );
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/chat"]}>
        <App />
      </MemoryRouter>
    </AuthProvider>,
  );
  const retry = await screen.findByRole("button", { name: "重试" });
  expect(screen.getByRole("alert")).toHaveTextContent("创建会话失败，请稍后重试");
  await userEvent.setup().click(retry);
  expect(await screen.findByRole("heading", { name: "今天想聊点什么？" })).toBeInTheDocument();
  expect(attempts).toBe(2);
});
