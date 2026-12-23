/**
 * The day's hand-written NFL posts. Pure: callers pass the parsed queue file.
 *
 * nfl-x-queue/YYYY-MM-DD.json on the claude/nfl-x-queue branch:
 *   { "posts": [{ "id": 1, "at": "2026-12-24T10:30-05:00", "until": "2026-12-24T13:00-05:00",
 *                 "text": "...", "card": {...}, "lines": [{ "gameId": "2026_16_HOU_PHI", "total": 36.5, "homeSpread": 7 }] }] }
 *
 * `until` is when the post is stale. `lines` lists each game the post is about and any number
 * it quotes: the post is dropped at kickoff, or if the number is no longer the current one.
 * `card` (nfl-x-card.mjs) is optional.
 */
import { etDate } from "./nfl-x-daily-posts.mjs";
import { weightedLength, X_CHARACTER_LIMIT } from "./mlb-x-caption-budget.mjs";

export const QUEUE_BRANCH = "claude/nfl-x-queue";
export const QUEUE_SLOTS = Object.freeze(["nfl-queue-1", "nfl-queue-2", "nfl-queue-3", "nfl-queue-4"]);
export const queuePathFor = (date) => `nfl-x-queue/${date}.json`;
export const queueSlot = (post) => `nfl-queue-${post.id}`;

const MIN_GAP_MS = 75 * 60_000;
const MAX_LINE_AGE_MS = 36 * 3_600_000;

/** Throws on anything wrong, so a bad file posts nothing. */
export function validateQueue(queue, date) {
  const posts = queue?.posts;
  if (!Array.isArray(posts)) throw new Error("The queue file has no posts list.");
  const seen = new Set();
  for (const post of posts) {
    const fail = (why) => { throw new Error(`Queued post ${post?.id}: ${why}`); };
    if (!QUEUE_SLOTS.includes(queueSlot(post ?? {})) || seen.has(post.id)) fail("id must be 1 to 4 and used once.");
    seen.add(post.id);
    const at = Date.parse(post.at);
    if (!/[+-]\d\d:\d\d$/.test(post.at) || !Number.isFinite(at) || etDate(at) !== date) fail(`"at" must be on ${date} and include the UTC offset.`);
    if (!(Date.parse(post.until) > at)) fail('"until" must be after "at".');
    if (typeof post.text !== "string" || !post.text.trim()) fail("no text.");
    if (weightedLength(post.text) > X_CHARACTER_LIMIT) fail("too long.");
    if (/\bAI\b|#\w|\u2014/.test(post.text)) fail("mentions AI, or uses a hashtag or a long dash.");
  }
  return [...posts].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Why a post should no longer go out, or null. */
export function staleReason(post, { now, matchups, market }) {
  if (now >= Date.parse(post.until)) return "its time window has passed";
  for (const line of post.lines ?? []) {
    const game = matchups.find((g) => g.gameId === line.gameId);
    if (!game) return `${line.gameId} is not on the schedule`;
    if (now >= Date.parse(game.kickoff)) return `${line.gameId} has kicked off`;
    if (line.total == null && line.homeSpread == null) continue;
    if (!(now - Date.parse(market?._meta?.generatedAt) <= MAX_LINE_AGE_MS)) return "the betting lines are too old to check";
    const current = market.currentMarket?.[line.gameId];
    if (line.total != null && current?.total !== line.total) return `the total is now ${current?.total}`;
    if (line.homeSpread != null && current?.spread?.home !== line.homeSpread) return `the home spread is now ${current?.spread?.home}`;
  }
  return null;
}

/** The queued post due now, if any. `receipts` maps a slot to its saved receipt. */
export function selectQueuedPost({ posts, receipts, now, matchups, market, log = () => {} }) {
  const used = (post) => receipts[queueSlot(post)] && receipts[queueSlot(post)].status !== "failed";
  const lastPosted = Math.max(0, ...Object.values(receipts).map((r) => Date.parse(r?.postedAt ?? r?.claimedAt ?? "") || 0));
  if (now - lastPosted < MIN_GAP_MS) return null;
  for (const post of posts) {
    if (used(post) || now < Date.parse(post.at)) continue;
    const reason = staleReason(post, { now, matchups, market });
    if (!reason) return { slot: queueSlot(post), post: { kind: "queued", ...post } };
    log(`Skipping queued post ${post.id}: ${reason}.`);
  }
  return null;
}
