// Shared by the chat widget and the page callouts that open it.

/** What buyers pay for (api/_lib/chat/pick.ts): the breakdown, with a lean included. Shown for
 *  props too, whose lines come from saved files, so don't call the data or lines "real-time" here. */
export const BREAKDOWN_COPY =
  "An organized breakdown of the matchup: where each team has the edge, key stats with league ranks, recent form, the risks, and an EV check of the odds on both sides. Max Evee writes it after you order, with a web search for the latest injuries, news, weather and line. A betting lean is included.";

export const OPEN_CHAT_EVENT = "jkb:open-chat";

/** The full-page chat (src/pages/MaxEvee.tsx). */
export const MAX_EVEE_PATH = "/max-evee";

export type OpenChatDetail = { gameId: string };

/** Opens the chat on a game's market choices. */
export function openAnalystChat(gameId: string): void {
  window.dispatchEvent(new CustomEvent<OpenChatDetail>(OPEN_CHAT_EVENT, { detail: { gameId } }));
}
