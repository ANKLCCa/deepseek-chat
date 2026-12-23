import { expect, test } from "@playwright/test";
import { registerUser, uniqueUsername } from "./helpers";

test("注册、退出、错误密码与重新登录", async ({ page }) => {
  const username = uniqueUsername("auth");
  await registerUser(page, username);
  await expect(page.getByText(username, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "退出登录" }).click();
  await page.waitForURL(/\/login$/);

  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码", { exact: true }).fill("wrong123");
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page.getByRole("alert")).toHaveText("用户名或密码错误");

  await page.getByLabel("密码", { exact: true }).fill("secret123");
  await page.getByRole("button", { name: "登录" }).click();
  await page.waitForURL(/\/chat(\/\d+)?$/);
  await expect(page.getByRole("heading", { name: "今天想聊点什么？" })).toBeVisible();
  await expect(page.getByText(username, { exact: true })).toBeVisible();
});
