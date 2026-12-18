/**
 * Sitemap route registry.
 *
 * Decides WHICH canonical URLs are exposed to search engines and in which
 * child sitemap. Rendering lives in seo-sitemap-xml.ts.
 *
 * Inclusion rule: a URL is listed only when its page renders
 * `index, follow` with a self-referencing canonical (see usePageSeo and each
 * page's noindex flag). Tools, uploads, exports, internal/debug pages,
 * redirect-only routes, client aliases that canonicalize elsewhere and
 * query-string states are never listed; EXCLUDED_ROUTES documents the known
 * ones and the sitemap tests enforce both lists.
 *
 * Static routes are listed explicitly because the router is JSX (src/AppRoutes.tsx)
 * and cannot be introspected safely. Dynamic routes are derived from the same
 * data and slug/path builders the pages use to resolve them, so a URL can only
 * appear here if its page would find a valid record for it.
 *
 * lastmod: omitted for every entry. See LASTMOD_POLICY below.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getNflSeasonGuide } from "@/lib/nfl/guideData";
import { buildMatchupFromGame } from "@/lib/nfl/matchups";
import { nflTeamPath } from "@/lib/nfl/teamRoutes";
import { nflMatchupPath } from "@/lib/nfl/matchupRoutes";
import type { NflGameRecord } from "@/lib/nfl/standings";
import { researchStudies, researchStudyPath } from "@/data/researchStudies";
import { rbcHeritage2026Tournament } from "@/data/pga/tournaments/rbc-heritage-2026";
import { wellsFargoChampionship2026Tournament } from "@/data/pga/tournaments/wells-fargo-championship-2026";
import { GENERATED_PGA_TOURNAMENTS } from "@/data/pga/generated/registry";
import { getTournamentPicksPath, type PgaTournamentConfig } from "@/lib/pga/tournamentConfig";
import type { SitemapUrlEntry } from "./seo-sitemap-xml";

/**
 * lastmod policy (honest or absent):
 *  1. A real per-URL content modification date from a source artifact, or
 *  2. a stable, meaningful date from the relevant data source,
 *  3. otherwise no <lastmod> at all.
 * Never the build date, today's date, file-system timestamps or hard-coded
 * dates. No source currently qualifies: the NFL/MLB/PGA artifacts behind these
 * pages expose only `generatedAt` stamps that change on every scheduled
 * regeneration whether or not page content changed (games.json is rewritten
 * daily), research studies and PGA configs carry no modification date, and
 * CFB_PROVENANCE.generatedAt is a hand-maintained constant. Omitting lastmod
 * also keeps generated output deterministic, which the committed-file sync
 * check depends on.
 */
export const LASTMOD_POLICY = "omit-unless-trustworthy-source" as const;

/** Season whose team dashboards and matchup pages are live (see NFLTeamGuide2026 / NFLMatchupDetail). */
export const NFL_SITEMAP_SEASON = 2026;

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export type SitemapSection = {
  file: string;
  description: string;
  entries: SitemapUrlEntry[];
};

function toEntries(paths: readonly string[]): SitemapUrlEntry[] {
  return paths.map((path) => ({ path }));
}

// ── Static routes ────────────────────────────────────────────────────────────

/**
 * Home, MLB, PGA, research and support pages.
 *
 * Deliberately unlisted (pages stay live and indexable, they are just not
 * promoted): /world-cup, /16-0 and every /college-football page. See
 * UNLISTED_SECTIONS.
 */
export const STATIC_PAGE_PATHS = [
  "/",
  "/mlb",
  "/mlb/props",
  "/mlb/hr-props",
  "/mlb/strikeout-props",
  "/mlb/batter-vs-pitcher",
  "/mlb/sin-city",
  "/mlb/numerology",
  "/mlb/power-rankings",
  "/mlb/vulnerable-pitchers",
  "/pga",
  "/pga/best-bets",
  "/pga/model",
  "/pga/top-40-golf-picks",
  "/research-studies",
  "/support",
] as const;

/** NFL hub, league pages, guide and fantasy football pages. */
export const STATIC_NFL_PATHS = [
  "/nfl",
  "/nfl/pick-of-the-week",
  "/nfl/power-ratings",
  "/nfl/standings",
  "/nfl/schedule",
  "/nfl/matchups",
  "/nfl/trends",
  "/nfl/analytics",
  "/nfl/yardage-props-review",
  "/nfl/td-scorer",
  "/nfl/fantasy-points-allowed",
  "/nfl/tds-allowed-by-position",
  "/nfl/super-bowl",
  "/nfl/betting-splits",
  "/nfl/coach-of-year",
  "/nfl/guide",
  "/nfl/guide/regression",
  "/fantasy-football/weekly-rankings",
  "/fantasy-football/points-allowed",
  "/fantasy-football/draft-preview",
] as const;

