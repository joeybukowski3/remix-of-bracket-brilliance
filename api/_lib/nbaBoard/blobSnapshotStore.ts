// Hosted NBA snapshot storage: one private object in the project's Vercel Blob store.
// Server-only. The object is private, so it is readable only with the store's token (BLOB_READ_WRITE_TOKEN, or the
// project's OIDC credentials on Vercel), never from a public URL. Replaces the Supabase table, whose project no longer
// resolves (ENOTFOUND in production on 2026-12-09); see docs/nba-hosted-props.md.
import { BlobAccessError, BlobError, BlobStoreNotFoundError, BlobStoreSuspendedError, get, put } from "@vercel/blob";
import { SnapshotStoreError, type SnapshotStore } from "./snapshotStore.js";

export const SNAPSHOT_PATHNAME = "nba/props-board/current.json";

export interface BlobClient {
  get: typeof get;
  put: typeof put;
}

const SAFE_CODE = /^[A-Za-z0-9_]{3,16}$/;

/** Reduce any Blob or network failure to log-safe fields: no URL, token, message or object content. */
function classify(error: unknown): SnapshotStoreError {
  // The SDK's error classes all report name "Error", so fixed labels are logged instead.
  if (error instanceof BlobAccessError) return new SnapshotStoreError("unauthorized", undefined, undefined, "BlobAccessError");
  if (error instanceof BlobStoreNotFoundError) return new SnapshotStoreError("not-found", undefined, undefined, "BlobStoreNotFoundError");
  if (error instanceof BlobStoreSuspendedError) return new SnapshotStoreError("forbidden", undefined, undefined, "BlobStoreSuspendedError");
  if (error instanceof BlobError) {
    // The SDK reports a missing token as a BlobError before any request is made.
    if (/token/i.test(error.message) && /(no|missing)/i.test(error.message)) return new SnapshotStoreError("config", undefined, undefined, "BlobError");
    return new SnapshotStoreError("upstream", undefined, undefined, "BlobError");
  }
  const cause = error instanceof Error ? (error as { cause?: { code?: unknown } }).cause : undefined;
  const code = typeof cause?.code === "string" && SAFE_CODE.test(cause.code) ? cause.code : undefined;
  return new SnapshotStoreError("network", undefined, code, error instanceof Error ? error.name : undefined);
}

export function createBlobSnapshotStore(client: BlobClient = { get, put }): SnapshotStore {
  return {
    async read() {
      let result: Awaited<ReturnType<typeof get>>;
      try {
        result = await client.get(SNAPSHOT_PATHNAME, { access: "private" });
      } catch (error) {
        throw classify(error);
      }
      if (result === null) return null;
      if (result.statusCode !== 200) throw new SnapshotStoreError("upstream", result.statusCode);
      let text: string;
      try {
        text = await new Response(result.stream).text();
      } catch (error) {
        throw classify(error);
      }
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new SnapshotStoreError("bad-body", 200);
      }
    },
    async write(envelope) {
      await client.put(SNAPSHOT_PATHNAME, JSON.stringify(envelope), {
        access: "private",
        allowOverwrite: true,
        addRandomSuffix: false,
        contentType: "application/json",
        // The function's own CDN cache (s-maxage 300) does the public caching; keep the store copy short-lived.
        cacheControlMaxAge: 60,
      });
    },
  };
}
