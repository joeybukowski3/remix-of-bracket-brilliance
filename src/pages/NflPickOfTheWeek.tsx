/** /nfl/pick-of-the-week -- the JKB Pick of the Week, its graded history and the newsletter signup. */
import { Link } from "react-router-dom";
import SiteShell from "@/components/layout/SiteShell";
import NewsletterSignup from "@/components/NewsletterSignup";
import PickOfTheWeekCard, { PickResultBadge } from "@/components/nfl/PickOfTheWeekCard";
import { useJkbPickOfTheWeek } from "@/hooks/useJkbPickOfTheWeek";
import { usePageSeo } from "@/hooks/usePageSeo";
import { decisionLabel, formatPickRecord } from "@/lib/nfl/jkbPickOfTheWeek";

const SEASON = 2026;

export default function NflPickOfTheWeek() {
  usePageSeo({
    title: "JKB NFL Pick of the Week | Joe Knows Ball",
    description: "One NFL pick a week from Joe Knows Ball: the line, the reasoning, the conditions, and a public graded record.",
    path: "/nfl/pick-of-the-week",
  });
  const { artifact, loading } = useJkbPickOfTheWeek(SEASON);
  const graded = artifact ? artifact.record.w + artifact.record.l + artifact.record.p : 0;

  return (
    <SiteShell>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <header className="space-y-2">
          <p className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-500">NFL · {SEASON} season</p>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">JKB Pick of the Week</h1>
          <p className="text-sm leading-6 text-slate-700">
            One pick a week from the JKB game breakdowns, with the line it was made at, the reasoning and the conditions. Every pick is graded in public
            {artifact && graded > 0 ? `: ${formatPickRecord(artifact.record)} so far.` : "."}
          </p>
        </header>

        {loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : artifact && artifact.picks.length > 0 ? (
          <PickOfTheWeekCard artifact={artifact} />
        ) : (
          <p className="rounded-xl border border-slate-300 bg-white p-4 text-sm text-slate-700">The first Pick of the Week is coming soon. Sign up below to get it by email.</p>
        )}

        <NewsletterSignup source="pick-of-the-week-page" />

        {artifact && artifact.picks.length > 0 && (
          <section aria-labelledby="potw-history" className="space-y-2">
            <h2 id="potw-history" className="text-sm font-black uppercase tracking-wide text-slate-500">Every pick</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white">
              <table className="w-full min-w-[520px] text-[13px]">
                <caption className="sr-only">Every JKB Pick of the Week this season, newest first</caption>
                <thead>
                  <tr className="text-left text-[11px] font-black uppercase tracking-wide text-slate-500">
                    <th scope="col" className="px-3 py-2">Week</th>
                    <th scope="col" className="px-3 py-2">Game</th>
                    <th scope="col" className="px-3 py-2">Pick</th>
                    <th scope="col" className="px-3 py-2">Call</th>
                    <th scope="col" className="px-3 py-2">Final</th>
                    <th scope="col" className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums text-slate-800">
                  {artifact.picks.map((p) => (
                    <tr key={p.week} className="border-t border-slate-200">
                      <td className="px-3 py-2 font-bold">{p.week}</td>
                      <td className="px-3 py-2">{p.matchupPath ? <Link className="underline" to={`${p.matchupPath}#aiPicks`}>{p.away.code} at {p.home.code}</Link> : `${p.away.code} at ${p.home.code}`}</td>
                      <td className="px-3 py-2 font-bold">{p.selection}</td>
                      <td className="px-3 py-2">{decisionLabel(p.decision)} {p.confidence}/10</td>
                      <td className="px-3 py-2">{p.finalScore ? `${p.finalScore.away}-${p.finalScore.home}` : "—"}</td>
                      <td className="px-3 py-2"><PickResultBadge result={p.result} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] leading-4 text-slate-500">Graded at the line in each week&apos;s research snapshot, not the closing line.</p>
          </section>
        )}

        <p className="text-[11px] leading-4 text-slate-500">
          For research and entertainment. No pick is a guarantee. Bet only what you can afford to lose, and only where it is legal for you. Must be 21+. Gambling problem? Call 1-800-GAMBLER.
        </p>
      </main>
    </SiteShell>
  );
}
