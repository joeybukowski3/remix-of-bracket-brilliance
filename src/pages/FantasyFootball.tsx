import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import FantasyRankingModeNav from "@/components/fantasy/FantasyRankingModeNav";
import FantasyParBoard from "@/components/fantasy/FantasyParBoard";
import RosCurrentBoard from "@/components/fantasy/RosCurrentBoard";
import NflPageHeader from "@/components/nfl/ui/NflPageHeader";
import { usePageSeo } from "@/hooks/usePageSeo";
import { getSeoMeta } from "@/lib/seo";
import { getDefaultFantasyRankingMode } from "@/lib/fantasy/rankingModes";
import { cn } from "@/lib/utils";
import FantasyWeeklyRankings from "@/pages/FantasyWeeklyRankings";

/** Fantasy landing page; Weekly is primary and ROS remains an explicit secondary mode. */
export default function FantasyFootball() {
  const [searchParams] = useSearchParams();
  const requestedMode = searchParams.get("view");
  const mode = requestedMode === "weekly" || requestedMode === "ros"
    ? requestedMode
    : getDefaultFantasyRankingMode();

  if (mode === "weekly") return <FantasyWeeklyRankings />;
  if (searchParams.get("board") === "preseason") return <PreseasonRankings />;
  return <RestOfSeasonRankings />;
}

function useRosSeo() {
  const seo = getSeoMeta("fantasy-football");
  usePageSeo({
    title: seo.title,
    description: seo.description,
    path: seo.path,
    noindex: seo.noindex ?? false,
  });
}

/** Current rest-of-season rankings, built from this season's games. */
function RestOfSeasonRankings() {
  useRosSeo();

  return (
    <>
      <FantasyRankingModeNav mode="ros" />
      <NflPageHeader
        eyebrow="Fantasy Football · Full PPR"
        title="2026 Rest-of-Season Rankings"
        description="Projected points for the fantasy weeks that are left, based on this season's games."
      />
      <div className="space-y-4">
        <RosCurrentBoard />
        <p className="text-xs text-slate-600">
          Looking for draft-day numbers?{" "}
          <Link to="/fantasy-football?view=ros&board=preseason" className="font-semibold text-sky-700 underline">See the August preseason board</Link>.
        </p>
      </div>
    </>
  );
}

/** August research board with PAR-derived position tiers, kept for reference. */
function PreseasonRankings() {
  useRosSeo();

  return (
    <>
      <FantasyRankingModeNav mode="ros" />
      <NflPageHeader
        eyebrow="Fantasy Football"
        title="2026 Preseason Rankings"
        description="Season Projection and Projected PPG for the full Joe Knows Ball research board. Approved PAR/G drives the long-term position order and draft-pool tiers; this is not a weekly matchup ranking."
      />

      <div className="space-y-4">
        <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
          <strong>Preseason projections.</strong> These numbers were set in August 2026 and do not include this
          season's games. For current numbers, see the{" "}
          <Link to="/fantasy-football?view=ros" className="font-semibold underline">rest-of-season rankings</Link>.
        </p>
        <FantasyParBoard />

        <MethodologySection />
      </div>
    </>
  );
}

/** One-line methodology summary that expands to the full three-part explanation. */
function MethodologySection() {
  const [expanded, setExpanded] = useState(false);

  return (
    <section aria-labelledby="par-method-heading" className="rounded-lg border border-slate-200 bg-white px-4 py-3 sm:px-5">
      <h2 id="par-method-heading" className="text-sm font-bold text-slate-900">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="flex w-full items-center gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", expanded && "rotate-180")} />
          <span>How this board is built</span>
          <span className="truncate text-xs font-normal text-slate-500">
            — approved PAR/G sets draft-pool tiers and orders every position board.
          </span>
        </button>
      </h2>
      {expanded && (
        <div className="mt-3 grid gap-3 text-xs leading-5 text-slate-600 md:grid-cols-3">
          <p>
            <strong className="text-slate-900">Board universe:</strong> Every existing JKB-ranked QB, RB, WR and TE remains visible. Kickers and defenses are not yet tiered — they are excluded from validated PAR logic entirely.
          </p>
          <p>
            <strong className="text-slate-900">Tier signal:</strong> QB18, RB66, WR78 and TE18 are ranked by PAR/G within position. The approved PAR-rank boundaries determine tier membership.
          </p>
          <p>
            <strong className="text-slate-900">Board order:</strong> All four position boards — QB, RB, WR and TE — sort by projected PAR/G, with each position's tiers and colour cutoffs derived from its own distribution. The untiered outside pool keeps JKB position-rank order. Consensus position rank never assigns a tier.
          </p>
        </div>
      )}
    </section>
  );
}
