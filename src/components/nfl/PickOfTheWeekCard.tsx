/**
 * The current JKB Pick of the Week, compact (homepage) or full (Pick of the Week page).
 * Values come straight from public/data/nfl/<season>/jkb-pick-of-the-week.json.
 */
import { Link } from "react-router-dom";
import { formatReportDate } from "@/lib/nfl/jkbBreakdown";
import { decisionLabel, formatPickRecord, resultLabel, type NflJkbPickOfTheWeekArtifact, type PickOfTheWeekEntry } from "@/lib/nfl/jkbPickOfTheWeek";

export const PICK_OF_THE_WEEK_PATH = "/nfl/pick-of-the-week";

function kickoffLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });
}

export function PickResultBadge({ result }: { result: PickOfTheWeekEntry["result"] }) {
  const style = { win: "bg-emerald-700 text-white", loss: "bg-red-700 text-white", push: "bg-slate-500 text-white", pending: "bg-slate-200 text-slate-700" }[result];
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-black tracking-wide ${style}`}>{resultLabel(result)}</span>;
}

export default function PickOfTheWeekCard({ artifact, variant = "full" }: { artifact: NflJkbPickOfTheWeekArtifact; variant?: "compact" | "full" }) {
  const pick = artifact.picks[0];
  if (!pick) return null;
  const compact = variant === "compact";
  const graded = artifact.record.w + artifact.record.l + artifact.record.p;
  return (
    <section
      aria-labelledby="potw-heading"
      data-testid="pick-of-the-week"
      className={compact ? "w-full rounded-[18px] border border-white/15 bg-white/8 px-4 py-4 text-left text-white backdrop-blur-sm sm:px-5" : "rounded-xl border border-slate-300 bg-white p-4 text-slate-900"}
    >
      <p className={`text-[11px] font-black uppercase tracking-[0.14em] ${compact ? "text-cyan-200" : "text-slate-500"}`}>JKB Pick of the Week · NFL Week {pick.week}</p>
      <h2 id="potw-heading" className={`mt-1 font-black ${compact ? "text-lg" : "text-2xl"}`}>
        {pick.selection}
        <span className={`ml-2 align-middle text-[12px] font-bold ${compact ? "text-white/80" : "text-slate-600"}`}>
          {pick.away.code} at {pick.home.code}
        </span>
      </h2>
      <p className={`mt-1 text-[12px] font-semibold ${compact ? "text-white/85" : "text-slate-700"}`}>
        {decisionLabel(pick.decision)} · Confidence {pick.confidence}/10 · {kickoffLabel(pick.kickoffAt)}
        {pick.result !== "pending" && (
          <>
            {" "}· <PickResultBadge result={pick.result} />
            {pick.finalScore && ` ${pick.away.code} ${pick.finalScore.away}, ${pick.home.code} ${pick.finalScore.home}`}
          </>
        )}
      </p>
      {!compact && <p className="mt-3 text-sm leading-6 text-slate-800">{pick.rationale}</p>}
      <p className={`mt-2 text-[12px] leading-5 ${compact ? "text-white/80" : "text-slate-600"}`}>Only at: {pick.condition}</p>
      <p className={`mt-1 text-[11px] leading-4 ${compact ? "text-white/65" : "text-slate-500"}`}>
        Research snapshot {formatReportDate(pick.researchDate)}. Lines move: check the current number before acting. Season record: {graded > 0 ? formatPickRecord(artifact.record) : "first pick pending"}.
      </p>
      <div className="mt-3 flex flex-wrap gap-3 text-[12px] font-black">
        {pick.matchupPath && (
          <Link to={`${pick.matchupPath}#aiPicks`} className={compact ? "text-cyan-200 underline" : "text-slate-900 underline"}>
            Full game breakdown
          </Link>
        )}
        {compact && (
          <Link to={PICK_OF_THE_WEEK_PATH} className="text-cyan-200 underline">
            All picks & record
          </Link>
        )}
      </div>
    </section>
  );
}
