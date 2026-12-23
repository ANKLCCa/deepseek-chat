import type { KeyboardEvent as ReactKeyboardEvent } from "react";

export function isImeComposing(event: ReactKeyboardEvent): boolean {
  const native = event.nativeEvent as unknown as { isComposing?: boolean; keyCode?: number };
  return Boolean(native.isComposing || native.keyCode === 229);
}
