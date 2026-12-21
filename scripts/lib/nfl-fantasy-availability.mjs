/**
 * Current availability of every rostered QB/RB/WR/TE, published inside
 * matchup-injuries.json so the twice-daily injury refresh keeps it current.
 *
 * Exact-ID only: weekly_rosters.gsis_id joined to depth_charts.gsis_id and
 * injuries.gsis_id. Names are never matched.
 *
 *   active      on the 53-man roster (for a QB: the starter, or the next man up
 *               when the starter is out this week)
 *   out         on the roster, but ruled out or inactive for `week` only
 *   reserve     injured reserve or another reserve list
 *   off-roster  practice squad, released, traded away, retired, or last seen on
 *               a roster in an earlier week
 *   backup-qb   healthy QB who is not in line to start
 */
import { GAME_STATUS } from "./nfl-injury-sources.mjs";

const POSITIONS = new Set(["QB", "RB", "WR", "TE"]);
/** Depth charts and rosters abbreviate two clubs differently in some seasons. */
const normalizeTeam = (team) => (team === "LAR" ? "LA" : team === "WSH" ? "WAS" : team);

const onRoster = (row) => row.rosterStatus === "ACT" || row.rosterStatus === "INA";

/** The latest row per player; a same-week trade keeps the club that rosters him. */
function latestRosterRows(rosterRows) {
  const latest = new Map();
  for (const row of rosterRows) {
    const held = latest.get(row.gsisId);
    if (!held || row.week > held.week || (row.week === held.week && !onRoster(held) && onRoster(row))) {
      latest.set(row.gsisId, row);
    }
  }
  return latest;
}

/**
 * @param {object} input
 * @param {Array} input.rosterRows parsed weekly_rosters rows (parseRosterRows)
 * @param {Array} input.injuryRows parsed injury rows (parseInjuryRows)
 * @param {Array|null} input.depthRows raw depth_charts CSV rows, null when not cached
 * @param {number} input.week the reporting week `out` applies to
 */
export function buildFantasyAvailability({ rosterRows, injuryRows, depthRows, week }) {
  const latest = latestRosterRows(rosterRows);
  const teamWeek = new Map();
  for (const row of rosterRows) teamWeek.set(row.team, Math.max(teamWeek.get(row.team) ?? 0, row.week));

  const ruledOut = new Set(
    injuryRows
      .filter((row) => row.week === week && row.gameStatus === GAME_STATUS.OUT)
      .map((row) => row.gsisId)
  );
  const players = {};
  const quarterbacks = new Map();

  for (const [gsisId, row] of latest) {
    if (!POSITIONS.has(row.position)) continue;
    let status;
    if (row.week < teamWeek.get(row.team)) status = "off-roster";
    else if (row.reserveStatus != null) status = "reserve";
    else if (!onRoster(row)) status = "off-roster";
    else if (ruledOut.has(gsisId) || (row.rosterStatus === "INA" && row.week === week)) status = "out";
    else status = "active";
    players[gsisId] = status;
    if (row.position === "QB" && (status === "active" || status === "out")) {
      const team = normalizeTeam(row.team);
      quarterbacks.set(team, [...(quarterbacks.get(team) ?? []), gsisId]);
    }
  }

  const depthRank = new Map();
  for (const row of depthRows ?? []) {
    if (String(row.pos_abb).toUpperCase() !== "QB") continue;
    const rank = Number(row.pos_rank);
    if (Number.isInteger(rank)) depthRank.set(`${normalizeTeam(row.team)}|${row.gsis_id}`, rank);
  }
  for (const [team, ids] of quarterbacks) {
    const ranked = ids
      .filter((id) => depthRank.has(`${team}|${id}`))
      .sort((a, b) => depthRank.get(`${team}|${a}`) - depthRank.get(`${team}|${b}`));
    // No depth chart for this club: nobody is called a backup on a guess.
    if (ranked.length === 0) continue;
    const nextUp = ranked.find((id) => players[id] === "active");
    for (const id of ids) {
      if (id !== nextUp && players[id] === "active") players[id] = "backup-qb";
    }
  }

  return {
    week,
    depthChartAsOf: (depthRows ?? []).reduce((max, row) => (row.dt > max ? row.dt : max), "") || null,
    players,
  };
}
