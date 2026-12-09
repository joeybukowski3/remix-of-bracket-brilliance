/**
 * Pull or push the daily NBA job's private state (scripts/lib/nba-blob-state.ts). Needs BLOB_READ_WRITE_TOKEN.
 *
 *   npx tsx scripts/nba-blob-state.ts pull
 *   npx tsx scripts/nba-blob-state.ts push
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pullState, pushState } from "./lib/nba-blob-state";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const command = process.argv[2];

async function main(): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) throw new Error("BLOB_READ_WRITE_TOKEN is not set");
  if (command === "pull") console.log(`Restored ${await pullState(root)} private state object(s).`);
  else if (command === "push") console.log(`Saved ${await pushState(root)} changed private state object(s).`);
  else throw new Error("usage: nba-blob-state.ts pull|push");
}

main().catch((error: unknown) => {
  // Fixed wording: never print a token, URL or object content.
  console.error(`NBA state ${command ?? ""} failed: ${error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "<url>").slice(0, 200) : "unknown error"}`);
  process.exitCode = 1;
});
