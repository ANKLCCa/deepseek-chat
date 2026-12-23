import { expect, type Page } from "@playwright/test";

export function uniqueUsername(prefix = "e2e"): string {
  return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 10000)}`;
}

export async function registerUser(page: Page, username = uniqueUsername()): Promise<string> {
  await page.goto("/register");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码", { exact: true }).fill("secret123");
  await page.getByLabel("确认密码").fill("secret123");
  await page.getByRole("button", { name: "注册" }).click();
  await page.waitForURL(/\/chat(\/\d+)?$/);
  await expect(page.getByRole("heading", { name: "今天想聊点什么？" })).toBeVisible();
  return username;
}

export async function sendMessage(page: Page, text: string): Promise<void> {
  const input = page.getByLabel("消息输入框");
  await input.fill(text);
  await input.press("Enter");
}

export async function waitForTurnDone(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "发送消息" })).toBeVisible();
}
