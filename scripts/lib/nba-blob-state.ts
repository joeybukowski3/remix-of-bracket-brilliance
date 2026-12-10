/**
 * Keeps the daily NBA job's private state between GitHub Actions runs in the project's private Vercel Blob store
 * (docs/DECISIONS.md KS-015). The state never enters Git: the quota ledger and one-attempt claims, the immutable odds
 * captures and the Wikidata position snapshot with its probe state. Objects are private (readable only with
 * BLOB_READ_WRITE_TOKEN) and live under one prefix, separate from the public snapshot object.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { get, list, put } from "@vercel/blob";

export const STATE_PREFIX = "nba/private/state/";
/** The only directories kept. A Blob object outside them is refused on pull. */
export const STATE_DIRS = ["data/nba/quota-probe", "data/nba/odds-captures", "data/nba/wikidata-positions"] as const;
const MANIFEST = "data/nba/.blob-state-manifest.json";

export interface BlobStateClient { get: typeof get; list: typeof list; put: typeof put }
const defaultClient: BlobStateClient = { get, list, put };

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** A repository-relative POSIX path inside STATE_DIRS, or null. */
export function safeRelative(relative: string): string | null {
  const normal = path.posix.normalize(relative);
  if (normal !== relative || normal.startsWith("/") || normal.split("/").includes("..")) return null;
  return STATE_DIRS.some((dir) => normal.startsWith(`${dir}/`)) ? normal : null;
}

function walk(root: string, dir: string, out: string[]): void {
  const absolute = path.join(root, dir);
  if (!existsSync(absolute)) return;
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(root, relative, out);
    else if (entry.isFile()) out.push(relative);
  }
}

const readManifest = (root: string): Record<string, string> => {
  try { return JSON.parse(readFileSync(path.join(root, MANIFEST), "utf8")) as Record<string, string>; } catch { return {}; }
};
const writeManifest = (root: string, manifest: Record<string, string>) => {
  mkdirSync(path.dirname(path.join(root, MANIFEST)), { recursive: true });
  writeFileSync(path.join(root, MANIFEST), JSON.stringify(manifest));
};

/** Downloads every state object. Throws on any failure, so a job never runs on partial state. */
export async function pullState(root: string, client: BlobStateClient = defaultClient): Promise<number> {
  const manifest: Record<string, string> = {};
  let cursor: string | undefined;
  let count = 0;
  do {
    const page = await client.list({ prefix: STATE_PREFIX, cursor, limit: 1000 });
    for (const blob of page.blobs) {
      const relative = safeRelative(blob.pathname.slice(STATE_PREFIX.length));
      if (!blob.pathname.startsWith(STATE_PREFIX) || !relative) throw new Error(`refusing state object outside the kept directories: ${blob.pathname}`);
      const result = await client.get(blob.pathname, { access: "private" });
      if (!result || result.statusCode !== 200) throw new Error(`state object could not be read: ${blob.pathname}`);
      const bytes = Buffer.from(await new Response(result.stream).arrayBuffer());
      const file = path.join(root, relative);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, bytes);
      manifest[relative] = sha(bytes);
      count += 1;
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  writeManifest(root, manifest);
  return count;
}

/** Uploads every state file that is new or changed since the last pull or push. Throws on any failure. */
export async function pushState(root: string, client: BlobStateClient = defaultClient): Promise<number> {
  const manifest = readManifest(root);
  const files: string[] = [];
  for (const dir of STATE_DIRS) walk(root, dir, files);
  let count = 0;
  for (const relative of files) {
    if (!safeRelative(relative)) continue;
    const absolute = path.join(root, relative);
    if (!statSync(absolute).isFile()) continue;
    const bytes = readFileSync(absolute);
    const hash = sha(bytes);
    if (manifest[relative] === hash) continue;
    await client.put(`${STATE_PREFIX}${relative}`, bytes, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json" });
    manifest[relative] = hash;
    writeManifest(root, manifest);
    count += 1;
  }
  return count;
}
