import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { pullState, pushState, safeRelative, STATE_PREFIX, type BlobStateClient } from "./nba-blob-state";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const tempRoot = () => { const root = mkdtempSync(path.join(tmpdir(), "nba-blob-state-")); roots.push(root); return root; };

function fakeClient(objects: Map<string, Buffer>): BlobStateClient & { puts: string[] } {
  const puts: string[] = [];
  return {
    puts,
    list: (async ({ prefix }: { prefix?: string }) => ({ blobs: [...objects.keys()].filter((key) => key.startsWith(prefix ?? "")).map((pathname) => ({ pathname })), hasMore: false })) as unknown as BlobStateClient["list"],
    get: (async (pathname: string) => ({ statusCode: 200, stream: new Response(objects.get(pathname)).body })) as unknown as BlobStateClient["get"],
    put: (async (pathname: string, body: Buffer) => { puts.push(pathname); objects.set(pathname, Buffer.from(body)); return {}; }) as unknown as BlobStateClient["put"],
  };
}

it("accepts only paths inside the kept directories", () => {
  expect(safeRelative("data/nba/quota-probe/ledger.json")).toBe("data/nba/quota-probe/ledger.json");
  expect(safeRelative("data/nba/quota-probe/../../../etc/passwd")).toBeNull();
  expect(safeRelative("data/nba/props-v1/private-preview-board.json")).toBeNull();
  expect(safeRelative("/data/nba/odds-captures/a.json")).toBeNull();
});

it("round-trips state and uploads only changed files", async () => {
  const objects = new Map<string, Buffer>();
  const client = fakeClient(objects);
  const first = tempRoot();
  mkdirSync(path.join(first, "data/nba/quota-probe/claims"), { recursive: true });
  writeFileSync(path.join(first, "data/nba/quota-probe/ledger.json"), "{\"a\":1}");
  writeFileSync(path.join(first, "data/nba/quota-probe/claims/x.claim.json"), "{}");
  expect(await pushState(first, client)).toBe(2);
  expect(await pushState(first, client)).toBe(0);

  const second = tempRoot();
  expect(await pullState(second, client)).toBe(2);
  expect(readFileSync(path.join(second, "data/nba/quota-probe/ledger.json"), "utf8")).toBe("{\"a\":1}");
  writeFileSync(path.join(second, "data/nba/quota-probe/ledger.json"), "{\"a\":2}");
  expect(await pushState(second, client)).toBe(1);
  expect(client.puts.at(-1)).toBe(`${STATE_PREFIX}data/nba/quota-probe/ledger.json`);
});

it("refuses a state object outside the kept directories", async () => {
  const objects = new Map([[`${STATE_PREFIX}data/nba/props-v1/board.json`, Buffer.from("{}")]]);
  await expect(pullState(tempRoot(), fakeClient(objects))).rejects.toThrow(/refusing/);
});
