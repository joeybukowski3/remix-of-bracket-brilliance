import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import NflPageHeader from "@/components/nfl/ui/NflPageHeader";
import TeamLogo from "@/components/TeamLogo";
import { DenseTableScroller, frozenDenseColumn, stickyDenseHeader } from "@/components/ui/dense-table";
import { nflLogoUrl } from "@/data/nflPreseason2026";
import { useNflFantasyPointsAllowed } from "@/hooks/useNflFantasyPointsAllowed";
import { usePageSeo } from "@/hooks/usePageSeo";
import { getSeoMeta } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { getRankGradientColor } from "@/lib/fantasy/parPresentation";
import {
  POINTS_ALLOWED_2025,
  POINTS_ALLOWED_POSITIONS,
  POINTS_ALLOWED_TEAM_COUNT,
  type PointsAllowedPosition,
} from "@/lib/fantasy/pointsAllowed2025";
import {
  buildCurrentPointsAllowed,
  CURRENT_POINTS_ALLOWED_POSITIONS,
  type CurrentPointsAllowedTeam,
} from "@/lib/fantasy/pointsAllowedCurrent";

/** Seasons this reference view can show: the season in progress first. */
const SEASONS = [2026, 2025] as const;
type Season = (typeof SEASONS)[number];

type SortKey = "team" | PointsAllowedPosition;

/**
 * Standalone reference view of fantasy points allowed by defense. Kept separate
 * from the player boards on purpose — the boards only borrow this data to shade
 * playoff-week opponents.
 */
