import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, test } from "vitest";
import App from "../src/App";
import { AuthProvider } from "../src/context/AuthContext";

beforeEach(() => {
  localStorage.clear();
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
