/**
 * JKB game breakdown on the "JKB Picks" matchup tab (docs/features/nfl-jkb-breakdowns.md).
 *
 * Presentation only: every value comes from the owner's weekly report, imported to
 * public/data/nfl/<season>/jkb-breakdowns/<gameId>.json. Nothing is recomputed here.
 * The report is a dated research snapshot, so the date and the "verify the line and
 * final injuries" caveat are always shown next to the picks.
 */
import { Link } from "react-router-dom";
import { PICK_OF_THE_WEEK_PATH } from "@/components/nfl/PickOfTheWeekCard";
import {
  decisionLabel,
  formatPrice,
  formatRecord,
  formatReportDate,
  formatSpread,
  type JkbBreakdownGame,
  type JkbDecision,
  type JkbRecordLine,
  type JkbTeam,
  type NflJkbBreakdownArtifact,
} from "@/lib/nfl/jkbBreakdown";

const DECISION_STYLE: Record<JkbDecision, string> = {
  bet: "bg-emerald-700 text-white",
  conditional_bet: "bg-emerald-100 text-emerald-900 ring-1 ring-emerald-700",
  lean: "bg-amber-100 text-amber-900 ring-1 ring-amber-600",
  pass: "bg-slate-200 text-slate-700",
};

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-xs font-black uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

