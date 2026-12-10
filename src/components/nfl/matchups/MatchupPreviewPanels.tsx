/**
 * NFL preview engine, Layer 1 panels on the matchup page.
 *
 * Presentation only: every number comes from public/data/nfl/<season>/preview-context.json,
 * computed in code by scripts/build-nfl-preview-packets.ts. No pick, projection or
 * JKB model value appears here. Unavailable data is labelled, never zero-filled.
 */
import {
  describeLineMovement,
  describeRest,
  describeWeather,
  formatAts,
  formatRecord,
  formatSpread,
  type PreviewGameContext,
  type PreviewSplit,
  type PreviewTeamForm,
} from "@/lib/nfl/previewContext";

type TeamLabel = { abbr: string; teamName: string };

function formatTime(iso: string | null): string {
  if (!iso) return "unknown time";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown time";
  return `${d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET`;
}

function Card({ id, title, subtitle, children }: { id: string; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-slate-300 bg-white p-3 sm:p-4">
      <h2 id={id} className="text-sm font-black tracking-tight text-slate-950">{title}</h2>
      {subtitle && <p className="mt-0.5 text-[11px] leading-4 text-slate-500">{subtitle}</p>}
      <div className="mt-2 space-y-2 text-sm text-slate-800">{children}</div>
    </section>
  );
}

/** Overview tab: rest and travel, weather, and line movement. */
export function MatchupPreviewSituation({ context, away, home }: { context: PreviewGameContext; away: TeamLabel; home: TeamLabel }) {
  const { rest, weather, lineMovement } = context;
  return (
    <Card id="preview-situation-heading" title="Rest, Weather & Line Movement" subtitle={`Computed ${formatTime(context.builtAt)}. Descriptive, not a recommendation.`}>
      <div>
        <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">Rest</h3>
        <p>{describeRest(away.teamName, rest.away)} {describeRest(home.teamName, rest.home)}</p>
        {rest.restDifferential != null && rest.restDifferential !== 0 && (
          <p className="text-slate-600">{rest.restDifferential > 0 ? home.teamName : away.teamName} has {Math.abs(rest.restDifferential)} more day{Math.abs(rest.restDifferential) === 1 ? "" : "s"} of rest.</p>
        )}
        {rest.divisionalGame && <p className="text-slate-600">Divisional game.</p>}
      </div>
      <div>
        <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">Weather</h3>
        <p data-testid="preview-weather">{describeWeather(weather)}</p>
        {weather.status === "forecast" && (
          <p className="text-[11px] text-slate-500">
            {weather.note} Source: <a className="underline" href={weather.sourceUrl} rel="noreferrer" target="_blank">National Weather Service</a>, forecast updated {formatTime(weather.forecastUpdatedAt)}.
          </p>
        )}
      </div>
      <div>
        <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">Line movement</h3>
        <p data-testid="preview-line-movement">{describeLineMovement(lineMovement, home.abbr.toUpperCase())}</p>
        {lineMovement.status === "available" && (
          <p className="text-[11px] text-slate-500">
            {lineMovement.sportsbook ?? "Sportsbook unknown"}; earliest JKB capture {formatTime(lineMovement.firstObserved.observedAt)}, which is not a verified opening line.
            {lineMovement.totalMove != null && lineMovement.current.total != null && ` Total ${lineMovement.current.total} (${lineMovement.totalMove > 0 ? "+" : ""}${lineMovement.totalMove} since first capture).`}
          </p>
        )}
      </div>
    </Card>
  );
}

function SplitRow({ label, split }: { label: string; split: PreviewSplit }) {
  return (
    <tr className="border-t border-slate-200">
      <th scope="row" className="py-1 pr-2 text-left font-bold">{label}</th>
      <td className="py-1 pr-2 tabular-nums">{split.games ? formatRecord(split.su) : "—"}</td>
      <td className="py-1 pr-2 tabular-nums">{split.games ? formatAts(split.ats) : "—"}</td>
      <td className="py-1 pr-2 tabular-nums">{split.pointsFor ?? "—"}</td>
      <td className="py-1 tabular-nums">{split.pointsAgainst ?? "—"}</td>
    </tr>
  );
}

