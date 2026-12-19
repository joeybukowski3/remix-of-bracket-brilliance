// Chat logging and per-visitor rate limiting.
// Tables come from supabase/migrations/20261219_chat_logging.sql (service role only, RLS deny-all).
// Logging is best-effort: if Supabase is unconfigured or the tables are missing, chat still works.

import { supabaseAdminFetch } from "../supabase.js";

export const FREE_MESSAGES_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

// Per-instance fallback; the Supabase count is authoritative when available.
const memoryHits = new Map<string, number[]>();

export function recordMemoryHit(visitorId: string, now: number): number {
  const hits = (memoryHits.get(visitorId) ?? []).filter((t) => now - t < HOUR_MS);
  hits.push(now);
  memoryHits.set(visitorId, hits);
  if (memoryHits.size > 5000) memoryHits.clear();
  return hits.length;
}

async function countRecentUserMessages(visitorId: string, now: number): Promise<number | null> {
  try {
    const since = new Date(now - HOUR_MS).toISOString();
    const response = await supabaseAdminFetch(
      `/rest/v1/chat_messages?select=id&visitor_id=eq.${visitorId}&role=eq.user&created_at=gte.${encodeURIComponent(since)}`,
      { method: "HEAD", headers: { Prefer: "count=exact" } },
    );
    if (!response.ok) return null;
    const range = response.headers.get("content-range");
    const total = range ? Number(range.split("/")[1]) : Number.NaN;
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

/** True when the visitor has used up the free hourly allowance. */
export async function isRateLimited(visitorId: string, now: number): Promise<boolean> {
  const memoryCount = recordMemoryHit(visitorId, now);
  const dbCount = await countRecentUserMessages(visitorId, now);
  // dbCount excludes the message being sent now.
  return Math.max(memoryCount, (dbCount ?? 0) + 1) > FREE_MESSAGES_PER_HOUR;
}

export type LoggedMessage = {
  conversationId: string;
  visitorId: string;
  role: "user" | "assistant" | "event";
  content: string;
  payload?: unknown;
  pagePath?: string | null;
};

export async function logConversationAndMessages(
  conversation: { id: string; visitorId: string; pagePath: string | null; userAgent: string | null },
  messages: LoggedMessage[],
): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    const upsert = await supabaseAdminFetch("/rest/v1/chat_conversations?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        id: conversation.id,
        visitor_id: conversation.visitorId,
        last_page_path: conversation.pagePath,
        user_agent: conversation.userAgent?.slice(0, 300) ?? null,
        updated_at: nowIso,
      }),
    });
    if (!upsert.ok) {
      console.error(`[chat/store] conversation upsert HTTP ${upsert.status}`);
      return;
    }
    const insert = await supabaseAdminFetch("/rest/v1/chat_messages", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(
        messages.map((m) => ({
          conversation_id: m.conversationId,
          visitor_id: m.visitorId,
          role: m.role,
          content: m.content.slice(0, 4000),
          payload: m.payload ?? null,
          page_path: m.pagePath ?? null,
        })),
      ),
    });
    if (!insert.ok) console.error(`[chat/store] message insert HTTP ${insert.status}`);
  } catch (error) {
    console.error("[chat/store] logging skipped:", error instanceof Error ? error.message : error);
  }
}
