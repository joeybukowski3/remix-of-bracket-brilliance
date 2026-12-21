// Site data for one game, summarized for the paid pick prompt.
// Each disk path is a top-level literal constant so Vercel's file tracer bundles only these
// files (a computed path bundles all of public/). Missing files are skipped, never fatal.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FrozenRequest } from "./types.js";

const PROJECTIONS_PATH = path.join(process.cwd(), "public/data/nfl/matchup-projections.json");
const EPA_PATH = path.join(process.cwd(), "public/data/nfl/matchup-epa.json");
const INJURIES_PATH = path.join(process.cwd(), "public/data/nfl/matchup-injuries.json");
const SPLITS_PATH = path.join(process.cwd(), "public/data/nfl/betting-splits/current.json");

const FILES = {
  projections: { url: "data/nfl/matchup-projections.json", disk: PROJECTIONS_PATH },
  epa: { url: "data/nfl/matchup-epa.json", disk: EPA_PATH },
  injuries: { url: "data/nfl/matchup-injuries.json", disk: INJURIES_PATH },
  splits: { url: "data/nfl/betting-splits/current.json", disk: SPLITS_PATH },
} as const;

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function load(file: { url: string; disk: string }, origin: string | null): Promise<Raw | null> {
  try {
    return JSON.parse(await readFile(file.disk, "utf8")) as Raw;
  } catch {
    if (!origin) return null;
    try {
      const response = await fetch(`${origin}/${file.url}`, { headers: { Accept: "application/json" } });
      return response.ok ? ((await response.json()) as Raw) : null;
    } catch {
      return null;
    }
  }
}

const round = (n: unknown, d = 2) => (typeof n === "number" && Number.isFinite(n) ? Number(n.toFixed(d)) : null);
const perPlay = (epa: unknown, plays: unknown) =>
  typeof epa === "number" && typeof plays === "number" && plays > 0 ? round(epa / plays, 3) : null;

function epaLine(epa: Raw | null, abbr: string): string | null {
  const totals = epa?.windows?.["season-blend"]?.teams?.[abbr]?.totals;
  if (!totals) return null;
  const o = totals.offense ?? {};
  const d = totals.defense ?? {};
  return (
    `${abbr.toUpperCase()} EPA/play (season blend): offense ${perPlay(o.offEpa, o.offPlays)} ` +
    `(pass ${perPlay(o.passEpa, o.passPlays)}, rush ${perPlay(o.rushEpa, o.rushPlays)}); ` +
    `defense allowed ${perPlay(d.offEpa, d.offPlays)} (pass ${perPlay(d.passEpa, d.passPlays)}, rush ${perPlay(d.rushEpa, d.rushPlays)})`
  );
}

function injuryLines(injuries: Raw | null, abbr: string): string[] {
  const entries: Raw[] = injuries?.teams?.[abbr]?.entries ?? [];
  return entries
    .filter((e) => e.gameStatus || e.reserveStatus)
    .slice(0, 12)
    .map(
      (e) =>
        `${abbr.toUpperCase()} ${e.position ?? ""} ${e.playerName}: ${e.gameStatus ?? e.reserveStatus}` +
        `${e.practiceStatus ? `, practice ${e.practiceStatus}` : ""}${e.injuryDescription ? ` (${e.injuryDescription})` : ""}` +
        `${typeof e.snaps?.season?.offensePct === "number" ? `, season off snaps ${round(e.snaps.season.offensePct, 0)}%` : ""}` +
        `${typeof e.snaps?.season?.defensePct === "number" && e.snaps.season.defensePct > 0 ? `, def snaps ${round(e.snaps.season.defensePct, 0)}%` : ""}`,
    );
}

function splitLines(splits: Raw | null, gameId: string, market: FrozenRequest["market"]): string[] {
  const game = (splits?.games as Raw[] | undefined)?.find((g) => g.gameId === gameId);
  if (!game) return [];
  const key = market === "prop" ? null : market;
  const markets = key ? { [key]: game.markets?.[key] } : game.markets ?? {};
  const out: string[] = [];
  for (const [name, sides] of Object.entries(markets)) {
    for (const s of (sides as Raw[] | undefined) ?? []) {
      out.push(
        `Betting splits ${name} ${s.team ?? s.side}${s.line != null ? ` ${s.line}` : ""} (${s.odds}): ` +
          `${s.betsPct}% of bets, ${s.handlePct}% of handle`,
      );
    }
  }
  return out;
}

/** Plain-text site context for the request's game: JKB projection, EPA, injuries, splits. */
export async function buildSiteContext(request: FrozenRequest, homeAbbr: string, awayAbbr: string, origin: string | null): Promise<string> {
  const [projections, epa, injuries, splits] = await Promise.all([
    load(FILES.projections, origin),
    load(FILES.epa, origin),
    load(FILES.injuries, origin),
    load(FILES.splits, origin),
  ]);
  const lines: string[] = [];
  const projection = projections?.projections?.[request.gameId];
  if (projection) {
    lines.push(
      `JKB model spread: ${projection.formattedJkbSpread} (projected home margin ${round(projection.projectedHomeMargin, 1)}; ` +
        `Current OVR ${awayAbbr.toUpperCase()} ${round(projection.awayCurrentOVR, 1)} vs ${homeAbbr.toUpperCase()} ${round(projection.homeCurrentOVR, 1)})`,
    );
  }
  for (const abbr of [awayAbbr, homeAbbr]) {
    const line = epaLine(epa, abbr);
    if (line) lines.push(line);
  }
  lines.push(...splitLines(splits, request.gameId, request.market));
  const injuryRows = [...injuryLines(injuries, awayAbbr), ...injuryLines(injuries, homeAbbr)];
  if (injuryRows.length) lines.push("Injury report (site data, may be stale; verify with search):", ...injuryRows);
  return lines.length ? lines.join("\n") : "No additional site data available for this game.";
}
