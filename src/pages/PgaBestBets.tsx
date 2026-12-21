import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import SiteShell from "@/components/layout/SiteShell";
import PgaFreshnessStatusPanel from "@/components/pga/PgaFreshnessStatusPanel";
import SportsbookBar from "@/components/SportsbookBar";
import { usePageSeo } from "@/hooks/usePageSeo";
import { getSeoMeta } from "@/lib/seo";
import { getPgaScheduleSelection } from "@/lib/pga/pgaSchedule";
import { assessPgaFreshness } from "@/lib/pga/pgaFreshness";
import { getPgaFieldPending } from "@/lib/pga/pgaFieldPending";
import PgaFieldPendingNotice from "@/components/pga/PgaFieldPendingNotice";
import { ACTIVE_PGA_MODEL_TOURNAMENT } from "@/lib/pga/tournaments";
import { buildBreadcrumbSchema } from "@/lib/seo/pgaSeo";
import { PGA_MARKET_LABELS, marketOddsFor } from "@/lib/pga/marketOdds";
import PgaFieldCoverageNote, { type PgaFieldCoverage } from "@/components/pga/PgaFieldCoverageNote";

type BestBetPick = {
  player: string;
  tournamentRank: number;
  powerRank: number;
  topStats: string[];
  bullets: string[];
  risk?: string;
  angles?: string[];
  odds?: {
    outright?: string | null;
    top5?: string | null;
    top10?: string | null;
    top20?: string | null;
  } | null;
};

type ArticleSection = { heading: string; body: string };

type Article = {
  title: string;
  dek?: string;
  introduction: string;
  sections: ArticleSection[];
  conclusion: string;
};

type BestBetsPayload = {
  tournament: string;
  course: string;
  generatedAt: string;
  // V3 artifacts only (schemaVersion 3). Absent on legacy V2 artifacts,
  // which must keep rendering exactly as before -- see isModelLeansOnly.
  status?: string;
  reason?: string | null;
  preview?: {
    tournamentOverview: string;
    modelExplainer: string;
    pickApproach: string;
  } | null;
  valueBets?: Array<{
    player: string;
    market: string;
    americanOdds: string;
    modelRank: number;
    impliedProbability: string;
    modelEdge: string;
  }>;
  outrights: BestBetPick[];
  top5: BestBetPick[];
  top10: BestBetPick[];
  top20: BestBetPick[];
  article?: Article | null;
  methodologyNotes?: string[];
  dataLimitations?: string[];
  fieldCoverage?: PgaFieldCoverage | null;
};

const EMPTY_MESSAGE = "No current card available";
const EMPTY_DETAIL = "This week's analysis generates every Monday. Check back after the picks drop.";

const SECTIONS: Array<{
  key: keyof Pick<BestBetsPayload, "outrights" | "top5" | "top10" | "top20">;
  title: string;
  description: string;
  tierNote: string;
}> = [
  {
    key: "outrights",
    title: "Outright Winners",
    description: "High-upside leans using model rank and odds context.",
    tierNote: "Outright: High upside, higher variance - use small unit.",
  },
  {
    key: "top5",
    title: "Top 5 Finishes",
    description: "Mixed exposure - one anchor and a pair of high-end model signals.",
    tierNote: "Top 5: Elevated floor with win equity.",
  },
  {
    key: "top10",
    title: "Top 10 Finishes",
    description: "Higher-floor builds leaning on approach, short game, and clean scoring.",
    tierNote: "Top 10: Strong model floor - target around the number.",
  },
  {
    key: "top20",
    title: "Top 20 Finishes",
    description: "Higher-floor placement targets built around consistency, not volatility.",
    tierNote: "Top 20: Consistency lean - placement shortlist.",
  },
];

/**
 * Copy used instead of SECTIONS when the artifact's V3 `status` is
 * "model-leans-only" -- no verified sportsbook price backs any selection,
 * so none of this copy may say Best Bets, Outright Winners, value, EV,
 * edge, or sportsbook. See buildModelLeans/deriveV2CompatibilityFromLeans
 * in scripts/lib/pga-best-bets-schema.mjs for where these entries come from.
 */