function DecisionBadge({ decision }: { decision: JkbDecision }) {
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-black tracking-wide ${DECISION_STYLE[decision]}`}>{decisionLabel(decision)}</span>;
}

function PickCard({ label, pick, decision, confidence, condition, testId, pickOfTheWeek = false }: { label: string; pick: string; decision: JkbDecision; confidence: number; condition: string; testId: string; pickOfTheWeek?: boolean }) {
  return (
    <div data-testid={testId} className={`rounded-lg border bg-white p-3 ${pickOfTheWeek ? "border-2 border-cyan-600" : "border-slate-300"}`}>
      {pickOfTheWeek && (
        <Link to={PICK_OF_THE_WEEK_PATH} data-testid="jkb-breakdown-potw-badge" className="mb-1 inline-block rounded bg-cyan-600 px-1.5 py-0.5 text-[11px] font-black tracking-wide text-white no-underline">
          JKB PICK OF THE WEEK
        </Link>
      )}
      <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-black tabular-nums text-slate-950">{pick}</p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-[12px] font-semibold text-slate-700">
        <DecisionBadge decision={decision} />
        <span>Confidence {confidence}/10</span>
      </p>
      <p className="mt-1 text-[12px] leading-5 text-slate-600">Only at: {condition}</p>
    </div>
  );
}

const signed = (v: number | null | undefined, digits = 3) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(digits)}`);
const pct = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v}%`);
const ranked = (v: number | null | undefined, rank: number | null | undefined) => (v === null || v === undefined ? "—" : rank ? `${v} (#${rank})` : `${v}`);

const TRADITIONAL_ROWS: { key: string; label: string }[] = [
  { key: "Points/Game", label: "Points/game" },
  { key: "Yards/Game", label: "Yards/game" },
  { key: "Rush Yards/Game", label: "Rush yards/game" },
  { key: "Pass Yards/Game", label: "Pass yards/game" },
  { key: "3D Conversion %", label: "3rd-down conversion %" },
  { key: "RZ Scoring % (TD)", label: "Red-zone TD %" },
  { key: "QB Sacked %", label: "Sack % (allowed / made)" },
];

const ADVANCED_ROWS: { key: string; label: string; format: (v: number | null | undefined) => string }[] = [
  { key: "EPA per play", label: "EPA per play", format: (v) => signed(v) },
  { key: "EPA per dropback", label: "EPA per dropback", format: (v) => signed(v) },
  { key: "EPA per rush", label: "EPA per rush", format: (v) => signed(v) },
  { key: "Success rate", label: "Success rate", format: pct },
  { key: "Explosive-play rate", label: "Explosive-play rate", format: pct },
];

function EfficiencyTable({ away, home }: { away: JkbTeam; home: JkbTeam }) {
  const head = [`${away.code} off`, `${home.code} def`, `${home.code} off`, `${away.code} def`];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-[12px]">
        <caption className="sr-only">Season efficiency, each offense next to the defense it faces</caption>
        <thead>
          <tr className="text-left text-[11px] font-black uppercase tracking-wide text-slate-500">
            <th scope="col" className="py-1 pr-2">Metric</th>
            {head.map((h) => (
              <th key={h} scope="col" className="py-1 pr-2">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums text-slate-800">
          {TRADITIONAL_ROWS.map(({ key, label }) => {
            const a = away.traditional[key] ?? {};
            const h = home.traditional[key] ?? {};
            return (
              <tr key={key} className="border-t border-slate-200">
                <th scope="row" className="py-1 pr-2 text-left font-bold">{label}</th>
                <td className="py-1 pr-2">{ranked(a.offense, a.offense_rank)}</td>
                <td className="py-1 pr-2">{ranked(h.defense, h.defense_rank)}</td>
                <td className="py-1 pr-2">{ranked(h.offense, h.offense_rank)}</td>
                <td className="py-1 pr-2">{ranked(a.defense, a.defense_rank)}</td>
              </tr>
            );
          })}
          {ADVANCED_ROWS.map(({ key, label, format }) => (
            <tr key={key} className="border-t border-slate-200">
              <th scope="row" className="py-1 pr-2 text-left font-bold">{label}</th>
              <td className="py-1 pr-2">{format(away.advanced[key])}</td>
              <td className="py-1 pr-2">{format(home.advanced[`${key} allowed`])}</td>
              <td className="py-1 pr-2">{format(home.advanced[key])}</td>
              <td className="py-1 pr-2">{format(away.advanced[`${key} allowed`])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] leading-4 text-slate-500">
        Turnover margin/game: {away.code} {signed(away.traditional["TO Margin/Game"]?.value, 1)}; {home.code} {signed(home.traditional["TO Margin/Game"]?.value, 1)}. Schedule strength rank: {away.code} {away.strength_of_schedule_rank ?? "—"}; {home.code} {home.strength_of_schedule_rank ?? "—"} (lower = tougher). Higher offensive EPA is better; lower EPA allowed is better.
      </p>
    </div>
  );
}

function SplitRow({ label, line }: { label: string; line: JkbRecordLine }) {
  return (
    <tr className="border-t border-slate-200">
      <th scope="row" className="py-1 pr-2 text-left font-bold">{label} (n={line.games})</th>
      <td className="py-1 pr-2">{formatRecord(line.wins, line.losses, line.ties)}</td>
      <td className="py-1 pr-2">{formatRecord(line.ats_wins, line.ats_losses, line.ats_pushes)}</td>
      <td className="py-1 pr-2">{line.points_for_per_game ?? "—"}</td>
      <td className="py-1">{line.points_against_per_game ?? "—"}</td>
    </tr>
  );
}

function FormTable({ away, home }: { away: JkbTeam; home: JkbTeam }) {
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-[12px]">
          <caption className="sr-only">Home, away and recent form</caption>
          <thead>
            <tr className="text-left text-[11px] font-black uppercase tracking-wide text-slate-500">
              <th scope="col" className="py-1 pr-2">Split</th>
              <th scope="col" className="py-1 pr-2">SU</th>
              <th scope="col" className="py-1 pr-2">ATS</th>
              <th scope="col" className="py-1 pr-2">PF/G</th>
              <th scope="col" className="py-1">PA/G</th>
            </tr>
          </thead>
          <tbody className="tabular-nums text-slate-800">
            {[away, home].flatMap((team) => [
              <SplitRow key={`${team.code}-h`} label={`${team.code} home`} line={team.home_away_splits.home} />,
              <SplitRow key={`${team.code}-a`} label={`${team.code} away`} line={team.home_away_splits.away} />,
              <SplitRow key={`${team.code}-l`} label={`${team.code} last 5`} line={team.recent_form} />,
            ])}
          </tbody>
        </table>
      </div>
      {[away, home].map((team) => (
        <p key={team.code} className="text-[12px] leading-5 text-slate-700">
          <span className="font-bold">{team.code} last five:</span>{" "}
          {team.recent_games.map((g) => `W${g.week} ${g.venue === "away" ? "at " : g.venue === "neutral" ? "vs (neutral) " : "vs "}${g.opponent} ${g.pf}-${g.pa} (${g.result})`).join(" • ")}
        </p>
      ))}
      <p className="text-[11px] leading-4 text-slate-500">True home/away splits exclude international neutral-site games. ATS records use one provider&apos;s closing lines.</p>
    </div>
  );
}

function MarketTable({ game }: { game: JkbBreakdownGame }) {
  const { reference, opening, sportsbook_quote: quote, betting_splits: splits } = game.market;
  const rows: [string, string, string, string, string][] = [
    ["Reference board", formatSpread(reference.away_spread), formatSpread(reference.home_spread), reference.total?.toString() ?? "—", "—"],
    [opening.book ? `Opening: ${opening.book}` : "Opening", formatSpread(opening.away_spread), formatSpread(opening.home_spread), opening.total?.toString() ?? "—", "—"],
    [
      quote.book?.split(" (")[0] ?? "Sportsbook quote",
      `${formatSpread(quote.away_spread)} (${formatPrice(quote.away_spread_price)})`,
      `${formatSpread(quote.home_spread)} (${formatPrice(quote.home_spread_price)})`,
      quote.total === null ? "—" : `${quote.total} O${formatPrice(quote.over_price)} / U${formatPrice(quote.under_price)}`,
      `${formatPrice(quote.away_moneyline)} / ${formatPrice(quote.home_moneyline)}`,
    ],
  ];
  return (
    <div className="space-y-1">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-[12px]">
          <caption className="sr-only">Market snapshot</caption>
          <thead>
            <tr className="text-left text-[11px] font-black uppercase tracking-wide text-slate-500">
              <th scope="col" className="py-1 pr-2">Source</th>
              <th scope="col" className="py-1 pr-2">{game.away.code} spread</th>
              <th scope="col" className="py-1 pr-2">{game.home.code} spread</th>
              <th scope="col" className="py-1 pr-2">Total</th>
              <th scope="col" className="py-1">Moneyline ({game.away.code} / {game.home.code})</th>
            </tr>
          </thead>
          <tbody className="tabular-nums text-slate-800">
            {rows.map(([source, ...cells]) => (
              <tr key={source} className="border-t border-slate-200">
                <th scope="row" className="py-1 pr-2 text-left font-bold">{source}</th>
                {cells.map((c, i) => (
                  <td key={i} className="py-1 pr-2">{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {splits.length > 0 && (
        <p className="text-[12px] leading-5 text-slate-700">
          <span className="font-bold">Public splits (tickets / handle):</span>{" "}
          {splits.map((s) => `${s.selection} ${s.tickets_percent ?? "—"}% / ${s.handle_percent ?? "—"}%`).join(" • ")}
        </p>
      )}
      <p className="text-[11px] leading-4 text-slate-500">Prices are from the research snapshot and will have moved. Public betting percentages are source-specific and do not establish sharp action.</p>
    </div>
  );
}

export default function MatchupJkbBreakdown({ artifact }: { artifact: NflJkbBreakdownArtifact }) {
  const { game } = artifact;
  const { away, home, prediction, ats, total, analysis } = game;
  const snapshot = formatReportDate(artifact.researchDate);
  return (
    <article aria-labelledby="jkb-breakdown-heading" data-testid="jkb-breakdown" className="space-y-5 rounded-xl border border-slate-300 bg-white p-3 sm:p-4">
      <header className="space-y-1">
        <h2 id="jkb-breakdown-heading" className="text-base font-black tracking-tight text-slate-950">JKB Breakdown: {away.name} at {home.name}</h2>
        <p className="text-[12px] text-slate-600">{game.venue} • Week {artifact.week} • {away.code} {formatRecord(away.season_record.wins, away.season_record.losses, away.season_record.ties)} vs {home.code} {formatRecord(home.season_record.wins, home.season_record.losses, home.season_record.ties)}</p>
        <p data-testid="jkb-breakdown-snapshot" className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] font-semibold leading-5 text-amber-900">
          Research snapshot: {snapshot}{game.quality.status === "preliminary" ? " (preliminary)" : ""}. Lines, prices and injury designations may have changed since. Verify the current line and the final injury report before acting.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div data-testid="jkb-breakdown-projection" className="rounded-lg border border-slate-300 bg-slate-50 p-3">
          <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">Projection</p>
          <p className="mt-1 text-lg font-black tabular-nums text-slate-950">{away.code} {prediction.away_score} – {home.code} {prediction.home_score}</p>
          <p className="mt-1 text-[12px] leading-5 text-slate-600">Fair line {home.code} {formatSpread(prediction.fair_home_spread)} • Fair total {prediction.fair_total}</p>
        </div>
        <PickCard testId="jkb-breakdown-ats" label="Spread" pick={`${ats.team} ${formatSpread(ats.line)}`} decision={ats.decision} confidence={ats.confidence_out_of_10} condition={ats.price_and_line_condition} pickOfTheWeek={artifact.pickOfTheWeek === "ats"} />
        <PickCard testId="jkb-breakdown-total" label="Total" pick={`${total.direction} ${total.line}`} decision={total.decision} confidence={total.confidence_out_of_10} condition={total.price_and_line_condition} pickOfTheWeek={artifact.pickOfTheWeek === "total"} />
      </div>

      <Section id="jkb-verdict" title="Verdict">
        <p className="text-sm leading-6 text-slate-800">{analysis.recommendation_rationale}</p>
        <p className="text-[12px] leading-5 text-slate-700"><span className="font-bold">Line sensitivity:</span> {analysis.line_sensitivity}</p>
      </Section>

      <Section id="jkb-matchup" title="Matchup analysis">
        <p className="text-sm leading-6 text-slate-800"><span className="font-bold">{away.code} offense vs {home.code} defense:</span> {analysis.away_offense_vs_home_defense}</p>
        <p className="text-sm leading-6 text-slate-800"><span className="font-bold">{home.code} offense vs {away.code} defense:</span> {analysis.home_offense_vs_away_defense}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-slate-800">
          {analysis.keys.map((k) => (
            <li key={k}>{k}</li>
          ))}
        </ul>
        <p className="text-[12px] leading-5 text-slate-700"><span className="font-bold">Unit advantages:</span> {analysis.unit_edge_matrix}</p>
      </Section>

      <Section id="jkb-cases" title="The case for each side and each total">
        <dl className="grid gap-2 text-sm leading-6 text-slate-800 sm:grid-cols-2">
          {[
            ["Favorite", analysis.case_favorite],
            ["Underdog", analysis.case_underdog],
            ["Over", analysis.case_over],
            ["Under", analysis.case_under],
          ].map(([term, text]) => (
            <div key={term} className="rounded-lg border border-slate-200 p-2">
              <dt className="text-[11px] font-black uppercase tracking-wide text-slate-500">{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="jkb-availability" title="Availability, rest & conditions">
        <dl className="space-y-1 text-sm leading-6 text-slate-800">
          <div><dt className="inline font-bold">Quarterbacks: </dt><dd className="inline">{analysis.quarterbacks}</dd></div>
          <div><dt className="inline font-bold">Injury watch: </dt><dd className="inline">{analysis.injuries}</dd></div>
          <div><dt className="inline font-bold">Rest & travel: </dt><dd className="inline">{analysis.rest_and_travel}</dd></div>
          <div><dt className="inline font-bold">Weather: </dt><dd className="inline">{analysis.weather}</dd></div>
        </dl>
      </Section>

      <Section id="jkb-market" title="Market snapshot">
        <MarketTable game={game} />
      </Section>

      <Section id="jkb-efficiency" title="Season efficiency">
        <EfficiencyTable away={away} home={home} />
      </Section>

      <Section id="jkb-form" title="Home / away & recent form">
        <FormTable away={away} home={home} />
      </Section>

      <details className="rounded-lg border border-slate-200 p-2 text-[12px] leading-5 text-slate-700">
        <summary className="cursor-pointer font-bold text-slate-800">Sources, limitations & method</summary>
        <div className="mt-2 space-y-2">
          <ul className="list-disc space-y-0.5 pl-5">
            {game.sources.map((s) => (
              <li key={s.id}>
                <a className="underline" href={s.url} rel="noreferrer" target="_blank">{s.label}</a>
                {s.retrieved_date ? ` (retrieved ${formatReportDate(s.retrieved_date)})` : ""}
              </li>
            ))}
          </ul>
          {game.quality.missing_or_unsettled.length > 0 && (
            <div>
              <p className="font-bold">Limitations</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {game.quality.missing_or_unsettled.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          <p>
            {prediction.method}
            {artifact.methodology.confidence ? ` ${artifact.methodology.confidence}` : ""}
            {!artifact.jkbProjectionsUsed ? " This breakdown does not use the JKB model projections shown elsewhere on this page." : ""}
          </p>
        </div>
      </details>
    </article>
  );
}
