import { expect, test } from "@playwright/test";
import { registerUser, sendMessage, waitForTurnDone } from "./helpers";

test("自动标题、重命名、删除与多会话切换", async ({ page }) => {
  await registerUser(page);

  await sendMessage(page, "帮我写一段介绍流式渲染的文字");
  const firstTitle = "帮我写一段介绍流式渲染的文字";
  await expect(page.getByRole("heading", { name: /关于「帮我写一段介绍流式渲染的文字」/ })).toBeVisible();
  await waitForTurnDone(page);
  await expect(page.getByRole("link", { name: firstTitle })).toBeVisible();
  await expect(page.getByRole("heading", { name: firstTitle, level: 1 })).toBeVisible();

  const firstItem = page.locator("li", { hasText: firstTitle });
  await firstItem.getByRole("button", { name: "重命名会话" }).click();
  const renameInput = page.getByLabel("会话标题");
  await renameInput.fill("测试会话");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("link", { name: "测试会话" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "测试会话", level: 1 })).toBeVisible();

  await page.reload();
  await page.getByRole("link", { name: "测试会话" }).click();
  await expect(page.getByRole("heading", { name: /关于「帮我写一段介绍流式渲染的文字」/ })).toBeVisible();

  await page.getByRole("button", { name: "新建对话" }).click();
  await expect(page.getByRole("heading", { name: "今天想聊点什么？" })).toBeVisible();
  await sendMessage(page, "第二个会话");
  await expect(page.getByRole("heading", { name: /关于「第二个会话」/ })).toBeVisible();
  await waitForTurnDone(page);
  await expect(page.getByRole("link", { name: "第二个会话" })).toBeVisible();
  await expect(page.getByRole("link", { name: "测试会话" })).toBeVisible();

  await page.getByRole("link", { name: "测试会话" }).click();
  await expect(page.getByRole("heading", { name: /关于「帮我写一段介绍流式渲染的文字」/ })).toBeVisible();

  const currentItem = page.locator("li", { hasText: "测试会话" });
  await currentItem.getByRole("button", { name: "删除会话" }).click();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await page.waitForURL(/\/chat(\/\d+)?$/);
  await expect(page.getByRole("heading", { name: "今天想聊点什么？" })).toBeVisible();
  await expect(page.getByRole("link", { name: "测试会话" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "第二个会话" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("link", { name: "第二个会话" })).toBeVisible();
  await expect(page.getByRole("link", { name: "测试会话" })).toHaveCount(0);
});
