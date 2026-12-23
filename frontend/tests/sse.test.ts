import { expect, test } from "vitest";
import { createSSEParser } from "../src/lib/sse";
import type { ChatStreamEvent } from "../src/types";

const encoder = new TextEncoder();

function bytes(value: string): Uint8Array {
  return encoder.encode(value);
}

test("事件跨块切分只回调一次", () => {
  const events: ChatStreamEvent[] = [];
  const parser = createSSEParser((event) => events.push(event));
  const raw = bytes('data: {"type":"content","text":"hi"}\n\n');
  parser.feed(raw.slice(0, 12));
  parser.feed(raw.slice(12));
  parser.flush();
  expect(events).toEqual([{ type: "content", text: "hi" }]);
});

test("支持 CRLF 分隔与多行 data", () => {
  const events: ChatStreamEvent[] = [];
  const parser = createSSEParser((event) => events.push(event));
  parser.feed(bytes('data: {"type":"content",\r\ndata: "text":"多行"}\r\n\r\n'));
  expect(events).toEqual([{ type: "content", text: "多行" }]);
});

test("未知事件与非法 JSON 被忽略且不抛错", () => {
  const events: ChatStreamEvent[] = [];
  const parser = createSSEParser((event) => events.push(event));
  parser.feed(
    bytes(
      'data: {"type":"unknown","x":1}\n\ndata: not-json\n\ndata: {"type":"done","message_id":7}\n\n',
    ),
  );
  expect(events).toEqual([{ type: "done", message_id: 7 }]);
});

test("末尾无空行的事件在 flush 后解析，截断尾块不抛错", () => {
  const events: ChatStreamEvent[] = [];
  const parser = createSSEParser((event) => events.push(event));
  parser.feed(bytes('data: {"type":"done","message_id":9}'));
  expect(events).toEqual([]);
  parser.flush();
  expect(events).toEqual([{ type: "done", message_id: 9 }]);

  const parser2 = createSSEParser((event) => events.push(event));
  parser2.feed(bytes('data: {"type":"content","text":"截'));
  expect(() => parser2.flush()).not.toThrow();
});

test("UTF-8 中文被切在字节中间时仍正确解码", () => {
  const events: ChatStreamEvent[] = [];
  const parser = createSSEParser((event) => events.push(event));
  const raw = bytes('data: {"type":"content","text":"你好"}\n\n');
  const firstChineseByte = raw.indexOf(0xe4);
  expect(firstChineseByte).toBeGreaterThan(0);
  parser.feed(raw.slice(0, firstChineseByte + 1));
  parser.feed(raw.slice(firstChineseByte + 1));
  parser.flush();
  expect(events).toEqual([{ type: "content", text: "你好" }]);
});
