import type { ChatStreamEvent } from "../types";

const KNOWN_TYPES = new Set([
  "title",
  "reasoning",
  "sources",
  "notice",
  "content",
  "done",
  "stopped",
  "error",
]);

export interface SSEParser {
  feed(chunk: Uint8Array): void;
  flush(): void;
}

export function createSSEParser(onEvent: (event: ChatStreamEvent) => void): SSEParser {
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  function processBlock(block: string) {
    const dataLines: string[] = [];
    for (const rawLine of block.split("\n")) {
      const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
      if (!line.startsWith("data:")) continue;
      let value = line.slice(5);
      if (value.startsWith(" ")) value = value.slice(1);
      dataLines.push(value);
    }
    if (dataLines.length === 0) return;
    try {
      const parsed = JSON.parse(dataLines.join("\n")) as { type?: unknown };
      if (
        parsed &&
        typeof parsed === "object" &&
        typeof parsed.type === "string" &&
        KNOWN_TYPES.has(parsed.type)
      ) {
        onEvent(parsed as ChatStreamEvent);
      }
    } catch {
      // Ignore malformed or partial events.
    }
  }

  function drain(final: boolean) {
    let index = buffer.indexOf("\n\n");
    while (index !== -1) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      if (block.trim()) processBlock(block);
      index = buffer.indexOf("\n\n");
    }
    if (final && buffer.trim()) {
      processBlock(buffer);
      buffer = "";
    }
  }

  return {
    feed(chunk: Uint8Array) {
      buffer += decoder.decode(chunk, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");
      drain(false);
    },
    flush() {
      buffer += decoder.decode();
      buffer = buffer.replace(/\r\n/g, "\n");
      drain(true);
    },
  };
}
