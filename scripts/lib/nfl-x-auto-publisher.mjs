/**
 * Publishes at most one automatic NFL post per run. Collaborators are injected
 * so tests never touch X, git or the clock.
 *
 * One-post guarantee: a claim is pushed to the state branch before X is called.
 * If X clearly rejects the post, the claim becomes "failed" and a later run may
 * retry. If the outcome is unknown (timeout, crash), the claim stays and blocks
 * the slot: a missed post is better than a duplicate.
 */
import { etDate, selectAutoPost } from "./nfl-x-daily-posts.mjs";
import { QUEUE_SLOTS, selectQueuedPost, validateQueue } from "./nfl-x-queue.mjs";
import { verifyExpectedXAccount } from "./mlb-x-post-client.mjs";

export const NFL_X_SLOTS = Object.freeze(["nfl-pick", "nfl-daily"]);
const URL_LIKE = /https?:\/\/|\b[a-z0-9-]+\.(?:com|net|org|ai|io)\b/i;

/** Hard stop on wording that must never be posted automatically. */
export function assertSafeToPost(text) {
  if (URL_LIKE.test(text)) throw new Error("Automatic posts must not contain a link: X charges more for them.");
  if (/guarantee|\block\b|can't lose|win rate|\bROI\b|trained by|industry professional|season(?:ed)? expert/i.test(text)) {
    throw new Error("Automatic post contains a claim that is not allowed.");
  }
}

export async function publishNextNflPost({ data, queue = null, now, live, store, createClient, expectedUsername, imageExists, drawCard, log = () => {} }) {
  const slateDate = etDate(now);
  const synced = store.sync();
  if (live && !synced?.syncedRemote) throw new Error("Could not read earlier receipts, so nothing was posted.");
  // A day with a hand-written queue uses only the queue; otherwise the automatic posts run.
  const receipts = Object.fromEntries((queue ? QUEUE_SLOTS : NFL_X_SLOTS).map((product) => [product, store.readCanonicalReceipt({ slateDate, product })]));
  const posted = new Set(Object.keys(receipts).filter((product) => receipts[product] && receipts[product].status !== "failed"));

  const due = queue
    ? selectQueuedPost({ posts: validateQueue(queue, slateDate), receipts, now, matchups: data.matchups, market: data.market, log })
    : selectAutoPost({ now, ...data }, posted);
  if (!due?.post) return { outcome: "NOTHING_DUE", posted: [...posted] };
  const { slot, post } = due;
  assertSafeToPost(post.text);
  if (!live) return { outcome: "DRY_RUN", slot, post };

  const client = createClient();
  const account = await verifyExpectedXAccount({ client, expectedUsername, log });
  if (!account.ok) throw new Error(`X account check failed: ${account.reason}`);

  const write = (fields) =>
    store.writeCanonicalReceipt({ slateDate, product: slot, receipt: { product: slot, slateDate, kind: post.kind, text: post.text, ...fields } });

  // Drawn before the claim, so a slow or broken browser cannot leave a slot stuck.
  let picture = post.image && imageExists(post.image) ? post.image : null;
  if (post.card) {
    try {
      picture = await drawCard(post.card);
    } catch (error) {
      log(`Could not draw the picture, using the plain matchup image if there is one: ${error?.message ?? error}`);
    }
  }

  const claim = write({ status: "posting", claimedAt: new Date(now).toISOString() });
  if (!claim.pushed) throw new Error(`Could not record the ${slot} claim, so nothing was posted.`);

  let mediaIds = [];
  if (picture) {
    try {
      mediaIds = [String(await client.v1.uploadMedia(picture, { mimeType: "image/png" }))];
    } catch (error) {
      log(`Image upload failed, posting text only: ${error?.message ?? error}`);
    }
  }

  let postId;
  try {
    const response = await client.v2.tweet(post.text, mediaIds.length ? { media: { media_ids: mediaIds } } : {});
    postId = String(response?.data?.id ?? "").trim();
    if (!postId) throw new Error("X did not return a post ID.");
  } catch (error) {
    // A 4xx from X is a definite "not posted"; anything else might have gone through.
    if (error?.code >= 400 && error.code < 500) write({ status: "failed", reason: `X HTTP ${error.code}` });
    throw error;
  }

  const receipt = write({ status: "posted", postId, postedAt: new Date(now).toISOString() });
  if (!receipt.pushed) log("Posted, but the final receipt was not saved. The earlier claim still blocks a duplicate.");
  return { outcome: "POSTED", slot, post, postId };
}
