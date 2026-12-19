// POST /api/chat/message -- free chat turn for the on-site betting analyst (Part A).
// Actions:
//   message: free text -> intent (cheap model or keyword fallback) -> deterministic resolution
//   select:  a choice button's hint -> deterministic resolution (no model)
//   confirm: the confirmation card's hint -> re-validated and frozen (checkout arrives in Part B)

import { extractIntent } from "../_lib/chat/intent.js";
import { loadChatData } from "../_lib/chat/data.js";
import { resolveIntent, resolveSelection } from "../_lib/chat/resolve.js";
import { isRateLimited, isUuid, logConversationAndMessages, type LoggedMessage } from "../_lib/chat/store.js";
import type { ChatMarket, PropStat, RequestHint, ResolveResult } from "../_lib/chat/types.js";

const MAX_MESSAGE_CHARS = 500;
const GREETING =
  "I can give you an expert betting analysis of any NFL game, side, total or player prop. " +
  'Try "What side do you like in the Dallas game?" or "Sam Darnold passing yards".';

const MARKETS: ChatMarket[] = ["spread", "total", "moneyline", "prop"];
const STATS: PropStat[] = ["passingYards", "rushingYards", "receivingYards", "anytimeTd"];

export function parseHint(input: unknown): RequestHint | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (typeof o.gameId !== "string" || !/^\d{4}_\d{2}_[A-Z]{2,3}_[A-Z]{2,3}$/.test(o.gameId)) return null;
  if (!MARKETS.includes(o.market as ChatMarket)) return null;
  const hint: RequestHint = { gameId: o.gameId, market: o.market as ChatMarket };
  if (typeof o.playerId === "string" && o.playerId.length <= 40) hint.playerId = o.playerId;
  if (STATS.includes(o.propStat as PropStat)) hint.propStat = o.propStat as PropStat;
  if (o.pickMarket === true) hint.pickMarket = true;
  return hint;
}

type Reply = ResolveResult | { kind: "confirmed"; text: string; request: unknown } | { kind: "info"; text: string };

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const { visitorId, conversationId } = body;
  if (!isUuid(visitorId) || !isUuid(conversationId)) return json({ error: "Missing visitor or conversation id" }, 400);
  const action = body.action === "select" || body.action === "confirm" ? body.action : "message";
  const pagePath = typeof body.pagePath === "string" ? body.pagePath.slice(0, 200) : null;
  const now = Date.now();

  if (await isRateLimited(visitorId, now)) {
    return json(
      { reply: { kind: "info", text: "You've hit the free chat limit for now. Try again in a little while." }, rateLimited: true },
      429,
    );
  }

  const origin = new URL(request.url).origin;
  const logged: LoggedMessage[] = [];
  let reply: Reply;

  try {
    const data = await loadChatData(origin, now);

    if (action === "message") {
      const message = typeof body.message === "string" ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : "";
      if (!message) return json({ error: "Empty message" }, 400);
      logged.push({ conversationId, visitorId, role: "user", content: message, pagePath });
      const { intent, source } = await extractIntent(message, data);
      reply = intent.offTopic ? { kind: "info", text: GREETING } : resolveIntent(intent, data, { pagePath, now });
      logged.push({ conversationId, visitorId, role: "assistant", content: reply.text, payload: { reply, intent, intentSource: source }, pagePath });
    } else {
      const hint = parseHint(body.hint);
      if (!hint) return json({ error: "Invalid selection" }, 400);
      logged.push({ conversationId, visitorId, role: "event", content: action, payload: { hint }, pagePath });
      const resolved = resolveSelection(hint, data, now);
      reply =
        action === "confirm" && resolved.kind === "confirm"
          ? {
              kind: "confirmed",
              text: `Locked in: ${resolved.request.awayTeam} @ ${resolved.request.homeTeam} — ${resolved.request.lineLabel}. Paid analysis checkout is coming in the next update, so you have not been charged.`,
              request: resolved.request,
            }
          : resolved;
      logged.push({ conversationId, visitorId, role: "assistant", content: reply.text, payload: { reply }, pagePath });
    }
  } catch (error) {
    console.error("[api/chat/message]", error instanceof Error ? error.message : error);
    reply = { kind: "info", text: "I couldn't load today's lines just now. Please try again in a minute." };
  }

  await logConversationAndMessages(
    { id: conversationId, visitorId, pagePath, userAgent: request.headers.get("user-agent") },
    logged,
  );
  return json({ reply });
}
