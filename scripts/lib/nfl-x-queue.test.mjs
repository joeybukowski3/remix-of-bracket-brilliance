/** Run via: node --test scripts/lib/nfl-x-queue.test.mjs */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { publishNextNflPost } from "./nfl-x-auto-publisher.mjs";
import { validateQueue } from "./nfl-x-queue.mjs";

const day = "2026-12-24";
const et = (time) => Date.parse(`${day}T${time}-05:00`);
const post = (id, at, until, extra = {}) => ({ id, at: `${day}T${at}-05:00`, until: `${day}T${until}-05:00`, text: `Post ${id}`, ...extra });
const market = (total) => ({ _meta: { generatedAt: `${day}T12:00:00Z` }, currentMarket: { THU: { spread: { home: 7 }, total } } });
const data = { matchups: [{ gameId: "THU", kickoff: `${day}T20:15-05:00` }], market: market(36.5) };

function harness(posts) {
  const receipts = {};
  const tweets = [];
  const run = (time, overrides = {}) =>
    publishNextNflPost({
      data,
      queue: { posts },
      now: et(time),
      live: true,
      store: {
        sync: () => ({ syncedRemote: true }),
        readCanonicalReceipt: ({ product }) => receipts[product] ?? null,
        writeCanonicalReceipt: ({ product, receipt }) => { receipts[product] = receipt; return { pushed: true }; },
      },
      createClient: () => ({
        v1: { verifyCredentials: async () => ({ screen_name: "_joeknowsball_" }), uploadMedia: async () => "m1" },
        v2: { tweet: async (text) => { tweets.push(text); return { data: { id: String(tweets.length) } }; } },
      }),
      expectedUsername: "_joeknowsball_",
      imageExists: () => true,
      drawCard: async () => Buffer.from("png"),
      ...overrides,
    });
  return { run, tweets };
}

describe("queued posts", () => {
  it("posts each one once, at its time and well apart", async () => {
    const { run, tweets } = harness([post(1, "10:30", "14:00"), post(2, "11:00", "15:00")]);
    for (const time of ["10:25", "10:30", "10:35", "11:05", "11:50", "11:55", "14:30"]) await run(time);
    assert.deepEqual(tweets, ["Post 1", "Post 2"]);
  });

  it("drops a post that is late, past kickoff, or quotes a line that moved", async () => {
    const total = { lines: [{ gameId: "THU", total: 36.5 }] };
    const outcome = async (p, time, overrides) => (await harness([p]).run(time, overrides)).outcome;
    assert.equal(await outcome(post(1, "10:30", "12:00", total), "10:30"), "POSTED");
    assert.equal(await outcome(post(1, "10:30", "12:00"), "12:00"), "NOTHING_DUE");
    assert.equal(await outcome(post(1, "19:00", "22:00", { lines: [{ gameId: "THU" }] }), "20:15"), "NOTHING_DUE");
    assert.equal(await outcome(post(1, "10:30", "12:00", total), "10:30", { data: { ...data, market: market(37) } }), "NOTHING_DUE");
    assert.equal(await outcome(post(1, "10:30", "12:00", { lines: [{ gameId: "THU", homeSpread: 6.5 }] }), "10:30"), "NOTHING_DUE");
  });

  it("uses only the queue on a day that has one, even an empty one", async () => {
    assert.equal((await harness([]).run("12:10")).outcome, "NOTHING_DUE");
  });

  it("rejects a bad file", async () => {
    const bad = [
      [post(5, "10:30", "12:00")],
      [post(1, "10:30", "12:00"), post(1, "13:00", "14:00")],
      [post(1, "12:00", "10:30")],
      [{ ...post(1, "10:30", "12:00"), at: "2026-12-25T10:30-05:00", until: "2026-12-25T12:00-05:00" }],
      [post(1, "10:30", "12:00", { text: "x".repeat(281) })],
      [post(1, "10:30", "12:00", { text: "Ask our AI" })],
    ];
    for (const posts of bad) assert.throws(() => validateQueue({ posts }, day));
    await assert.rejects(harness([post(1, "10:30", "12:00", { text: "See joeknowsball.com" })]).run("10:30"), /link/);
  });
});
