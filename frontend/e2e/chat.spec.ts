import { expect, test } from "@playwright/test";
import { registerUser, sendMessage, waitForTurnDone } from "./helpers";

test("流式 Markdown 渲染与刷新恢复", async ({ page }) => {
  await registerUser(page);
  await sendMessage(page, "你好，介绍一下流式渲染");

  const heading = page.getByRole("heading", { name: /关于「你好，介绍一下流式渲染」的回答/ });
  await expect(heading).toBeVisible();
  await waitForTurnDone(page);
  const body = page.locator(".markdown-body").last();
  await expect(body).toContainText("deepseek-v4.1-flash");
  await expect(page.locator("pre code")).toContainText("def hello");
  await expect(page.getByRole("button", { name: "复制代码" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: /关于「你好，介绍一下流式渲染」的回答/ })).toBeVisible();
  await expect(page.locator("pre code")).toContainText("def hello");
  await expect(page.getByRole("button", { name: "复制代码" })).toBeVisible();
});

test("模型切换为 Pro 并持久化", async ({ page }) => {
  await registerUser(page);
  await page.getByLabel("选择模型").selectOption("pro");
  await sendMessage(page, "测试模型");

  const heading = page.getByRole("heading", { name: /关于「测试模型」的回答/ });
  await expect(heading).toBeVisible();
  await waitForTurnDone(page);
  await expect(page.locator(".markdown-body").last()).toContainText("deepseek-v-Pro");

  await page.reload();
  await expect(page.getByRole("heading", { name: /关于「测试模型」的回答/ })).toBeVisible();
  await expect(page.locator(".markdown-body").last()).toContainText("deepseek-v-Pro");
  await expect(page.getByLabel("选择模型")).toHaveValue("pro");

  await sendMessage(page, "再问一次");
  await expect(page.getByRole("heading", { name: /关于「再问一次」的回答/ })).toBeVisible();
  await waitForTurnDone(page);
  await expect(page.locator(".markdown-body").last()).toContainText("deepseek-v-Pro");
});

test("深度思考面板流式展开并可折叠", async ({ page }) => {
  await registerUser(page);
  const toggle = page.getByRole("button", { name: "深度思考" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await sendMessage(page, "思考一下");

  const panelToggle = page.getByRole("button", { name: /已深度思考/ });
  await expect(panelToggle).toBeVisible();
  await expect(page.getByText(/正在分析问题/)).toBeVisible();

  await panelToggle.click();
  await expect(page.getByText(/正在分析问题/)).toBeHidden();
  await panelToggle.click();
  await expect(page.getByText(/正在分析问题/)).toBeVisible();

  await page.reload();
  const historyToggle = page.getByRole("button", { name: /已深度思考/ });
  await expect(historyToggle).toBeVisible();
  await expect(historyToggle).toHaveAttribute("aria-expanded", "false");
  await historyToggle.click();
  await expect(page.getByText(/正在分析问题/)).toBeVisible();
});

test("联网搜索展示参考来源", async ({ page }) => {
  await registerUser(page);
  const toggle = page.getByRole("button", { name: "联网搜索" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await sendMessage(page, "今天有什么新闻");

  await expect(page.getByRole("heading", { name: /关于「今天有什么新闻」的回答/ })).toBeVisible();
  await expect(page.getByText("参考来源")).toBeVisible();
  const link = page.getByRole("link", { name: /模拟搜索结果 1/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://example.com/mock-1");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(page.locator(".markdown-body").last()).toContainText("deepseek-v4.1-flash");
});

test("停止生成保留部分内容", async ({ page }) => {
  await registerUser(page);
  await sendMessage(page, "请详细介绍一下流式渲染的实现方式，并且尽量写得长一些");

  const stopButton = page.getByRole("button", { name: "停止生成" });
  await expect(stopButton).toBeVisible();
  await expect(page.locator(".markdown-body").last()).toContainText("关于");
  await stopButton.click();

  await expect(page.getByText("已停止生成").last()).toBeVisible();
  await expect(page.locator(".markdown-body").last()).not.toBeEmpty();

  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.getByText("请详细介绍一下流式渲染的实现方式，并且尽量写得长一些").first()).toBeVisible();
  await expect(page.getByText("已停止生成").last()).toBeVisible();
  await expect(page.locator(".markdown-body").last()).not.toBeEmpty();
});

test("立即停止不会误报连接中断", async ({ page }) => {
  await registerUser(page);
  await sendMessage(page, "立即停止");
  const stopButton = page.getByRole("button", { name: "停止生成" });
  await expect(stopButton).toBeVisible();
  await stopButton.click();

  await expect(page.getByRole("button", { name: "发送消息" })).toBeVisible();
  await expect(page.getByText("连接意外中断，请重试")).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByText("立即停止").first()).toBeVisible();
  await expect(page.getByText("连接意外中断，请重试")).toHaveCount(0);
});
