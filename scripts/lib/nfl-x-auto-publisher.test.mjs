/**
 * nfl-x-auto-publisher.test.mjs
 * Run via: node --test scripts/lib/nfl-x-auto-publisher.test.mjs
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import { assertSafeToPost, publishNextNflPost } from "./nfl-x-auto-publisher.mjs";
import { cardHtml } from "./nfl-x-card.mjs";
import { selectAutoPost } from "./nfl-x-daily-posts.mjs";

const et = (iso) => Date.parse(`${iso}:00-05:00`);
const teams = [["hou", "Texans"], ["phi", "Eagles"], ["ne", "Patriots"], ["nyj", "Jets"]].map(([abbr, shortName]) => ({ abbr, shortName, primaryColor: "#004c54" }));
const team = (passOff, rushOff, passDef, rushDef) => ({ metrics: {
  "off.pointsPerGame": [24.1, passOff], "def.pointsAllowedPerGame": [20.2, passDef],
  "off.passYardsPerGame": [267.6, passOff], "def.opponentPassYardsPerGame": [243.9, passDef],
  "off.rushYardsPerGame": [101.3, rushOff], "def.opponentRushYardsPerGame": [132.2, rushDef],
} });
const game = (gameId, away, home, kickoff) => ({ gameId, week: 16, away, home, gameSlug: `${away}-at-${home}`, kickoff: new Date(et(kickoff)).toISOString() });
const data = {
  season: 2026,
  teams,
  matchups: [game("THU", "hou", "phi", "2026-12-24T20:15"), game("SUN", "ne", "nyj", "2026-12-27T13:00")],
  handicaps: { THU: { handicapV2: { claude: { verdict: "LEAN", preferredSide: "home", preferredTeam: "phi", preferredLine: 7, coverProbabilityPreferred: 57, fairSpread: { team: "hou", line: -4 } } } } },
  market: { _meta: { generatedAt: "2026-12-24T10:00:00Z" }, currentMarket: { THU: { spread: { home: 7, away: -7 } } } },
  teamStats: { _meta: { generatedAt: "2026-12-23T12:00:00Z" }, windows: { "season-current": { teams: { hou: team(10, 15, 12, 21), phi: team(24, 29, 27, 16), ne: team(8, 9, 10, 11), nyj: team(9, 10, 29, 10) } } } },
  yardsVsAverage: { generatedAt: "2026-12-23T12:00:00Z", rows: [{ team: "phi", samples: { last5: { wrRec: { gamesSampled: 5, deltaPct: 21, rankPct: 28 } } } }, { team: "ne", samples: { last5: { teRec: { gamesSampled: 5, deltaPct: 38, rankPct: 30 } } } }] },
};
const due = (when, posted = []) => selectAutoPost({ now: et(when), ...data }, new Set(posted));

describe("what is due when", () => {
  it("posts a stat at noon on a plain day and Max Evee on Tuesday and Saturday", () => {
    assert.equal(due("2026-12-22T10:50"), null);
    assert.equal(due("2026-12-22T12:10").post.kind, "assistant");
    assert.equal(due("2026-12-23T12:10").post.kind, "data");
    assert.equal(due("2026-12-26T12:10").post.kind, "fantasy");
    assert.equal(due("2026-12-23T12:10", ["nfl-daily"]), null);
  });

  it("holds the game-day pick until it is close to kickoff, and gives two posts that day", () => {
    assert.equal(due("2026-12-24T12:10").slot, "nfl-daily");
    const pick = due("2026-12-24T17:40", ["nfl-daily"]);
    assert.equal(pick.slot, "nfl-pick");
    assert.match(pick.post.text, /Eagles \+7/);
    assert.equal(due("2026-12-24T17:40", ["nfl-daily", "nfl-pick"]), null);
    assert.equal(due("2026-12-27T10:50").slot, "nfl-pick");
  });

  it("leads a Max Evee post with a real mismatch, and skips it when the ranks are close or old", () => {
    const { post } = due("2026-12-22T12:10");
    assert.match(post.text, /Texans offense: 268 pass yards a game \(10th\)\nEagles defense: 244 allowed \(27th\)/);
    assert.match(cardHtml(post.card), /Texans rank higher in 5 of 6/);
    const old = { ...data.teamStats, _meta: { generatedAt: "2026-12-10T12:00:00Z" } };
    assert.notEqual(selectAutoPost({ now: et("2026-12-22T12:10"), ...data, teamStats: old })?.post.kind, "assistant");
  });

  it("posts nothing once the schedule has no upcoming games", () => {
    assert.equal(due("2027-02-02T12:10"), null);
  });

  it("keeps every post for a full month short, link-free and within the allowed claims", () => {
    const longest = { ne: "Commanders", nyj: "Buccaneers" };
    const longNames = teams.map((t) => ({ ...t, shortName: longest[t.abbr] ?? t.shortName }));
    const freshStats = (now) => ({ generatedAt: new Date(now).toISOString() });
    for (let day = 0; day < 31; day += 1) {
      for (const hour of [10.9, 12.2, 17.7]) {
        const now = et("2026-12-01T00:00") + (day * 24 + hour) * 3_600_000;
        const kickoff = new Date(now + 2 * 3_600_000).toISOString();
        for (const posted of [[], ["nfl-pick"]]) {
          const post = selectAutoPost({ now, ...data, teams: longNames, teamStats: { ...data.teamStats, _meta: freshStats(now) }, yardsVsAverage: { ...data.yardsVsAverage, ...freshStats(now) }, matchups: [...data.matchups, { ...data.matchups[1], gameId: "X", kickoff }] }, new Set(posted))?.post;
          if (!post) continue;
          assert.ok(post.length <= 280);
          assertSafeToPost(post.text);
        }
      }
    }
  });
});

describe("assertSafeToPost", () => {
  it("rejects links and unsupported claims", () => {
    for (const text of ["See JoeKnowsBall.com", "https://x.test", "Guaranteed winner", "62% win rate", "Trained by seasoned experts", "Built with industry professionals"]) {
      assert.throws(() => assertSafeToPost(text), text);
    }
  });
});

function harness({ tweet, receipts = {}, upload = async () => "m1", syncedRemote = true } = {}) {
  const calls = { tweets: [], writes: [] };
  const run = (overrides = {}) =>
    publishNextNflPost({
      data,
      now: et("2026-12-24T17:40"),
      live: true,
      store: {
        sync: () => ({ syncedRemote }),
        readCanonicalReceipt: ({ product }) => receipts[product] ?? null,
        writeCanonicalReceipt: ({ product, receipt }) => {
          receipts[product] = receipt;
          calls.writes.push(receipt.status);
          return { pushed: true };
        },
      },
      createClient: () => ({
        v1: { verifyCredentials: async () => ({ screen_name: "_joeknowsball_" }), uploadMedia: upload },
        v2: { tweet: async (...args) => { calls.tweets.push(args); return tweet ? tweet() : { data: { id: "99" } }; } },
      }),
      expectedUsername: "_joeknowsball_",
      imageExists: () => true,
      drawCard: async () => Buffer.from("png"),
      ...overrides,
    });
  return { run, calls, receipts };
}

describe("publishing", () => {
  it("claims the slot before posting, then never posts it again", async () => {
    const { run, calls, receipts } = harness({ receipts: { "nfl-daily": { status: "posted" } } });
    assert.equal((await run()).outcome, "POSTED");
    assert.deepEqual(calls.writes, ["posting", "posted"]);
    assert.equal(receipts["nfl-pick"].postId, "99");
    assert.equal((await run()).outcome, "NOTHING_DUE");
    assert.equal(calls.tweets.length, 1);
  });

  it("retries after a clear rejection but not after an unknown outcome", async () => {
    const receipts = () => ({ "nfl-daily": { status: "posted" } });
    const rejected = harness({ receipts: receipts(), tweet: () => { throw Object.assign(new Error("no credits"), { code: 402 }); } });
    await assert.rejects(rejected.run());
    await assert.rejects(rejected.run());
    assert.equal(rejected.calls.tweets.length, 2);
    const timeout = harness({ receipts: receipts(), tweet: () => { throw new Error("socket hang up"); } });
    await assert.rejects(timeout.run());
    assert.equal((await timeout.run()).outcome, "NOTHING_DUE");
    assert.equal(timeout.calls.tweets.length, 1);
  });

  it("still posts the text when the image upload fails", async () => {
    const { run, calls } = harness({ upload: async () => { throw new Error("media down"); } });
    await run();
    assert.deepEqual(calls.tweets[0][1], {});
  });

  it("falls back to the plain matchup image when the picture cannot be drawn", async () => {
    const uploads = [];
    const { run } = harness({ upload: async (picture) => { uploads.push(picture); return "m1"; } });
    assert.equal((await run({ drawCard: async () => { throw new Error("no browser"); } })).outcome, "POSTED");
    assert.deepEqual(uploads, ["public/og/nfl/matchups/2026/week-16/hou-at-phi.png"]);
  });

  it("does not post when dry, on the wrong account, or when receipts cannot be read", async () => {
    const { run, calls } = harness();
    assert.equal((await run({ live: false })).outcome, "DRY_RUN");
    await assert.rejects(run({ expectedUsername: "someone_else" }), /account check failed/);
    const offline = harness({ syncedRemote: false });
    await assert.rejects(offline.run(), /earlier receipts/);
    assert.equal(calls.tweets.length + offline.calls.tweets.length + calls.writes.length, 0);
  });
});

describe("workflow", () => {
  it("is off unless the NFL switch variable is set, and never hardcodes it", () => {
    const raw = readFileSync(new URL("../../.github/workflows/nfl-x-auto-posts.yml", import.meta.url), "utf8");
    const step = load(raw).jobs.post.steps.find((s) => s.id === "post");
    assert.equal(step.env.NFL_X_ALLOW_LIVE_POST, "${{ vars.NFL_X_ALLOW_LIVE_POST }}");
    assert.doesNotMatch(raw, /ALLOW_LIVE_POST:\s*["']?true/);
  });
});
