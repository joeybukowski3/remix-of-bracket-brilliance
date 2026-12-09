import { BlobAccessError, BlobError, BlobStoreNotFoundError } from "@vercel/blob";
import { describe, expect, it, vi } from "vitest";
import { createBlobSnapshotStore, SNAPSHOT_PATHNAME, type BlobClient } from "./blobSnapshotStore";
import { describeStoreFailure } from "./snapshotStore";

const SECRET = "vercel_blob_rw_FAKE_TOKEN_FOR_TEST";

const streamOf = (text: string) => new Response(text).body as ReadableStream<Uint8Array>;
const okResult = (text: string) => ({ statusCode: 200, stream: streamOf(text), blob: {}, headers: new Headers() }) as never;

function clientWith(getImpl: BlobClient["get"], putImpl: BlobClient["put"] = vi.fn() as never): BlobClient {
  return { get: getImpl, put: putImpl };
}

async function failureOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error("expected the store to throw");
}

describe("Blob snapshot store", () => {
  it("reads the private snapshot object and returns the stored envelope", async () => {
    const get = vi.fn(async () => okResult(JSON.stringify({ tier: "full" })));
    expect(await createBlobSnapshotStore(clientWith(get as never)).read()).toEqual({ tier: "full" });
    expect(get).toHaveBeenCalledWith(SNAPSHOT_PATHNAME, { access: "private" });
  });

  it("returns null when nothing has been published", async () => {
    expect(await createBlobSnapshotStore(clientWith((async () => null) as never)).read()).toBeNull();
  });

  it("writes one private, overwritable JSON object at the fixed pathname", async () => {
    const put = vi.fn(async () => ({}) as never);
    await createBlobSnapshotStore(clientWith(vi.fn() as never, put as never)).write({ tier: "full" });
    expect(put).toHaveBeenCalledWith(SNAPSHOT_PATHNAME, JSON.stringify({ tier: "full" }), expect.objectContaining({ access: "private", allowOverwrite: true, addRandomSuffix: false }));
  });

  it("classifies a rejected token without echoing it", async () => {
    const store = createBlobSnapshotStore(clientWith((async () => { throw new BlobAccessError(); }) as never));
    const description = describeStoreFailure(await failureOf(() => store.read()));
    expect(description).toBe("category=unauthorized error=BlobAccessError");
    expect(description).not.toContain(SECRET);
  });

  it("reports missing Blob credentials as config", async () => {
    const store = createBlobSnapshotStore(clientWith((async () => { throw new BlobError("No blob credentials found. Pass a `token` option, set `BLOB_READ_WRITE_TOKEN`"); }) as never));
    expect(describeStoreFailure(await failureOf(() => store.read()))).toBe("category=config error=BlobError");
  });

  it("classifies a missing store", async () => {
    const store = createBlobSnapshotStore(clientWith((async () => { throw new BlobStoreNotFoundError(); }) as never));
    expect(describeStoreFailure(await failureOf(() => store.read()))).toBe("category=not-found error=BlobStoreNotFoundError");
  });

  it("reports a network failure with the error name and system code only", async () => {
    const cause = Object.assign(new Error(`getaddrinfo ENOTFOUND ${SECRET}`), { code: "ENOTFOUND" });
    const store = createBlobSnapshotStore(clientWith((async () => { throw Object.assign(new TypeError(`fetch failed ${SECRET}`), { cause }); }) as never));
    const description = describeStoreFailure(await failureOf(() => store.read()));
    expect(description).toBe("category=network error=TypeError code=ENOTFOUND");
    expect(description).not.toContain(SECRET);
  });

  it("reports an unparseable object", async () => {
    const store = createBlobSnapshotStore(clientWith((async () => okResult("not json")) as never));
    expect(describeStoreFailure(await failureOf(() => store.read()))).toBe("category=bad-body status=200");
  });
});
