import { useDeferredValue, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { FantasyPlayerIdentity, FANTASY_TABLE_BODY_CELL, FANTASY_TABLE_HEADER_CELL, FANTASY_TABLE_SHELL } from "@/components/fantasy/FantasyTable";
import { PositionRankBadge } from "@/components/fantasy/ParBoardCells";
import { NflFilterChips } from "@/components/nfl/ui/NflFilterBar";
import { DENSE_TABLE_HEAD_ROW, DENSE_TABLE_ROW, DenseTableScroller, frozenDenseColumn, stickyDenseHeader } from "@/components/ui/dense-table";
import { useRosCurrentRankings, type RosCurrentRankingsState } from "@/hooks/useRosCurrentRankings";
import type { FantasyPosition } from "@/lib/fantasy/rankings";
import { LONG_ABSENCE_WEEKS, PRESEASON_GAMES_WEIGHT, ROS_POSITIONS, type RosCurrentWeek } from "@/lib/fantasy/rosCurrent";
import { cn } from "@/lib/utils";

type PositionFilter = "ALL" | FantasyPosition;
const FILTERS: readonly PositionFilter[] = ["ALL", ...ROS_POSITIONS];
const HEAD = cn(FANTASY_TABLE_HEADER_CELL, "px-3 py-2 text-center");
const CELL = cn(FANTASY_TABLE_BODY_CELL, "px-3 py-2 text-center tabular-nums");

const formatWeeks = (weeks: readonly number[]) =>
  weeks.length === 1 ? `Week ${weeks[0]}` : `Weeks ${weeks[0]}–${weeks[weeks.length - 1]}`;

export default function RosCurrentBoard() {
  const state = useRosCurrentRankings();

  if (state.status !== "ready" || state.rows.length === 0) {
    const message = state.status === "loading" ? "Loading rest-of-season rankings…"
      : state.status === "error" ? "Rest-of-season rankings are unavailable right now. Please try again shortly."
        : "The regular season is over, so there are no weeks left to project.";
    return <section role="status" className={cn(FANTASY_TABLE_SHELL, "px-4 py-10 text-center text-sm text-slate-600")}>{message}</section>;
  }
  return <Board state={state} />;
}

function Board({ state }: { state: Extract<RosCurrentRankingsState, { status: "ready" }> }) {
  const { artifact, rows, hiddenCount, outIds, outWeek } = state;
  const [position, setPosition] = useState<PositionFilter>("ALL");
  const [query, setQuery] = useState("");
  const search = useDeferredValue(query.trim().toLowerCase());
  const visible = useMemo(() => rows.filter((row) =>
    (position === "ALL" || row.position === position) &&
    (!search || row.player.toLowerCase().includes(search) || row.team.includes(search))), [rows, position, search]);

  return (
    <section aria-labelledby="ros-board-title" className={FANTASY_TABLE_SHELL}>
      <div className="border-b border-slate-200 bg-slate-950 px-4 py-4 text-white sm:px-5">
        <h2 id="ros-board-title" className="text-base font-bold tracking-tight sm:text-lg">
          {formatWeeks(artifact.remainingWeeks)} projected points
        </h2>
        <p className="mt-1 text-xs leading-5 text-slate-300 sm:text-[13px]">
          Includes games through Week {artifact.statsThroughWeek}. Updates as new stats come in.
        </p>
      </div>

      <div className="space-y-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <NflFilterChips
            label="Position"
            options={FILTERS}
            value={position}
            onChange={setPosition}
            className="[&>button]:min-h-11 lg:[&>button]:min-h-0"
            formatOption={(item) => item === "ALL" ? "Overall" : item}
          />
          <div className="relative w-full lg:max-w-xs">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search rest-of-season rankings"
              placeholder="Search player or team"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-base text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500 lg:h-10 lg:text-sm"
            />
          </div>
        </div>
        <details className="text-xs leading-5 text-slate-600">
          <summary className="cursor-pointer font-semibold text-slate-800">How these rankings work</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Points per game blends this season's average with the August projection, which counts as {PRESEASON_GAMES_WEIGHT} games.</li>
            <li>Each week is nudged up or down for how many points that opponent allows to the position. Green is an easier matchup and red is a harder one.</li>
            <li>Overall rank compares each player with the typical waiver-level player at the same position in a 12-team league, so quarterbacks rank lower than their raw points.</li>
            <li>
              {hiddenCount} players are hidden because they are on injured reserve, off a roster, a backup quarterback, or ruled out and missing for {LONG_ABSENCE_WEEKS} weeks or more.
              A one-week absence is tagged but doesn't lower the projection.
            </li>
          </ul>
        </details>
      </div>

      {visible.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-slate-600">No players match your search.</p>
      ) : (
        <DenseTableScroller label="Rest-of-season fantasy rankings" className="max-h-[72vh]">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-xs">
            <thead className={stickyDenseHeader("bg-slate-100")}>
              <tr className={DENSE_TABLE_HEAD_ROW}>
                <th className={cn(HEAD, frozenDenseColumn({ isHeader: true, surface: "bg-slate-100" }), "min-w-48 text-left")}>Player</th>
                <th className={HEAD} title="Projected full-PPR points over the weeks left">Proj Pts</th>
                <th className={HEAD}>Pos Rk</th>
                <th className={HEAD} title="Projected points per game before matchups">Per Game</th>
                {artifact.remainingWeeks.map((week) => <th key={week} className={HEAD}>Wk {week}</th>)}
                <th className={HEAD} title="Points per game this season">Season Avg</th>
                <th className={HEAD} title="Points per game over the last five games played">Last 5</th>
                <th className={HEAD} title="Points per game projected in August">August</th>
                <th className={HEAD}>Games</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.playerId} className={cn(DENSE_TABLE_ROW, "bg-white")}>
                  <td className={cn(FANTASY_TABLE_BODY_CELL, frozenDenseColumn({ surface: "bg-white" }), "px-3 py-2")}>
                    <div className="flex items-center gap-2">
                      <span className="w-6 shrink-0 text-right font-black tabular-nums text-slate-950">
                        {position === "ALL" ? row.overallRank : row.positionRank}
                      </span>
                      <div className="min-w-0">
                        <FantasyPlayerIdentity player={row.player} team={row.team} />
                        {outIds.has(row.playerId) && (
                          <span className="text-[11px] font-semibold text-red-700">Out Wk {outWeek}</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className={cn(CELL, "text-sm font-black text-slate-950")}>{row.projectedPoints.toFixed(1)}</td>
                  <td className={CELL}><PositionRankBadge position={row.position} positionRank={row.positionRank} /></td>
                  <td className={cn(CELL, "font-bold text-slate-800")}>{row.projectedPpg.toFixed(1)}</td>
                  {row.weeks.map((week) => <MatchupCell key={week.week} week={week} />)}
                  <td className={CELL}>{row.seasonPpg.toFixed(1)}</td>
                  <td className={CELL}>{row.last5Ppg.toFixed(1)}</td>
                  <td className={cn(CELL, "text-slate-600")}>{row.preseasonPpg?.toFixed(1) ?? "N/A"}</td>
                  <td className={cn(CELL, "text-slate-600")}>{row.games}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DenseTableScroller>
      )}
    </section>
  );
}

function MatchupCell({ week }: { week: RosCurrentWeek }) {
  if (!week.opponent) return <td className={cn(CELL, "text-slate-600")}>Bye</td>;
  const ratio = week.matchupRatio ?? 1;
  const tone = ratio >= 1.05 ? "bg-emerald-100" : ratio <= 0.95 ? "bg-rose-100" : "";
  return (
    <td className={cn(CELL, "whitespace-nowrap", tone)}>
      <span className="text-slate-700">{week.homeAway === "away" ? "@" : "vs"} <span className="font-bold uppercase">{week.opponent}</span></span>{" "}
      <span className="font-bold text-slate-950">{week.points.toFixed(1)}</span>
    </td>
  );
}
