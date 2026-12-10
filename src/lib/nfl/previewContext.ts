/**
 * NFL preview engine, Layer 1 -- the public, pick-free preview context.
 *
 * Shared by the producer (scripts/build-nfl-preview-packets.ts) and the
 * matchup page. Every value is computed deterministically in code from
 * committed JKB artifacts (schedule, results, line history) or the National
 * Weather Service. Nothing here is a JKB model output, a projection or a pick.
 *
 * Unavailable data is always explicit (`null`, or a `status: "unavailable"`
 * block with a reason); a missing value is never replaced with zero.
 */

export const NFL_PREVIEW_CONTEXT_SCHEMA_VERSION = "nfl-preview-context-v1" as const;

export function nflPreviewContextPath(season: number): string {
  return `/data/nfl/${season}/preview-context.json`;
}

export type PreviewRecord = { w: number; l: number; t: number };

/** ATS from the team's own side. `noLine` = games with no captured pre-kickoff spread (never guessed). */
export type PreviewAtsRecord = { covers: number; losses: number; pushes: number; noLine: number };

export type PreviewSplit = {
  games: number;
  su: PreviewRecord;
  ats: PreviewAtsRecord;
  /** Per-game averages, one decimal; null when games === 0. */
  pointsFor: number | null;
  pointsAgainst: number | null;
};

export type PreviewTeamSplits = {
  team: string;
  overall: PreviewSplit;
  home: PreviewSplit;
  away: PreviewSplit;
  /** Neutral-site games (international etc.) are kept out of home/away. */
  neutral: PreviewSplit;
};

export type PreviewVenue = "home" | "away" | "neutral";

export type PreviewFormGame = {
  gameId: string;
  week: number;
  kickoffUtc: string;
  opponent: string;
  venue: PreviewVenue;
  pointsFor: number;
  pointsAgainst: number;
  result: "W" | "L" | "T";
  /** Team-oriented last observed pre-kickoff spread (negative = this team favored). */
  closingSpread: number | null;
  ats: "cover" | "loss" | "push" | null;
  /** The opponent's straight-up record in its final games before THIS preview's kickoff. */
  opponentRecord: PreviewRecord;
};

export type PreviewTeamForm = {
  team: string;
  /** Most recent first; at most PREVIEW_FORM_GAMES. */
  games: PreviewFormGame[];
  window: { games: number; pointsFor: number | null; pointsAgainst: number | null; su: PreviewRecord; ats: PreviewAtsRecord };
  season: { games: number; pointsFor: number | null; pointsAgainst: number | null };
  /** Combined win share of the opponents in the window ((W + 0.5T) / games); null when none played a game. */
  opponentsWinPct: number | null;
};

export const PREVIEW_FORM_GAMES = 5;

export type PreviewRest = {
  home: { restDays: number | null; shortWeek: boolean; offBye: boolean };
  away: { restDays: number | null; shortWeek: boolean; offBye: boolean };
  /** home minus away; null when either is unknown (e.g. Week 1). */
  restDifferential: number | null;
  divisionalGame: boolean;
};

export type PreviewLineMovement = {
  status: "available" | "unavailable";
  sportsbook: string | null;
  /** Earliest JKB capture, not a verified opener. */
  firstObserved: { homeSpread: number | null; total: number | null; observedAt: string | null };
  current: { homeSpread: number | null; total: number | null };
  spreadMove: number | null;
  totalMove: number | null;
  /** Key numbers (3, 7) the spread passed strictly through between first and current. */
  keyNumbersCrossed: number[];
  /** The key number the current spread sits on, if any. */
  currentKeyNumber: number | null;
  favoriteFlipped: boolean;
};

export const SPREAD_KEY_NUMBERS = [3, 7] as const;

export type PreviewRoof = "open" | "dome" | "retractable" | "unknown";

export type PreviewWeather =
  | {
      status: "indoor";
      roof: "dome";
      note: string;
    }
  | {
      status: "forecast";
      roof: Exclude<PreviewRoof, "dome">;
      temperatureF: number | null;
      windMph: number | null;
      windDirection: string | null;
      gustMph: number | null;
      precipChancePct: number | null;
      shortForecast: string | null;
      /** NWS forecast update time (the forecast's own timestamp). */
      forecastUpdatedAt: string | null;
      retrievedAt: string;
      sourceUrl: string;
      note: string;
    }
  | {
      status: "unavailable";
      roof: PreviewRoof;
      reason: string;
      retrievedAt: string | null;
    };

