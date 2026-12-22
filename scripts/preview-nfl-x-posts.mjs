/**
 * Prints the day's NFL X post drafts. Preview only: this script has no posting
 * code and needs no credentials.
 *
 *   npm run nfl:x-posts:preview
 *   npm run nfl:x-posts:preview -- --now=2026-12-27T15:00:00Z --json
 */
import { loadNflXPostData } from "./lib/nfl-x-post-data.mjs";
import { buildDailyNflPosts } from "./lib/nfl-x-daily-posts.mjs";

const nowArg = process.argv.find((a) => a.startsWith("--now="))?.slice(6);
const now = nowArg ? Date.parse(nowArg) : Date.now();
if (!Number.isFinite(now)) throw new Error(`Invalid --now value: ${nowArg}`);

const result = buildDailyNflPosts({ now, ...loadNflXPostData() });

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`${result.date} (${result.gameDay ? "game day" : "no games today"}) - PREVIEW ONLY, nothing was posted`);
  for (const post of result.posts) console.log(`\n--- ${post.kind} post, ${post.length}/280 characters ---\n${post.text}`);
  for (const note of result.notes) console.log(`\nNote: ${note}`);
}
