// Shared by the chat widget and the page callouts that open it.

/** What a paid pick really does at order time (api/_lib/chat/pick.ts). Lines shown before
 *  checkout come from stored files, so never call them "live" or "real-time" here. */
export const FRESH_PICK_COPY =
  "Written after you order, not pulled from a list. The Sharp searches the web for the latest injuries, news, weather and line, then gives you the number where you should pass.";

export const OPEN_CHAT_EVENT = "jkb:open-chat";

/** Opens the chat on a game's market choices. */
export function openAnalystChat(gameId: string): void {
  window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: { gameId } }));
}