/**
 * Indexable sections intentionally left out of the sitemap to focus crawling
 * on the core NFL, MLB and PGA pages. Unlike EXCLUDED_ROUTES these pages are
 * not noindex or redirects; they are simply not promoted. Prefix rules end in "/*".
 */
export const UNLISTED_SECTIONS: Readonly<Record<string, string>> = {
  "/world-cup": "off-season, not promoted",
  "/16-0": "novelty game, not promoted",
  "/college-football": "college football is not promoted",
  "/college-football/*": "college football is not promoted",
};

/**
 * Known routes that must never appear in a sitemap, with the reason. Prefix
 * entries (ending in "/*") exclude every path underneath.
 */
export const EXCLUDED_ROUTES: Readonly<Record<string, string>> = {
  "/nfl/dfs": "noindex upload tool",
  "/nfl/team-schedules": "noindex duplicate of team dashboards",
  "/nfl/team-schedules/*": "noindex duplicate of team dashboards",
  "/nfl/performance": "client redirect to /nfl/performance/overview",
  "/nfl/performance/*": "tab URLs canonicalize to /nfl/performance, which itself redirects",
  "/nfl/fantasy-position-matchups": "client redirect",
  "/nfl/2026-guide": "client redirect to /nfl/guide",
  "/nfl/teams": "client redirect to /nfl/guide (team pages live at /nfl/teams/:teamSlug)",
  "/nfl/guide/team/*": "301 redirect to /nfl/teams/:teamSlug",
  "/fantasy-football":
    "renders the weekly board (getDefaultFantasyRankingMode() is 'weekly') and canonicalizes to /fantasy-football/weekly-rankings",
  "/fantasy-football/start-sit": "user-specific Sleeper lineup tool",
  "/pga/the-open-2026-picks-best-bets-odds":
    "sets only document.title: no canonical or robots metadata; list once it uses usePageSeo",
  "/pga/custom": "noindex weight builder",
  "/pga/dfs": "noindex salary upload tool",
  "/pga/legacy": "canonicalizes to /pga",
  "/pga/model/table": "noindex table view",
  "/pga/the-open-2026-model-value-bets": "client redirect",
  "/pga/wells-fargo-championship-2026-picks": "tournament marked indexable: false",
  "/world-cup/analyzer": "noindex query-driven tool",
  "/mlb-demo": "noindex demo",
  "/mlb/performance-preview": "noindex internal review page",
  "/mlb/hr-props/x-export": "noindex export page",
  "/mlb/strikeout-props/x-export": "noindex export page",
  "/mlb/numerology/x-export": "noindex export page",
  "/internal/*": "internal pages",
  "/walter": "noindex private research",
  "/steve": "noindex private dashboard",
  "/ncaa": "noindex legacy placeholder",
  "/ncaa/*": "noindex legacy NCAA pages",
  "/rankings": "redirect to /ncaa",
  "/schedule": "redirect to /ncaa/schedule",
  "/schedule/*": "redirect",
  "/matchup": "redirect",
  "/matchup/*": "redirect",
  "/betting-edge": "redirect",
  "/bracket": "redirect",
  "/march-madness": "redirect",
  "/team/*": "noindex legacy NCAA team pages",
  "/nba": "noindex coming-soon placeholder",
  "/odds-tracker": "noindex",
  "/public-betting": "client redirect to /odds-tracker",
  "/donate": "301 redirect to /support",
  "/mlb-daily-analysis": "301 redirect to /mlb",
  "/rbc-heritage-2026-picks": "legacy alias redirect",
  "/wells-fargo-championship-2026-picks": "legacy alias redirect",
  "/16-0/*": "sub-screens canonicalize to /16-0",
};

// ── Data-derived routes ──────────────────────────────────────────────────────

/** 2026 NFL team pages: /nfl/teams/:teamSlug from the season guide (the page's own resolver). */
export function buildNflTeamPaths(): string[] {
  const guide = getNflSeasonGuide(NFL_SITEMAP_SEASON);
  if (!guide) throw new Error(`No NFL season guide for ${NFL_SITEMAP_SEASON}`);
  return guide.teams.map((team) => nflTeamPath(team.slug));
}

export function loadNflSeasonGames(season = NFL_SITEMAP_SEASON): NflGameRecord[] {
  const file = resolve(REPO_ROOT, "public", "data", "nfl", String(season), "games.json");
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { games?: NflGameRecord[] };
  if (!Array.isArray(parsed.games)) throw new Error(`${file} has no games array`);
  return parsed.games;
}