const MODEL_LEANS_SECTIONS: Record<"outrights" | "top5" | "top10" | "top20", { title: string; description: string; tierNote: string }> = {
  outrights: {
    title: "Outright Model Leans",
    description: "Provisional model context only -- not an official recommendation.",
    tierNote: "Model Lean: provisional model context, no verified price behind this selection.",
  },
  top5: {
    title: "Top 5 Model Leans",
    description: "Provisional model context only -- not an official recommendation.",
    tierNote: "Model Lean: provisional model context, no verified price behind this selection.",
  },
  top10: {
    title: "Top 10 Model Leans",
    description: "Provisional model context only -- not an official recommendation.",
    tierNote: "Model Lean: provisional model context, no verified price behind this selection.",
  },
  top20: {
    title: "Top 20 Model Leans",
    description: "Provisional model context only -- not an official recommendation.",
    tierNote: "Model Lean: provisional model context, no verified price behind this selection.",
  },
};

function formatGeneratedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/New_York",
  }).format(date);
}

/**
 * Coerce every market array to a usable array before anything renders.
 *
 * The render path used `data?.[section.key].map(...)`, where optional chaining
 * short-circuits on `data` but NOT on the market array -- so a payload that
 * exists while missing one market threw and blanked the whole page. Legacy
 * artifacts written before schemaVersion 2 are exactly that shape.
 *
 * Normalization is per-market, so one malformed market can never suppress the
 * valid ones. Valid pick values are passed through untouched; only entries with
 * no usable player identifier are dropped, since those cannot be keyed or
 * labeled.
 */
export function normalizeBestBetsPayload(raw: unknown): BestBetsPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const payload = raw as Partial<BestBetsPayload> & Record<string, unknown>;

  const normalizeMarket = (value: unknown): BestBetPick[] =>
    Array.isArray(value)
      ? value.filter(
          (pick): pick is BestBetPick =>
            Boolean(pick) && typeof pick === "object" && typeof (pick as BestBetPick).player === "string"
            && (pick as BestBetPick).player.trim().length > 0,
        )
      : [];

  return {
    ...(payload as BestBetsPayload),
    outrights: normalizeMarket(payload.outrights),
    top5: normalizeMarket(payload.top5),
    top10: normalizeMarket(payload.top10),
    top20: normalizeMarket(payload.top20),
    valueBets: Array.isArray(payload.valueBets) ? payload.valueBets : [],
  };
}

function isEmpty(payload: BestBetsPayload | null) {
  if (!payload) return true;
  return SECTIONS.every(({ key }) => !payload[key]?.length);
}

function stripMarkdown(text: string) {
  return text.replace(/\*\*(.*?)\*\*/g, "$1");
}