export default function FantasyPointsAllowed() {
  const seo = getSeoMeta("fantasy-points-allowed");
  usePageSeo({
    title: seo.title,
    description: seo.description,
    path: seo.path,
    noindex: seo.noindex ?? false,
  });

  const [season, setSeason] = useState<Season>(2026);
  const [sortKey, setSortKey] = useState<SortKey>("QB");
  const current = useNflFantasyPointsAllowed();
  const currentTeams = useMemo(
    () => (current.artifact ? buildCurrentPointsAllowed(current.artifact) : null),
    [current.artifact],
  );
  const teams: readonly CurrentPointsAllowedTeam[] | null = season === 2025 ? POINTS_ALLOWED_2025 : currentTeams;
  const positions: readonly PointsAllowedPosition[] = season === 2025 ? POINTS_ALLOWED_POSITIONS : CURRENT_POINTS_ALLOWED_POSITIONS;
  const throughWeek = current.artifact?.coverage?.dataThroughWeek ?? null;

  /** 2026 has no K or DST column, so leaving 2025 drops a sort on either. */
  const selectSeason = (next: Season) => {
    setSeason(next);
    if (next === 2026 && (sortKey === "K" || sortKey === "DST")) setSortKey("QB");
  };

  const sorted = useMemo(() => {
    if (!teams) return [];
    if (sortKey === "team") return [...teams].sort((a, b) => a.name.localeCompare(b.name));
    return [...teams].sort((a, b) => (a.byPosition[sortKey]?.rank ?? Infinity) - (b.byPosition[sortKey]?.rank ?? Infinity));
  }, [teams, sortKey]);

  return (
    <>
      <NflPageHeader
        eyebrow="Fantasy Football"
        title="Points Allowed by Position"
        description="Fantasy points allowed per game by every NFL defense, split by position. Switch to 2025 for last season's table, which the research board uses to shade playoff-week opponents."
      />

      <div className="mt-4 space-y-4">
        <section
          aria-labelledby="points-allowed-title"
          className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200"
        >
          <div className="border-b border-slate-200 bg-slate-950 px-4 py-4 text-white sm:px-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="points-allowed-title" className="text-base font-bold tracking-tight sm:text-lg">
                  {season} fantasy points allowed
                </h2>
                <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-300 sm:text-[13px]">
                  Average per game, {season === 2025 ? "weeks 1-17" : throughWeek ? `through week ${throughWeek}` : "season to date"}. Rank 1 allowed the most points to that position, so
                  it is the most favourable matchup.
                </p>
              </div>
              <Link
                to="/fantasy-football"
                className="text-xs font-semibold text-sky-300 underline hover:text-sky-200"
              >
                Back to research board
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Season
              </span>
              <div className="inline-flex gap-1 rounded-lg bg-slate-200 p-1" role="group" aria-label="Season">
                {SEASONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={season === option}
                    onClick={() => selectSeason(option)}
                    className={cn(
                      "min-h-8 rounded-md px-2.5 text-[11px] font-semibold tabular-nums",
                      season === option ? "bg-white text-slate-950 shadow-sm" : "text-slate-600",
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            {teams && (
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Sort by
                </span>
                <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-200 p-1" role="group" aria-label="Sort by position">
                  {(["team", ...positions] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={sortKey === key}
                      onClick={() => setSortKey(key)}
                      className={cn(
                        "min-h-8 rounded-md px-2.5 text-[11px] font-semibold",
                        sortKey === key ? "bg-white text-slate-950 shadow-sm" : "text-slate-600",
                      )}
                    >
                      {key === "team" ? "Team" : key}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {teams ? (
            <DenseTableScroller label={`${season} fantasy points allowed by position`} className="max-h-[72vh]">
              <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left text-xs">
                <thead className={stickyDenseHeader("text-[10px] font-semibold uppercase tracking-wider text-slate-600")}>
                  <tr className="bg-slate-200">
                    <th className={frozenDenseColumn({ isHeader: true, surface: "bg-slate-200", className: "min-w-52 border-b border-r border-slate-300 px-3 py-1.5" })}>
                      Team
                    </th>
                    {positions.map((position) => (
                      <th
                        key={position}
                        colSpan={2}
                        className="border-b border-r border-slate-300 px-2 py-1.5 text-center"
                      >
                        {position}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-100">
                    <th className={frozenDenseColumn({ isHeader: true, surface: "bg-slate-100", className: "border-b border-r border-slate-300 px-3 py-1.5" })}>
                      <span className="text-[9px] font-medium normal-case text-slate-500">
                        {season} season · pts allowed per game
                      </span>
                    </th>
                    {positions.map((position) => (
                      <FragmentHeaders key={position} />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((team) => (
                    <tr key={team.abbr} className="hover:bg-slate-50">
                      <td className={frozenDenseColumn({ surface: "bg-white", className: "border-b border-r border-slate-200 px-3 py-1.5" })}>
                        <div className="flex min-w-0 items-center gap-2">
                          <TeamLogo name={team.abbr.toUpperCase()} logo={nflLogoUrl(team.abbr)} className="h-5 w-5" />
                          <span className="truncate text-[12px] font-bold text-slate-950">{team.name}</span>
                        </div>
                      </td>
                      {positions.map((position) => {
                        const entry = team.byPosition[position];
                        const background = entry ? getRankGradientColor(entry.rank, POINTS_ALLOWED_TEAM_COUNT) : undefined;
                        return [
                          <td
                            key={`${position}-rk`}
                            style={background ? { backgroundColor: background } : undefined}
                            className="border-b border-slate-100 px-2 py-1.5 text-center text-[11px] font-bold tabular-nums text-slate-800"
                          >
                            {entry?.rank ?? "–"}
                          </td>,
                          <td
                            key={`${position}-pa`}
                            className="border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] tabular-nums text-slate-600"
                          >
                            {entry?.pointsAllowed.toFixed(1) ?? "–"}
                          </td>,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </DenseTableScroller>
          ) : (
            <CurrentSeasonStatus loading={current.loading} />
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-600 sm:px-5">
          {season === 2025 ? (
            <>
              <strong className="text-slate-900">Source:</strong> FantasyPros fantasy points allowed,
              2025 actual season (weeks 1-17), averaged per game. This is historical data — it is not a
              2026 projection, and the research board labels it 2025 wherever it appears.
            </>
          ) : (
            <>
              <strong className="text-slate-900">Source:</strong> nflverse 2026 player stats, scored as
              full PPR and averaged per game. Kickers and defenses are not covered. For last 5 and last 8
              game splits, see{" "}
              <Link to="/nfl/fantasy-points-allowed" className="font-semibold text-sky-700 underline">
                NFL fantasy points allowed
              </Link>
              .
            </>
          )}
        </section>
      </div>
    </>
  );
}

function FragmentHeaders() {
  return (
    <>
      <th className="min-w-12 border-b border-slate-200 px-2 py-1.5 text-center">Rk</th>
      <th className="min-w-14 border-b border-r border-slate-200 px-2 py-1.5 text-center">PA/G</th>
    </>
  );
}

/** Shown while the 2026 feed loads, or if it cannot be read. Never substitutes 2025. */
function CurrentSeasonStatus({ loading }: { loading: boolean }) {
  return (
    <p role="status" className="px-4 py-16 text-center text-sm text-slate-600">
      {loading ? "Loading 2026 points allowed…" : "2026 points allowed could not be loaded. Try again shortly, or switch to 2025."}
    </p>
  );
}
