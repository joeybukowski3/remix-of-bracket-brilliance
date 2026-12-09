// GET /api/nba/props-board  the NBA props snapshot that /nba/props renders (public, cached, read-only)
//
// The single serverless function for the NBA board. All logic lives in api/_lib/nbaBoard so it can be tested; see
// docs/nba-hosted-props.md. It reads one private object from the project's Vercel Blob store (credentials from the
// project's Blob connection, never returned) and makes no provider request.
import { createHandlers } from "../_lib/nbaBoard/handlers.js";
import { createBlobSnapshotStore } from "../_lib/nbaBoard/blobSnapshotStore.js";

const handlers = createHandlers({
  store: () => createBlobSnapshotStore(),
  now: () => Date.now(),
  logError: (message) => console.error(message),
});

export async function GET() {
  return handlers.GET();
}
