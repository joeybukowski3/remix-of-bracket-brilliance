/**
 * x-articles.test.mjs
 * Run via: node --test scripts/lib/x-articles.test.mjs
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { articlePictures, articleRequest, publishNextArticle, validateArticles } from "./x-articles.mjs";

const now = Date.parse("2027-01-01T09:00:00-05:00");
const item = { id: 1, at: "2027-01-01T08:00-05:00", until: "2027-01-01T11:45-05:00", dir: "nfl-x-queue/articles/a-b" };
const article = { title: "A vs. B", cover: "cover.png", blocks: [
  { type: "header-one", text: "Edges" },
  { image: "one.png" },
  { type: "unstyled", text: "Big edge at site", bold: [[0, 3]], links: [[12, 4, "https://example.com"]] },
] };

function setup({ receipt = null, post = async (path) => ({ data: path === "articles/draft" ? { id: "9" } : { post_id: "77" } }) } = {}) {
  const calls = [];
  const receipts = [];
  return {
    calls,
    receipts,
    args: {
      articles: [item], now, live: true, expectedUsername: "jkb",
      store: { sync: () => ({ syncedRemote: true }), readCanonicalReceipt: () => receipt, writeCanonicalReceipt: ({ receipt: r }) => { receipts.push(r); return { pushed: true }; } },
      readFile: (path) => Buffer.from(path.endsWith(".json") ? JSON.stringify(article) : path),
      createClient: () => ({
        v1: { verifyCredentials: async () => ({ screen_name: "jkb" }), uploadMedia: async (data) => { calls.push("upload"); return `m-${data.toString().split("/").pop()}`; } },
        v2: { post: async (path, body) => { calls.push(path); return post(path, body); } },
      }),
    },
  };
}

describe("X Articles", () => {
  it("builds the request X documents", () => {
    assert.deepEqual(articlePictures(article), ["cover.png", "one.png"]);
    assert.deepEqual(articleRequest(article, { "cover.png": "1", "one.png": "2" }), {
      title: "A vs. B",
      cover_media: { media_category: "tweet_image", media_id: "1" },
      content_state: {
        blocks: [
          { type: "header-one", text: "Edges" },
          { type: "atomic", text: " ", entity_ranges: [{ key: 0, offset: 0, length: 1 }] },
          { type: "unstyled", text: "Big edge at site", inline_style_ranges: [{ offset: 0, length: 3, style: "bold" }], entity_ranges: [{ key: 1, offset: 12, length: 4 }] },
        ],
        entities: [
          { key: "0", value: { type: "image", mutability: "immutable", data: { media_items: [{ media_category: "tweet_image", media_id: "2" }] } } },
          { key: "1", value: { type: "link", mutability: "mutable", data: { url: "https://example.com" } } },
        ],
      },
    });
  });

  it("rejects bad queue entries and bad articles", () => {
    assert.throws(() => validateArticles([item, item], "2027-01-01"), /used once/);
    assert.throws(() => validateArticles([{ ...item, dir: "../x" }], "2027-01-01"), /dir/);
    assert.throws(() => validateArticles([item], "2027-01-02"), /must be on/);
    assert.throws(() => articlePictures({ title: "x", blocks: [{ type: "header-three", text: "x" }] }), /Bad article block/);
    assert.throws(() => articlePictures({ title: "x", blocks: [{ type: "unstyled", text: "abc", bold: [[1, 9]] }] }), /range/);
  });

  it("claims, uploads every picture, drafts, publishes and saves the post ID", async () => {
    const s = setup();
    assert.equal((await publishNextArticle(s.args)).postId, "77");
    assert.deepEqual(s.calls, ["upload", "upload", "articles/draft", "articles/9/publish"]);
    assert.deepEqual(s.receipts.map((r) => r.status), ["posting", "posted"]);
  });

  it("never tries an id twice, or outside its time window", async () => {
    for (const change of [{ receipt: { status: "failed" } }, { receipt: { status: "posting" } }]) {
      assert.equal((await publishNextArticle(setup(change).args)).outcome, "NOTHING_DUE");
    }
    for (const time of ["2027-01-01T07:59:00-05:00", "2027-01-01T11:45:00-05:00"]) {
      assert.equal((await publishNextArticle({ ...setup().args, now: Date.parse(time) })).outcome, "NOTHING_DUE");
    }
  });

  it("does not publish when the draft is refused, and keeps the claim when the publish outcome is unknown", async () => {
    const refused = setup({ post: async () => { throw Object.assign(new Error("forbidden"), { code: 403 }); } });
    await assert.rejects(publishNextArticle(refused.args), /was not published/);
    assert.deepEqual(refused.receipts.map((r) => r.status), ["posting", "failed"]);
    const unknown = setup({ post: async (path) => { if (path === "articles/draft") return { data: { id: "9" } }; throw new Error("timeout"); } });
    await assert.rejects(publishNextArticle(unknown.args), /publish step failed/);
    assert.deepEqual(unknown.receipts.map((r) => r.status), ["posting"]);
  });

  it("touches nothing in a dry run", async () => {
    const s = setup();
    assert.equal((await publishNextArticle({ ...s.args, live: false })).outcome, "DRY_RUN");
    assert.deepEqual([s.calls, s.receipts], [[], []]);
  });
});