function FormTable({ team, form }: { team: TeamLabel; form: PreviewTeamForm }) {
  if (form.games.length === 0) return <p>{team.teamName}: no completed games yet.</p>;
  return (
    <div>
      <p className="font-bold">
        {team.teamName}: {formatRecord(form.window.su)} straight up, {formatAts(form.window.ats)} ATS over the last {form.window.games}. Scoring {form.window.pointsFor} and allowing {form.window.pointsAgainst} per game (season: {form.season.pointsFor} and {form.season.pointsAgainst}).
        {form.opponentsWinPct != null && ` Those opponents have won ${(form.opponentsWinPct * 100).toFixed(1)}% of their games.`}
      </p>
      <div className="overflow-x-auto">
        <table className="mt-1 w-full min-w-[28rem] text-xs">
          <thead className="text-left text-slate-500">
            <tr><th className="py-1 pr-2">Wk</th><th className="py-1 pr-2">Opponent</th><th className="py-1 pr-2">Result</th><th className="py-1 pr-2">Line</th><th className="py-1">ATS</th></tr>
          </thead>
          <tbody>
            {form.games.map((g) => (
              <tr key={g.gameId} className="border-t border-slate-200">
                <td className="py-1 pr-2 tabular-nums">{g.week}</td>
                <td className="py-1 pr-2">{g.venue === "away" ? "at " : g.venue === "neutral" ? "vs " : ""}{g.opponent.toUpperCase()} <span className="text-slate-500">({formatRecord(g.opponentRecord)})</span></td>
                <td className="py-1 pr-2 tabular-nums">{g.result} {g.pointsFor}-{g.pointsAgainst}</td>
                <td className="py-1 pr-2 tabular-nums">{formatSpread(g.closingSpread)}</td>
                <td className="py-1">{g.ats ?? "no line"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Game Trends tab: home/away splits and last-5 form. */
export function MatchupPreviewSplitsAndForm({ context, away, home }: { context: PreviewGameContext; away: TeamLabel; home: TeamLabel }) {
  const rows: { team: TeamLabel; venueLabel: string; venue: "home" | "away"; splits: PreviewGameContext["splits"]["home"] }[] = [
    { team: away, venueLabel: "Away", venue: "away", splits: context.splits.away },
    { team: home, venueLabel: "Home", venue: "home", splits: context.splits.home },
  ];
  return (
    <>
      <Card
        id="preview-splits-heading"
        title="Home/Away Splits"
        subtitle="Regular-season games before this kickoff. ATS uses the last line JKB captured before each kickoff. Points are per game. Small samples are not predictive."
      >
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map(({ team, venueLabel, venue, splits }) => (
            <div key={team.abbr} className="overflow-x-auto">
              <table className="w-full text-xs">
                <caption className="pb-1 text-left text-sm font-black text-slate-950">{team.teamName} <span className="font-bold text-slate-500">(plays {venueLabel.toLowerCase()} here)</span></caption>
                <thead className="text-left text-slate-500">
                  <tr><th className="py-1 pr-2">Split</th><th className="py-1 pr-2">SU</th><th className="py-1 pr-2">ATS</th><th className="py-1 pr-2">PF</th><th className="py-1">PA</th></tr>
                </thead>
                <tbody>
                  <SplitRow label={`${venueLabel} (this venue)`} split={splits[venue]} />
                  <SplitRow label={venue === "home" ? "Away" : "Home"} split={splits[venue === "home" ? "away" : "home"]} />
                  {splits.neutral.games > 0 && <SplitRow label="Neutral site" split={splits.neutral} />}
                  <SplitRow label="Overall" split={splits.overall} />
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </Card>
      <Card id="preview-form-heading" title="Recent Form (Last 5)" subtitle="Opponent records are as of this preview. Recent results describe what happened; they are not a forecast.">
        <FormTable team={away} form={context.form.away} />
        <FormTable team={home} form={context.form.home} />
      </Card>
    </>
  );
}