export type PreviewGameContext = {
  gameId: string;
  season: number;
  week: number;
  homeTeam: string;
  awayTeam: string;
  kickoffUtc: string;
  builtAt: string;
  /** When the write-once Tuesday packet for this game was frozen (null when it was not written). */
  packetFrozenAt: string | null;
  splits: { home: PreviewTeamSplits; away: PreviewTeamSplits };
  form: { home: PreviewTeamForm; away: PreviewTeamForm };
  rest: PreviewRest;
  lineMovement: PreviewLineMovement;
  weather: PreviewWeather;
  sources: { label: string; path: string; generatedAt: string | null }[];
};

export type NflPreviewContextArtifact = {
  schemaVersion: typeof NFL_PREVIEW_CONTEXT_SCHEMA_VERSION;
  season: number;
  generatedAt: string;
  games: Record<string, PreviewGameContext>;
};

export function isNflPreviewContextArtifact(value: unknown): value is NflPreviewContextArtifact {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<NflPreviewContextArtifact>;
  return v.schemaVersion === NFL_PREVIEW_CONTEXT_SCHEMA_VERSION && typeof v.season === "number" && !!v.games && typeof v.games === "object";
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers (code-written sentences; no judgement)                   */
/* -------------------------------------------------------------------------- */

export function formatRecord(r: PreviewRecord): string {
  return r.t > 0 ? `${r.w}-${r.l}-${r.t}` : `${r.w}-${r.l}`;
}

export function formatAts(a: PreviewAtsRecord): string {
  const base = `${a.covers}-${a.losses}${a.pushes > 0 ? `-${a.pushes}` : ""}`;
  return a.noLine > 0 ? `${base} (${a.noLine} without a captured line)` : base;
}

export function formatSpread(line: number | null): string {
  if (line == null) return "—";
  if (line === 0) return "PK";
  return line > 0 ? `+${line}` : `${line}`;
}

export function describeRest(team: string, rest: PreviewRest["home"]): string {
  if (rest.restDays == null) return `${team}: no earlier game this season.`;
  const tags = [rest.offBye ? "off a bye" : null, rest.shortWeek ? "short week" : null].filter(Boolean);
  return `${team}: ${rest.restDays} days of rest${tags.length ? ` (${tags.join(", ")})` : ""}.`;
}

export function describeLineMovement(m: PreviewLineMovement, homeTeam: string): string {
  if (m.status === "unavailable" || m.firstObserved.homeSpread == null || m.current.homeSpread == null) {
    return "Line movement is unavailable for this game.";
  }
  const from = `${homeTeam} ${formatSpread(m.firstObserved.homeSpread)}`;
  const to = `${homeTeam} ${formatSpread(m.current.homeSpread)}`;
  if (m.spreadMove === 0) return `The spread has not moved from the earliest observed ${from}.`;
  const parts = [`The spread moved from ${from} (earliest observed) to ${to}.`];
  if (m.keyNumbersCrossed.length) parts.push(`It crossed the key number${m.keyNumbersCrossed.length > 1 ? "s" : ""} ${m.keyNumbersCrossed.join(" and ")}.`);
  if (m.favoriteFlipped) parts.push("The favorite changed sides.");
  if (m.currentKeyNumber != null) parts.push(`It now sits on ${m.currentKeyNumber}.`);
  return parts.join(" ");
}

export function describeWeather(w: PreviewWeather): string {
  if (w.status === "indoor") return w.note;
  if (w.status === "unavailable") return `Weather unavailable: ${w.reason}`;
  const parts = [
    w.temperatureF != null ? `${w.temperatureF}°F` : null,
    w.shortForecast,
    w.windMph != null ? `wind ${w.windDirection ? `${w.windDirection} ` : ""}${w.windMph} mph` : null,
    w.gustMph != null ? `gusts to ${w.gustMph} mph` : null,
    w.precipChancePct != null ? `${w.precipChancePct}% chance of precipitation` : null,
  ].filter(Boolean);
  return `Kickoff forecast: ${parts.join(", ")}.`;
}
