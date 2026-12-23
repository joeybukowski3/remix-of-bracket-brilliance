import { useSyncExternalStore } from "react";

// A page can host the chat full size by rendering <div ref={setChatSlot} />. The one ChatWidget
// (src/App.tsx) then draws itself there instead of floating, so the conversation survives page changes.
let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

export function setChatSlot(element: HTMLElement | null): void {
  slot = element;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** The element the current page gives the chat, or null when the chat should float. */
export function useChatSlot(): HTMLElement | null {
  return useSyncExternalStore(subscribe, () => slot, () => null);
}
