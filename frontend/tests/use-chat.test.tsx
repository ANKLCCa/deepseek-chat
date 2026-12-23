import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import * as chatApi from "../src/api/chat";
import * as convApi from "../src/api/conversations";
import { useChat } from "../src/hooks/useChat";
import type { ConversationDetail } from "../src/types";

vi.mock("../src/api/chat", () => ({ streamChat: vi.fn(), cancelStream: vi.fn() }));
vi.mock("../src/api/conversations", () => ({ getConversation: vi.fn() }));

const mockedChat = vi.mocked(chatApi);
const mockedConv = vi.mocked(convApi);
const sendOptions = { model: "flash" as const, thinking: false, webSearch: false };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function detail(id: number): ConversationDetail {
  return {
    id,
    title: "会话",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    messages: [],
  };
}

function makeOptions(conversationId: number | null) {
  return {
    conversationId,
    onCreateConversation: vi.fn(),
    onConversationCreated: vi.fn(),
    onTitleUpdated: vi.fn(),
    onTurnFinished: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("历史消息加载期间拒绝发送，加载完成后再发送", async () => {
  const pending = deferred<ConversationDetail>();
  mockedConv.getConversation.mockReturnValue(pending.promise);
  mockedChat.streamChat.mockResolvedValue(undefined);
  const options = makeOptions(5);
  const { result } = renderHook(() => useChat(options));

  expect(result.current.loadingHistory).toBe(true);
  expect(result.current.historyReady).toBe(false);

  await act(async () => {
    await result.current.sendMessage("加载中发送", sendOptions);
  });
  expect(mockedChat.streamChat).not.toHaveBeenCalled();
  expect(result.current.messages).toEqual([]);

  await act(async () => {
    pending.resolve(detail(5));
  });
  await waitFor(() => expect(result.current.historyReady).toBe(true));
  expect(result.current.loadingHistory).toBe(false);

  await act(async () => {
    await result.current.sendMessage("加载后发送", sendOptions);
  });
  expect(mockedChat.streamChat).toHaveBeenCalledTimes(1);
});

test("旧流的 AbortError 不会污染切换回同一会话后的新流", async () => {
  mockedConv.getConversation.mockImplementation(async (id: number) => detail(id));
  const cancel = deferred<{ cancelled: boolean }>();
  mockedChat.cancelStream.mockReturnValue(cancel.promise);
  let handlersRef: chatApi.ChatStreamHandlers | null = null;

  mockedChat.streamChat
    .mockImplementationOnce((_id, _payload, handlers) => {
      return new Promise<void>((_resolve, reject) => {
        handlers.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    })
    .mockImplementationOnce((_id, _payload, handlers) => {
      handlersRef = handlers;
      return new Promise<void>(() => {});
    });

  const options = makeOptions(5);
  const { result, rerender } = renderHook(
    ({ id }: { id: number }) => useChat({ ...options, conversationId: id }),
    { initialProps: { id: 5 } },
  );
  await waitFor(() => expect(result.current.historyReady).toBe(true));

  act(() => {
    void result.current.sendMessage("旧问题", sendOptions);
  });
  await waitFor(() => expect(mockedChat.streamChat).toHaveBeenCalledTimes(1));

  rerender({ id: 6 });
  await waitFor(() => expect(result.current.historyReady).toBe(true));
  rerender({ id: 5 });
  await waitFor(() => expect(result.current.historyReady).toBe(true));

  act(() => {
    void result.current.sendMessage("新问题", sendOptions);
  });
  await waitFor(() => expect(mockedChat.streamChat).toHaveBeenCalledTimes(2));
  expect(result.current.isStreaming).toBe(true);

  await act(async () => {
    cancel.resolve({ cancelled: true });
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(result.current.isStreaming).toBe(true);
  const assistant = result.current.messages.filter((message) => message.role === "assistant").pop();
  expect(assistant?.content).toBe("");
  expect(assistant?.status).toBe("completed");

  expect(handlersRef).not.toBeNull();
  act(() => {
    handlersRef!.onEvent({ type: "content", text: "新回答" });
  });
  expect(result.current.messages.at(-1)?.content).toBe("新回答");
});
