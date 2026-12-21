import { getStoredBracket } from "../_lib/bracket-store";
import { syncOfficialBracket } from "../_lib/bracket-sync";
import { isAuthorized } from "../_lib/auth";

const BRACKET_SYNC_SECRET = process.env.BRACKET_SYNC_SECRET || "";
const BRACKET_SYNC_SEASON = process.env.BRACKET_SYNC_SEASON || "2026";
const CRON_SECRET = process.env.CRON_SECRET || "";

export async function POST(request: Request) {
  if (!isAuthorized(request, BRACKET_SYNC_SECRET)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await syncOfficialBracket(true);
    return Response.json({
      ok: true,
      season: result.season,
      source: result.source,
      bracketLive: result.active,
      stored: result.stored,
      regionsFound: result.validation.regionsFound,
      matchedTeams: result.validation.matchedTeams,
      totalTeams: result.validation.totalTeams,
      duplicateTeams: result.validation.duplicateTeams,
      unmatchedTeams: result.validation.unmatchedTeams,
      reasons: result.validation.reasons,
    });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to sync bracket" },
      { status: 500 },
    );
  }
}

// Former api/cron/sync-bracket.ts, merged here to stay within the Hobby plan's
// 12-function limit. Same behavior and auth, now at GET /api/admin/sync-bracket?mode=cron.
function authorizedCron(request: Request) {
  if (!CRON_SECRET) return true;
  return request.headers.get("authorization") === `Bearer ${CRON_SECRET}`;
}

async function cronSync(request: Request) {
  if (!authorizedCron(request)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const stored = await getStoredBracket(BRACKET_SYNC_SEASON).catch(() => null);
    if (stored?.is_complete) {
      return Response.json({
        ok: true,
        skipped: true,
        reason: "Bracket already complete",
        season: BRACKET_SYNC_SEASON,
        source: stored.source,
      });
    }

    const result = await syncOfficialBracket(false);
    return Response.json({
      ok: true,
      skipped: false,
      season: result.season,
      source: result.source,
      bracketLive: result.active,
      matchedTeams: result.validation.matchedTeams,
      totalTeams: result.validation.totalTeams,
      reasons: result.validation.reasons,
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Cron bracket sync failed",
      },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("mode") === "cron") return cronSync(request);
  return POST(request);
}