function normalizeTournamentLabel(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Price for one market, or an explicit unavailable state.
 *
 * Renders a neutral chip rather than nothing when there is no price, so a card
 * without a number reads as complete instead of broken. It must never show
 * another market's price -- see marketOddsFor.
 */
function OddsBadge({ value, marketLabel }: { value?: string | null; marketLabel: string }) {
  if (!value) {
    return (
      <span
        className="rounded-full border border-dashed border-gray-300 bg-gray-50 px-3 py-1 text-sm font-semibold text-gray-500"
        data-testid="odds-unavailable"
        // The visible text omits the market because the card heading already
        // names it; screen readers get the market explicitly so the chip is
        // never an unattributed "Price unavailable".
        aria-label={`${marketLabel} price unavailable`}
      >
        Price unavailable
      </span>
    );
  }
  const positive = value.startsWith("+");
  return (
    <span
      className={
        positive
          ? "rounded-full border border-green-300 bg-green-100 px-3 py-1 text-lg font-bold text-green-800"
          : "rounded-full border border-gray-300 bg-gray-100 px-3 py-1 text-lg font-bold text-gray-700"
      }
      aria-label={`${marketLabel} price ${value}`}
    >
      {value}
    </span>
  );
}

function PreviewCard({ label, text }: { label: string; text: string }) {
  return (
    <article className="rounded-xl border border-gray-200 border-t-4 border-t-[#166534] bg-white p-4 shadow-sm">
      <div className="text-sm font-bold text-[#166534]">{label}</div>
      <p className="mt-3 text-sm leading-7 text-gray-700">{stripMarkdown(text)}</p>
    </article>
  );
}

function ValueBetCard({
  bet,
}: {
  bet: {
    player: string;
    market: string;
    americanOdds: string;
    modelRank: number;
    impliedProbability: string;
    modelEdge: string;
  };
}) {
  return (
    <article className="rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold tracking-[-0.03em] text-amber-950">{bet.player}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
              {bet.market}
            </span>
            <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
              Model #{bet.modelRank}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <div
          className={
            bet.americanOdds?.startsWith("+")
              ? "text-2xl font-bold text-green-800"
              : "text-2xl font-bold text-gray-700"
          }
        >
          {bet.americanOdds}
        </div>
        <div className="mt-1 text-sm text-amber-900/72">Market implied probability: {bet.impliedProbability}</div>
      </div>
      <p className="mt-3 text-sm leading-6 text-amber-950/84">Unvalidated model note: {bet.modelEdge}</p>
    </article>
  );
}

function PickCard({
  pick,
  tierNote,
  marketKey,
  isModelLean = false,
}: {
  pick: BestBetPick;
  tierNote: string;
  marketKey: "outrights" | "top5" | "top10" | "top20";
  // A Model Lean never had a price sought for it -- rendering an odds/
  // "price unavailable" chip here would imply market context that never
  // existed. See scripts/lib/pga-best-bets-schema.mjs's
  // deriveV2CompatibilityFromLeans, which always sets pick.odds to null.
  isModelLean?: boolean;
}) {
  // Strictly this market's price. The previous nested ternary fell back to the
  // outright number for every placement market, so a Top-20 card could render
  // an outright price as though it were a Top-20 price.
  const oddsValue = marketOddsFor(pick, marketKey);

  return (
    <article className="rounded-xl border border-gray-200 border-l-4 border-l-[#166534] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold tracking-[-0.03em] text-gray-900">{pick.player}</h3>
          {isModelLean ? (
            <div className="mt-3">
              <span
                className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800"
                data-testid="model-lean-badge"
              >
                Model Lean
              </span>
            </div>
          ) : (
            <div className="mt-3">
              <OddsBadge value={oddsValue} marketLabel={PGA_MARKET_LABELS[marketKey]} />
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <span className="rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-800">
              Tournament #{pick.tournamentRank}
            </span>
            <span className="rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-800">
              Power #{pick.powerRank}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {pick.topStats.map((stat) => (
          <span key={stat} className="rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-800">
            {stat}
          </span>
        ))}
      </div>

      {pick.angles?.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {pick.angles.map((angle) => (
            <span key={angle} className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              {angle}
            </span>
          ))}
        </div>
      ) : null}

      <ul className="mt-4 space-y-2">
        {pick.bullets.map((bullet) => (
          <li key={bullet} className="flex gap-2 text-sm leading-6 text-gray-700">
            <span className="mt-[8px] h-1.5 w-1.5 rounded-full bg-green-600" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>

      {pick.risk ? (
        <div className="mt-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-800">
          <span className="font-semibold">Main risk:</span> {pick.risk}
        </div>
      ) : null}

      <div className="mt-4 border-t border-gray-200 pt-3 text-xs italic text-gray-500">{tierNote}</div>
    </article>
  );
}

function ArticleView({ article }: { article: Article }) {
  return (
    <article className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
      <header className="space-y-1.5 border-b border-gray-200 pb-4">
        <h2 className="text-2xl font-semibold tracking-[-0.03em] text-gray-900 sm:text-3xl">{article.title}</h2>
        {article.dek ? <p className="text-sm text-gray-500">{article.dek}</p> : null}
      </header>
      <p className="text-sm leading-7 text-gray-700">{article.introduction}</p>
      {article.sections.map((section) => (
        <section key={section.heading}>
          <h3 className="text-base font-semibold text-gray-900">{section.heading}</h3>
          <p className="mt-1.5 text-sm leading-7 text-gray-700">{section.body}</p>
        </section>
      ))}
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Final Card</div>
        <p className="mt-1.5 text-sm leading-7 text-gray-800">{article.conclusion}</p>
      </div>
    </article>
  );
}

/**
 * Shown only when the artifact's V3 `status` is "model-leans-only" -- makes
 * explicit, in the UI, that no verified sportsbook prices were available and
 * that nothing below is an official Best Bet, EV figure, or value claim.
 * Required so a Model Leans week cannot read as a normal Best Bets week.
 */
function ModelLeansBanner({ reason }: { reason?: string | null }) {
  return (
    <section
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
      data-testid="model-leans-banner"
    >
      <div className="font-semibold">Model Leans this week -- no verified sportsbook prices</div>
      <p className="mt-1.5 leading-6">
        Verified sportsbook prices were not available for this tournament, so official Best Bets and expected-value
        calculations could not be produced. Everything below is a provisional Model Lean: deterministic model
        context only, not an official recommendation, a price, or a value claim.
      </p>
      {reason ? <p className="mt-1.5 text-xs text-amber-800/80">{reason}</p> : null}
    </section>
  );
}

function DataNotesFooter({ methodologyNotes, dataLimitations, generatedAt, fieldCoverage }: { methodologyNotes: string[]; dataLimitations: string[]; generatedAt?: string; fieldCoverage?: PgaFieldCoverage | null }) {
  if (!methodologyNotes.length && !dataLimitations.length && !fieldCoverage) return null;
  return (
    <section className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-xs leading-6 text-gray-600">
      <PgaFieldCoverageNote coverage={fieldCoverage} className="mb-1.5" />
      {methodologyNotes.length ? (
        <div>
          <span className="font-semibold text-gray-700">Methodology: </span>
          {methodologyNotes.join(" ")}
        </div>
      ) : null}
      {dataLimitations.length ? (
        <div className="mt-1.5">
          <span className="font-semibold text-gray-700">Data limitations: </span>
          {dataLimitations.join(" ")}
        </div>
      ) : null}
      {generatedAt ? <div className="mt-1.5 text-gray-400">Generated {formatGeneratedAt(generatedAt)}.</div> : null}
    </section>
  );
}

export default function PgaBestBets() {
  usePageSeo(getSeoMeta("pga-best-bets"));
  const scheduleSelection = getPgaScheduleSelection();
  const scheduleTournament = scheduleSelection.currentUpcoming;
  const fieldPending = getPgaFieldPending(scheduleTournament, false, scheduleSelection.referenceDate);
  const [data, setData] = useState<BestBetsPayload | null>(null);
  // Title falls back to the schedule, then to the artifact -- never to a
  // legacy featured tournament, which previously could title this page
  // "RBC Heritage 2026" whenever the artifact was missing.
  const fallbackTournamentName =
    scheduleTournament?.shortName
    || scheduleTournament?.name
    || data?.tournament
    || "This week's tournament";
  const fallbackCourseName = scheduleTournament?.courseName || data?.course || "";
  const [loading, setLoading] = useState(true);
  const freshness = useMemo(
    () => assessPgaFreshness(data, {
      payloadType: "best-bets",
      expectedEvent: scheduleTournament,
      asOf: scheduleSelection.referenceDate,
    }),
    [data, scheduleTournament, scheduleSelection.referenceDate],
  );
  const payloadMatchesTournament = data?.tournament
    ? normalizeTournamentLabel(data.tournament) === normalizeTournamentLabel(fallbackTournamentName)
    : false;
  const visibleTournamentName = payloadMatchesTournament ? data?.tournament ?? fallbackTournamentName : fallbackTournamentName;
  const visibleCourseName = payloadMatchesTournament ? data?.course ?? fallbackCourseName : fallbackCourseName;
  const seoTitle = `${visibleTournamentName} Best Bets & Model Picks`;
  const seoDescription = `Data-driven ${visibleTournamentName} picks for outrights, top 5, top 10, and top 20 markets${visibleCourseName ? ` at ${visibleCourseName}` : ""}. Built from Joe Knows Ball course-weighted golf models and updated tournament analysis.`;
  usePageSeo({
    title: seoTitle,
    description: seoDescription,
    path: "/pga/best-bets",
    structuredData: [
      buildBreadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "PGA", path: "/pga" },
        { name: "PGA Best Bets", path: "/pga/best-bets" },
      ]),
    ],
  });

  useEffect(() => {
    let cancelled = false;

    fetch("/data/pga/best-bets.json", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Missing best bets JSON.");
        return response.json();
      })
      .then((json) => {
        if (!cancelled) setData(normalizeBestBetsPayload(json));
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const hasContent = useMemo(() => !isEmpty(data), [data]);
  const hasCurrentCard = hasContent && freshness.isUsable;
  // V3-only. Absent (undefined) on every legacy V2 artifact, so legacy
  // payloads always take the unchanged, non-leans render path below.
  const isModelLeansOnly = data?.status === "model-leans-only";

  return (
    <SiteShell>
      <main className="site-page bg-gray-50 pb-16 pt-4 text-gray-900">
        <div className="site-container space-y-6">
          <div className="space-y-4">
            <SportsbookBar />
            <div className="border-b border-gray-200" />
          </div>

          <div className="sticky top-0 z-10 hidden rounded-xl border border-gray-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur md:flex md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="truncate text-lg font-semibold text-gray-900">{visibleTournamentName}</div>
              <div className="truncate text-sm text-gray-500">{visibleCourseName || "Course-weighted betting board"}</div>
            </div>
            <div className="text-xs text-gray-500">
              {data?.generatedAt ? `Generated ${formatGeneratedAt(data.generatedAt)}` : "Awaiting this week's board"}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-green-700/80">PGA Best Bets</div>
              <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em] text-gray-900 sm:text-4xl">
                {visibleTournamentName}
              </h1>
              <div className="mt-2 text-sm text-gray-500">
                {data?.generatedAt
                  ? `${visibleCourseName} | Generated ${formatGeneratedAt(data.generatedAt)}`
                  : `${visibleCourseName} | Course-weighted picks generated from the tournament model.`}
              </div>
              <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-600">
                This {visibleTournamentName} betting card uses the active tournament model to organize outrights,
                placement markets, and odds-context leans into a cleaner betting card for the week.
              </p>
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                {/* Only link the model room when it genuinely belongs to the
                    current schedule event. Otherwise /pga/model resolves to an
                    archived tournament, and this label would name the wrong one. */}
                {ACTIVE_PGA_MODEL_TOURNAMENT ? (
                  <Link to="/pga/model" className="font-semibold text-[#166534] hover:underline">
                    View {visibleTournamentName} model rankings
                  </Link>
                ) : (
                  <Link to="/pga" className="font-semibold text-[#166534] hover:underline">
                    View {visibleTournamentName} model rankings
                  </Link>
                )}
                <Link to="/pga/top-40-golf-picks" className="font-semibold text-[#166534] hover:underline">
                  Explore Top 40 golf picks
                </Link>
              </div>
            </div>

            <Link
              to="/pga"
              className="rounded-full bg-[#166534] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#14532d]"
            >
              Back to PGA Hub
            </Link>
          </div>

          {loading ? (
            <div className="rounded-xl border border-gray-200 bg-white px-4 py-8 text-sm text-gray-500 shadow-sm">
              Loading best bets analysis...
            </div>
          ) : !hasCurrentCard && fieldPending && !fieldPending.showWarnings ? (
            <PgaFieldPendingNotice pending={fieldPending}>
              Best bets are posted tournament week, once the official field is set.
            </PgaFieldPendingNotice>
          ) : !hasCurrentCard ? (
            <>
              <PgaFreshnessStatusPanel
                freshness={freshness}
                cleanTitle="Best bets card status"
                warningTitle="Best bets card needs review"
                actualLabel="Current card"
              />
              <div className="rounded-xl border border-gray-200 bg-white px-4 py-8 text-sm text-gray-500 shadow-sm">
                <div className="font-semibold text-gray-800">{EMPTY_MESSAGE}</div>
                <p className="mt-2">{EMPTY_DETAIL}</p>
              </div>
            </>
          ) : (
            <>
              <PgaFreshnessStatusPanel
                freshness={freshness}
                cleanTitle="Best bets card status"
                warningTitle="Best bets card needs review"
                actualLabel="Current card"
              />

              {isModelLeansOnly ? <ModelLeansBanner reason={data?.reason} /> : null}

              {data?.preview && payloadMatchesTournament ? (
                <section className="space-y-4">
                  <div>
                    <h2 className="text-2xl font-semibold tracking-[-0.03em] text-gray-900">Tournament Preview</h2>
                    <p className="mt-1 text-sm text-gray-500">{visibleTournamentName} course context, active model logic, and how the betting tiers are being handled this week.</p>
                  </div>
                  <div className="grid gap-4 md:grid-cols-3">
                    <PreviewCard label="The Tournament" text={data.preview.tournamentOverview} />
                    <PreviewCard label="How Our Model Works This Week" text={data.preview.modelExplainer} />
                    <PreviewCard label="How We're Approaching the Picks" text={data.preview.pickApproach} />
                  </div>
                </section>
              ) : null}

              {!isModelLeansOnly && Array.isArray(data?.valueBets) && data.valueBets.length ? (
                <section id="value" className="space-y-4 scroll-mt-24">
                  <div>
                    <h2 className="text-2xl font-semibold tracking-[-0.03em] text-amber-950">Odds Context</h2>
                    <p className="mt-1 text-sm text-amber-900/70">Model-ranked price context from the current board; not a validated edge calculation.</p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {data.valueBets.map((bet) => (
                      <ValueBetCard key={`${bet.player}-${bet.market}`} bet={bet} />
                    ))}
                  </div>
                </section>
              ) : null}

              {SECTIONS.map((section) => {
                // Guaranteed an array by normalizeBestBetsPayload.
                const picks = data?.[section.key] ?? [];
                // Model Leans copy replaces Best Bets/Outright Winners/tier
                // language entirely for a model-leans-only artifact -- see
                // MODEL_LEANS_SECTIONS.
                const copy = isModelLeansOnly ? MODEL_LEANS_SECTIONS[section.key] : section;
                return (
                  <section key={section.key} id={section.key} className="space-y-4 scroll-mt-24">
                    <div>
                      <h2 className="text-2xl font-semibold tracking-[-0.03em] text-gray-900">{copy.title}</h2>
                      <p className="mt-1 text-sm text-gray-500">{copy.description}</p>
                    </div>

                    {picks.length ? (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {picks.map((pick, pickIndex) => (
                          <PickCard
                            // Index included so a duplicated player within one
                            // market cannot collide on the React key.
                            key={`${section.key}-${pickIndex}-${pick.player}`}
                            pick={pick}
                            tierNote={copy.tierNote}
                            marketKey={section.key}
                            isModelLean={isModelLeansOnly}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-sm text-gray-500">
                        No qualifying picks in this market this week.
                      </div>
                    )}
                  </section>
                );
              })}

              {data?.article && payloadMatchesTournament ? (
                <section id="article" className="space-y-4 scroll-mt-24">
                  <div>
                    <h2 className="text-2xl font-semibold tracking-[-0.03em] text-gray-900">This Week's Analysis</h2>
                    <p className="mt-1 text-sm text-gray-500">The full write-up behind this week's board.</p>
                  </div>
                  <ArticleView article={data.article} />
                </section>
              ) : null}

              <DataNotesFooter
                methodologyNotes={data?.methodologyNotes ?? []}
                dataLimitations={data?.dataLimitations ?? []}
                generatedAt={data?.generatedAt}
                fieldCoverage={data?.fieldCoverage ?? null}
              />
            </>
          )}
        </div>
      </main>
    </SiteShell>
  );
}

