/**
 * Automatic NFL posts for the JoeKnowsBall X account.
 *
 *   npm run nfl:x-posts:auto                 dry run: shows what is due now
 *   npm run nfl:x-posts:auto -- --now=...    dry run at another time
 *   npm run nfl:x-posts:auto -- --live       posts (GitHub Actions only)
 *
 * A live run stays on through the day and posts at the queued times (nfl-x-queue.mjs),
 * because GitHub starts scheduled runs hours late. Before the 6-hour job limit it
 * sets handoff=true and the workflow starts the next run.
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
import { etDate } from "./lib/nfl-x-daily-posts.mjs";
import { QUEUE_BRANCH, queuePathFor } from "./lib/nfl-x-queue.mjs";
import { publishNextArticle } from "./lib/x-articles.mjs";
import { createGitStateStore } from "./lib/mlb-x-state-store.mjs";
import { assertLivePostAllowed, createXClientFromEnv, normalizeAllowLivePostFlag, sanitizeLogValue, secretsFromEnv } from "./lib/mlb-x-post-client.mjs";

const STATE_DIR = ".nfl-x-state-work";
const env = process.env;
const MINUTE = 60_000;
const CHECK_EVERY = 5 * MINUTE;
const MAX_RUN = 320 * MINUTE;
const MAX_ERRORS = 3;
const DAY_START_ET = 8;
const DAY_END_ET = 22;

const git = (...args) => spawnSync("git", args, { encoding: "utf8" });
const etHour = (now) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now));

/** Null when there is no queue for that day. Throws if the branch exists but cannot be read. */
function readQueue(date) {
  const listed = git("ls-remote", "origin", `refs/heads/${QUEUE_BRANCH}`);
  if (listed.status !== 0) throw new Error("Could not check for the post queue.");
  if (!listed.stdout.trim()) return null;
  if (git("fetch", "--quiet", "--depth=1", "origin", QUEUE_BRANCH).status !== 0) throw new Error("Could not read the post queue.");
  const file = git("show", `FETCH_HEAD:${queuePathFor(date)}`);
  return file.status === 0 ? JSON.parse(file.stdout) : null;
}

/** A file from the queue branch as readQueue just fetched it. */
function readQueueFile(path) {
  const file = spawnSync("git", ["show", `FETCH_HEAD:${path}`], { maxBuffer: 20_000_000 });
  if (file.status !== 0) throw new Error(`Could not read ${path} from the queue branch.`);
  return file.stdout;
}

/** Brings in lines and stats published since this run started. */
function refreshData() {
  if (git("fetch", "--quiet", "--depth=1", "origin", "main").status !== 0 || git("checkout", "FETCH_HEAD", "--", "public/data/nfl").status !== 0) {
    throw new Error("Could not refresh the NFL data.");
  }
}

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

  const store = env.MLB_X_STATE_REMOTE_URL ? openStore() : { sync() {}, readCanonicalReceipt: () => null };
  const postDue = async (at, queue) => {
    const result = await publishNextNflPost({
      data: loadNflXPostData(),
      queue,
      now: at,
      live,
      store,
      createClient: () => createXClientFromEnv(env, TwitterApi),
      expectedUsername: env.X_EXPECTED_USERNAME,
      imageExists: existsSync,
      drawCard: renderCard,
      log: console.log,
    });
    if (result.outcome !== "NOTHING_DUE" || !live) report(result);
  };

  const articleDue = async (at, queue) => {
    if (!queue?.articles?.length) return;
    const result = await publishNextArticle({
      articles: queue.articles,
      now: at,
      live,
      store,
      readFile: readQueueFile,
      createClient: () => createXClientFromEnv(env, TwitterApi),
      expectedUsername: env.X_EXPECTED_USERNAME,
      log: console.log,
    });
    if (result.outcome === "NOTHING_DUE") return;
    console.log([`Article: ${result.outcome}`, `Slot: ${result.slot}`, `Title: ${result.title}`, result.postId ? `Post ID: ${result.postId}` : `Pictures: ${result.pictures}`].join("\n"));
  };

  if (!live) {
    const queue = readQueue(etDate(now));
    await postDue(now, queue);
    return articleDue(now, queue);
  }

  const startedAt = Date.now();
  let errors = 0;
  for (;;) {
    const at = Date.now();
    let queue = null;
    try {
      refreshData();
      queue = readQueue(etDate(at));
      await postDue(at, queue);
      errors = 0;
    } catch (error) {
      logError(error);
      if (++errors >= MAX_ERRORS) return;
    }
    // Kept apart from the posts, so a bad article never stops them.
    try {
      await articleDue(at, queue);
    } catch (error) {
      logError(error);
    }
    const hour = etHour(at);
    const over = queue && [...queue.posts, ...(queue.articles ?? [])].every((post) => Date.parse(post.until) <= at);
    if (over || hour < DAY_START_ET || hour >= DAY_END_ET) return;
    if (at - startedAt > MAX_RUN) {
      if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, "handoff=true\n");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY));
  }
}

function report(result) {
  const lines = [`Result: ${result.outcome}${result.outcome === "DRY_RUN" ? " (dry run, nothing was posted)" : ""}`];
  if (result.slot) lines.push(`Slot: ${result.slot}`, `Picture: ${result.post.card?.layout ?? result.post.image ?? "none"}`, "", result.post.text);
  if (result.postId) lines.push("", `Post ID: ${result.postId}`);
  console.log(lines.join("\n"));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### NFL X posts\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`);
}

function logError(error) {
  console.error(sanitizeLogValue(error?.message ?? error, [...secretsFromEnv(env), env.MLB_X_STATE_REMOTE_URL]));
  process.exitCode = 1;
}

main().catch(logError);
