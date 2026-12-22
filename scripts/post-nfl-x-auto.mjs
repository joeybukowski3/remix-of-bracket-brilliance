/**
 * Automatic NFL posts for the JoeKnowsBall X account: at most one per run.
 *
 *   npm run nfl:x-posts:auto                 dry run: shows what is due now
 *   npm run nfl:x-posts:auto -- --now=...    dry run at another time
 *   npm run nfl:x-posts:auto -- --live       posts (GitHub Actions only)
 *
 * Live needs --live, a GitHub Actions run, the NFL_X_ALLOW_LIVE_POST=true
 * repository variable and the JKB_X_* secrets. Anything missing means no post.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TwitterApi } from "twitter-api-v2";
import { loadNflXPostData } from "./lib/nfl-x-post-data.mjs";
import { renderCard } from "./lib/nfl-x-card.mjs";
import { publishNextNflPost } from "./lib/nfl-x-auto-publisher.mjs";
import { createGitStateStore } from "./lib/mlb-x-state-store.mjs";
import { assertLivePostAllowed, createXClientFromEnv, normalizeAllowLivePostFlag, sanitizeLogValue, secretsFromEnv } from "./lib/mlb-x-post-client.mjs";

const STATE_DIR = ".nfl-x-state-work";
const env = process.env;

function openStore() {
  mkdirSync(STATE_DIR, { recursive: true });
  if (!existsSync(`${STATE_DIR}/.git`)) {
    spawnSync("git", ["init", "--quiet", "--initial-branch=main", STATE_DIR]);
    spawnSync("git", ["-C", STATE_DIR, "remote", "add", "origin", env.MLB_X_STATE_REMOTE_URL]);
  }
  return createGitStateStore({
    git: (args, opts) => spawnSync("git", args, { cwd: opts?.cwd, encoding: "utf8" }),
    workDir: STATE_DIR,
    readFile: (p) => readFileSync(p, "utf8"),
    writeFile: (p, c) => writeFileSync(p, c, "utf8"),
    ensureDir: (p) => mkdirSync(p, { recursive: true }),
    fileExists: existsSync,
  });
}

async function main() {
  const nowArg = process.argv.find((a) => a.startsWith("--now="))?.slice(6);
  const now = nowArg ? Date.parse(nowArg) : Date.now();
  if (!Number.isFinite(now)) throw new Error(`Invalid --now value: ${nowArg}`);

  const live = process.argv.includes("--live") && normalizeAllowLivePostFlag(env.NFL_X_ALLOW_LIVE_POST).enabled;
  if (live) {
    if (nowArg) throw new Error("--now cannot be combined with --live.");
    assertLivePostAllowed({ eventName: env.GITHUB_EVENT_NAME, allowLivePost: env.NFL_X_ALLOW_LIVE_POST });
    if (!env.MLB_X_STATE_REMOTE_URL) throw new Error("MLB_X_STATE_REMOTE_URL is required for live posting.");
  }

  const result = await publishNextNflPost({
    data: loadNflXPostData(),
    now,
    live,
    store: env.MLB_X_STATE_REMOTE_URL ? openStore() : { sync() {}, readCanonicalReceipt: () => null },
    createClient: () => createXClientFromEnv(env, TwitterApi),
    expectedUsername: env.X_EXPECTED_USERNAME,
    imageExists: existsSync,
    drawCard: renderCard,
    log: console.log,
  });

  const lines = [`Result: ${result.outcome}${result.outcome === "DRY_RUN" ? " (automatic posting is off, nothing was posted)" : ""}`];
  if (result.slot) lines.push(`Slot: ${result.slot}`, `Picture: ${result.post.card?.layout ?? result.post.image ?? "none"}`, "", result.post.text);
  if (result.postId) lines.push("", `Post ID: ${result.postId}`);
  console.log(lines.join("\n"));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### NFL X posts\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`);
}

main().catch((error) => {
  console.error(sanitizeLogValue(error?.message ?? error, [...secretsFromEnv(env), env.MLB_X_STATE_REMOTE_URL]));
  process.exitCode = 1;
});