/**
 * Regular-season matchup pages: /nfl/matchups/:season/week-:week/:gameSlug.
 *
 * Mirrors findNflMatchup (the page's resolver): only REG games resolve, so
 * postseason/preseason rows are excluded by policy, and rows whose teams do not
 * map to the guide are skipped exactly as the page would fail to find them.
 * Legacy /nfl/matchups/:gameSlug URLs are 301 redirects and never listed.
 */
export function buildNflMatchupPaths(games: readonly NflGameRecord[] = loadNflSeasonGames()): string[] {
  const guide = getNflSeasonGuide(NFL_SITEMAP_SEASON);
  if (!guide) throw new Error(`No NFL season guide for ${NFL_SITEMAP_SEASON}`);
  const paths: string[] = [];
  for (const game of games) {
    if (game.seasonType !== "REG" || game.season !== NFL_SITEMAP_SEASON) continue;
    const matchup = buildMatchupFromGame(game, guide);
    if (matchup) paths.push(nflMatchupPath(matchup));
  }
  return paths;
}

/**
 * The games of the next regular-season week that still has an unplayed game.
 * Derived from game status in committed data (no clock), so it rolls forward
 * whenever results land and the sitemap is regenerated. Empty once every
 * regular-season game is final.
 */
export function selectUpcomingWeekGames(games: readonly NflGameRecord[]): NflGameRecord[] {
  const regular = games.filter((game) => game.seasonType === "REG" && game.season === NFL_SITEMAP_SEASON);
  const openWeeks = regular.filter((game) => game.status !== "final").map((game) => game.week);
  if (openWeeks.length === 0) return [];
  const week = Math.min(...openWeeks);
  return regular.filter((game) => game.week === week);
}

export function buildResearchStudyPaths(): string[] {
  return researchStudies.map((study) => researchStudyPath(study.slug));
}

/**
 * Indexable PGA tournament picks pages (/pga/:tournamentSlug). Same source
 * arrays and first-wins de-duplication as PGA_TOURNAMENTS in
 * src/lib/pga/tournaments.ts, which cannot be imported outside Vite because it
 * reads import.meta.env at module load.
 */
export function buildPgaTournamentPaths(): string[] {
  const seen = new Set<string>();
  const tournaments: PgaTournamentConfig[] = [];
  for (const tournament of [rbcHeritage2026Tournament, wellsFargoChampionship2026Tournament, ...GENERATED_PGA_TOURNAMENTS]) {
    if (seen.has(tournament.slug)) continue;
    seen.add(tournament.slug);
    tournaments.push(tournament);
  }
  return tournaments.filter((tournament) => tournament.indexable !== false).map(getTournamentPicksPath);
}

// ── Assembly ─────────────────────────────────────────────────────────────────

export function buildSitemapSections(): SitemapSection[] {
  const sections: SitemapSection[] = [
    {
      file: "sitemap-pages.xml",
      description: "Home, MLB, PGA, research studies and support",
      entries: toEntries([...STATIC_PAGE_PATHS, ...buildPgaTournamentPaths(), ...buildResearchStudyPaths()]),
    },
    {
      file: "sitemap-nfl.xml",
      description: "NFL hub, league pages, 2026 guide and fantasy football",
      entries: toEntries(STATIC_NFL_PATHS),
    },
    {
      file: "sitemap-nfl-teams.xml",
      description: `${NFL_SITEMAP_SEASON} NFL team dashboards`,
      entries: toEntries(buildNflTeamPaths()),
    },
    {
      file: "sitemap-nfl-matchups.xml",
      description: `${NFL_SITEMAP_SEASON} NFL matchups for the upcoming regular-season week`,
      entries: toEntries(buildNflMatchupPaths(selectUpcomingWeekGames(loadNflSeasonGames()))),
    },
  ];
  // After the regular season every game is final; omit the matchups file rather than publish an empty urlset.
  return sections.filter((section) => section.entries.length > 0);
}

/** Returns the UNLISTED_SECTIONS key matching `path`, if any. */
export function matchUnlistedSection(path: string): string | undefined {
  return Object.keys(UNLISTED_SECTIONS).find((rule) =>
    rule.endsWith("/*") ? path.startsWith(rule.slice(0, -1)) : path === rule
  );
}

/** Returns the EXCLUDED_ROUTES key matching `path`, if any. */
export function matchExcludedRoute(path: string): string | undefined {
  return Object.keys(EXCLUDED_ROUTES).find((rule) =>
    rule.endsWith("/*") ? path.startsWith(rule.slice(0, -1)) : path === rule
  );
}
