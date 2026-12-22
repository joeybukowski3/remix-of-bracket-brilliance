import { useMemo, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { usePageSeo } from "@/hooks/usePageSeo";
import { useNflSeasonData } from "@/hooks/useNflSeasonData";
import { useNflMatchupMetrics } from "@/hooks/useNflMatchupMetrics";
import { useNflSuccessRates } from "@/hooks/useNflSuccessRates";
import { useNflTrenchMetrics } from "@/hooks/useNflTrenchMetrics";
import { useNflCoachingRatings } from "@/hooks/useNflCoachingRatings";
import { useNflMatchupInjuries } from "@/hooks/useNflMatchupInjuries";
import { useNflMatchupMarket } from "@/hooks/useNflMatchupMarket";
import { useNflSituationalTrends } from "@/hooks/useNflSituationalTrends";
import { useNflPreviewContext } from "@/hooks/useNflPreviewContext";
import { useClaudeHandicapResults } from "@/hooks/useClaudeHandicapResults";
import { useNflJkbBreakdown } from "@/hooks/useNflJkbBreakdown";
import MatchupJkbBreakdown from "@/components/nfl/matchups/MatchupJkbBreakdown";
import { useNflMatchupProjections } from "@/hooks/useNflMatchupProjections";
import { projectionFor } from "@/lib/nfl/projectionData";
import { useNflMatchupTotals } from "@/hooks/useNflMatchupTotals";
import { useNflGameAiHandicaps } from "@/hooks/useNflGameAiHandicaps";
import { teamTotalFor } from "@/lib/nfl/totalsProjectionData";
import { useNflMatchupEpa } from "@/hooks/useNflMatchupEpa";
import { useNflCurrentRating2026 } from "@/hooks/useNflCurrentRating2026";
import { useNflProjectedMatchupMetrics } from "@/hooks/useNflProjectedMatchupMetrics";
import { createProjectedMatchupMetricResolver, PROJECTION_LENS_DESCRIPTION, type MatchupComparisonLens } from "@/lib/nfl/projectedMatchupMetrics";
import { createHeroModelRatingResolver } from "@/lib/nfl/heroModelRatings";
import { BLENDED_LENS_DESCRIPTION, BLENDED_RATING_NOTE, COMPARISON_STAT_KEYS, createBlendedMatchupMetrics, createSeasonComparisonMetrics } from "@/lib/nfl/blendedMatchupMetrics";
import { comparisonCompletedGames } from "@/lib/nfl/comparisonCompletedGames";
import { createObservedComparisonResolver } from "@/lib/nfl/observedComparisonMetrics";
import { getProjectionBlendWeights } from "@/lib/nfl/projectionBlendPolicy";
import { getNflSeasonGuide } from "@/lib/nfl/guideData";
import {
  NFL_MATCHUPS_BASE_PATH,
  findNflMatchup,
  nflMatchupPath,
  nflMatchupsWeekPath,
  parseNflMatchupRoute,
  resolveUniqueNflMatchup,
} from "@/lib/nfl/matchupRoutes";
import {
  NFL_MATCHUP_FALLBACK_DESCRIPTION,
  NFL_MATCHUP_FALLBACK_TITLE,
  buildNflMatchupDescription,
  buildNflMatchupStructuredData,
  buildNflMatchupTitle,
} from "@/lib/nfl/matchupPageSeo";
import { deriveAdvantages, deriveAngles } from "@/lib/nfl/matchupComparison";
import {
  MATCHUP_CATEGORIES,
  type CategoryAdvantageResult,
  type MatchupCategoryId,
} from "@/lib/nfl/matchupCategoryAdvantage";
import { createInjuryResolver, describeUnavailable } from "@/lib/nfl/injuryData";
import { composeMetricResolvers, createEpaResolver } from "@/lib/nfl/epaData";
import {
  completedGamesFor as marketCompletedGamesFor,
  createMarketResolver,
  currentMarketFor,
  describeMarketPeriods,
  resolveMarketPeriods,
} from "@/lib/nfl/marketData";
import {
  createMatchupMetricResolver,
  describeMatchupSample,
} from "@/lib/nfl/matchupMetricsData";
import {
  completedGamesFor,
  createSuccessRateResolver,
  describeSuccessPeriods,
  resolveSuccessPeriods,
} from "@/lib/nfl/successRateData";
import {
  createTrenchDisplayConfig,
  describeTrenchPeriods,
} from "@/lib/nfl/trenchMetricsData";
import {
  DEFAULT_NFL_MATCHUP_SAMPLE_SETTINGS,
  type NflMatchupSampleSettings,
} from "@/lib/nfl/matchupSampleWindow";
import "@/components/nfl/matchups/nflMatchupSheet.css";
import MatchupAvailabilityPanel from "@/components/nfl/matchups/MatchupAvailabilityPanel";
import MatchupBookSays from "@/components/nfl/matchups/MatchupBookSays";
import MatchupComparisonPanel from "@/components/nfl/matchups/MatchupComparisonPanel";
import MatchupDataControls from "@/components/nfl/matchups/MatchupDataControls";
import MatchupFreshPickCallout from "@/components/nfl/matchups/MatchupFreshPickCallout";
import MatchupExplainer from "@/components/nfl/matchups/MatchupExplainer";
import MatchupIdentityHeader from "@/components/nfl/matchups/MatchupIdentityHeader";
import MatchupMarketProfile from "@/components/nfl/matchups/MatchupMarketProfile";
import MatchupMobileStickyHeader from "@/components/nfl/matchups/MatchupMobileStickyHeader";
import MatchupModelDetails from "@/components/nfl/matchups/MatchupModelDetails";
import MatchupOverviewPanel from "@/components/nfl/matchups/MatchupOverviewPanel";
import MatchupAiPicksPanel from "@/components/nfl/matchups/MatchupAiPicksPanel";
import MatchupPeriodComparison from "@/components/nfl/matchups/MatchupPeriodComparison";
import MatchupScheduleContext from "@/components/nfl/matchups/MatchupScheduleContext";
import MatchupSituationalTrendsPanel from "@/components/nfl/matchups/MatchupSituationalTrendsPanel";
import { MatchupPreviewSituation, MatchupPreviewSplitsAndForm } from "@/components/nfl/matchups/MatchupPreviewPanels";
import MatchupThemeToggle from "@/components/nfl/matchups/MatchupThemeToggle";
import { CONVENTIONAL_STATS_METHODOLOGY } from "@/components/nfl/matchups/MatchupPendingNote";
import MatchupTabRow from "@/components/nfl/matchups/MatchupTabRow";
import MatchupTrenches from "@/components/nfl/matchups/MatchupTrenches";
import MatchupCoaching from "@/components/nfl/matchups/MatchupCoaching";
import MatchupUnitBattles from "@/components/nfl/matchups/MatchupUnitBattles";
import { buildCompletedSeasonSosReferences } from "@/components/nfl/matchups/completedSeasonSosReference";
import { useMatchupTheme } from "@/components/nfl/matchups/matchupTheme";
import { useIsCompactLayout } from "@/hooks/useIsCompactLayout";
import {
  MATCHUP_TABS,
  matchupPanelId,
  matchupTabId,
  useMatchupNavigation,
} from "@/components/nfl/matchups/matchupNavigation";
import {
  categoryResultFrom,
  resolveCategoryMetrics,
  type MatchupDisplayMetric,
  type MatchupMetricSources,
} from "@/components/nfl/matchups/matchupDisplayMetrics";

const CURRENT_SEASON = 2026;
const GUIDE = getNflSeasonGuide(CURRENT_SEASON)!;

/**
 * NFL matchup analyzer.
 *
 * This page owns routing, SEO, data loading and tab composition only. All
 * presentation lives in src/components/nfl/matchups/*, and every statistic is
 * supplied by an injected resolver.
 *
 * The page is a shared template: nothing below branches on a team, an
 * abbreviation, a slug or a game id. Teams, crests, records, metrics, ranks,
 * market figures, availability, projections and metadata all resolve from the
 * matchup the route selected, so every generated matchup URL renders through
 * exactly this code path.
 *
 * Five content tabs replace the former jump navigation. Situational Trends is
 * a descriptive research/context panel backed by its own generated current-
 * season artifact; it remains separate from every projection and comparison
 * resolver on this page.
 *
 * Metrics absent from the artifacts (e.g. time of possession) resolve to null and keep rendering "N/A". Nothing is ever
 * estimated to fill a cell.
 */
export default function NFLMatchupDetail() {
  const { season, weekSegment, gameSlug } = useParams();
  const location = useLocation();
  // Strict season/week-N/slug parse. Only the current season's schedule is
  // loaded here, so any other season is not a page on this site.
  const routeKey = useMemo(() => {
    const key = parseNflMatchupRoute({ season, weekSegment, gameSlug });
    return key && key.season === CURRENT_SEASON ? key : null;
  }, [season, weekSegment, gameSlug]);
  const { loading, error, data } = useNflSeasonData(CURRENT_SEASON);
  // Soft dependency: the analyzer renders fully without it, with detailed rows
  // staying at "N/A".
  const { artifact: metricsArtifact } = useNflMatchupMetrics();
  // Independent optional enrichment: an RBSDM outage leaves only the
  // success-rate rows unavailable.
  const { artifact: successArtifact } = useNflSuccessRates();
  // Independent optional enrichment: an ESPN outage leaves only the trench rows
  // unavailable.
  const { artifact: trenchArtifact } = useNflTrenchMetrics();
  const coachingRatings = useNflCoachingRatings();
  // Independent optional enrichment: a missing or not-yet-published injury
  // artifact leaves only the Availability tab in an unavailable state.
  const { artifact: injuryArtifact } = useNflMatchupInjuries();
  // Independent optional enrichment: a missing market artifact leaves only the
  // market rows unavailable.
  const { artifact: marketArtifact } = useNflMatchupMarket();
  const situationalTrends = useNflSituationalTrends();
  const previewContext = useNflPreviewContext(CURRENT_SEASON);
  const claudeHandicapResults = useClaudeHandicapResults(CURRENT_SEASON);
  // Independent optional enrichment: a missing EPA artifact leaves only the six
  // EPA rows unavailable.
  const { artifact: epaArtifact } = useNflMatchupEpa();
  // Independent optional enrichment: a missing projection artifact leaves only
  // the projection surfaces unavailable.
  const {
    artifact: projectionArtifact,
    loading: projectionLoading,
    error: projectionError,
  } = useNflMatchupProjections();
  // Independent optional enrichment: a missing or not-yet-generated
  // team-total artifact leaves only the JKB Projected Score strip
  // unavailable; every other section of the page keeps working.
  const { artifact: totalsArtifact, loading: totalsLoading } = useNflMatchupTotals();
  // OVR/OFF/DEF all come from the universal current-rating board -- the same
  // canonical source every current-rating surface on the site reads, so this
  // page can never show a different rating than /nfl or a team dashboard.
  const { data: currentRating, provenance: ratingProvenance } = useNflCurrentRating2026();
  // Presentation-only completed-season strength-of-schedule reference. Loaded
  // from the prior season's canonical results/teams, entirely separate from the
  // 2026 rating and projection inputs — it adjusts nothing on the page.
  const { data: priorSeasonData } = useNflSeasonData(CURRENT_SEASON - 1);

  const [sampleSettings, setSampleSettings] = useState<NflMatchupSampleSettings>(
    DEFAULT_NFL_MATCHUP_SAMPLE_SETTINGS
  );
  const [comparisonLens, setComparisonLens] = useState<MatchupComparisonLens>("observed");
  const isProjection = comparisonLens === "projection";
  const isBlended = comparisonLens === "blended";
  const isLegacyObserved = comparisonLens === "observed";
  const dedicatedLabel = isBlended ? "2026 Blended" : comparisonLens === "season2026" ? "2026 Season" : comparisonLens === "season2025" ? "2025 Season" : undefined;
  const projectedMetrics = useNflProjectedMatchupMetrics(isProjection || isBlended, data?.teams);
  const projectedResolver = useMemo(
    () => createProjectedMatchupMetricResolver(projectedMetrics.artifact),
    [projectedMetrics.artifact]
  );
  const completed = useMemo(() => comparisonCompletedGames(data), [data]);
  const observedSources = useMemo(() => ({ conventional: metricsArtifact, epa: epaArtifact, success: successArtifact, trench: trenchArtifact }),
    [metricsArtifact, epaArtifact, successArtifact, trenchArtifact]);
  const observed2026 = useMemo(() => createObservedComparisonResolver(observedSources, 2026), [observedSources]);
  const blended = useMemo(() => createBlendedMatchupMetrics({ teams: data?.teams ?? [], projected: projectedMetrics.artifact,
    observed: observed2026, completed, currentRating, ratingProvenance }), [data?.teams, projectedMetrics.artifact, observed2026, completed, currentRating, ratingProvenance]);
  const seasonResolver = useMemo(() => createSeasonComparisonMetrics(data?.teams ?? [],
    createObservedComparisonResolver(observedSources, comparisonLens === "season2025" ? 2025 : 2026)),
    [data?.teams, observedSources, comparisonLens]);
  const navigation = useMatchupNavigation();
  const { theme, setTheme } = useMatchupTheme();
  // The sticky team-orientation bar exists only at the compact breakpoint; on
  // desktop the identity header is the single source of team orientation.
  const isCompactLayout = useIsCompactLayout("(max-width: 639px)");

  const matchup = useMemo(
    () => (data && routeKey ? findNflMatchup(data.games, GUIDE, routeKey) : null),
    [data, routeKey]
  );
  // A real slug requested under the wrong week (an outdated link, or a game
  // the schedule later moved) is sent to its one canonical URL. Ambiguous or
  // unknown slugs resolve to nothing and are handled as invalid below.
  const correctedPath = useMemo(() => {
    if (matchup || !data || !routeKey) return null;
    const moved = resolveUniqueNflMatchup(data.games, GUIDE, routeKey.season, routeKey.slug);
    return moved ? nflMatchupPath(moved) : null;
  }, [matchup, data, routeKey]);

  // Independent optional enrichment: a game with no generated AI-handicap
  // artifact yet leaves only the AI Picks tab unavailable; every other
  // section of the page keeps working.
  const { presentation: aiHandicapPresentation, loading: aiHandicapLoading, error: aiHandicapError } = useNflGameAiHandicaps(CURRENT_SEASON, matchup?.gameId ?? null);
  // The owner's weekly breakdown, shown first on the JKB Picks tab (docs/features/nfl-jkb-breakdowns.md).
  const jkbBreakdown = useNflJkbBreakdown(CURRENT_SEASON, matchup?.gameId ?? null);

  // The UI addresses teams by guide slug; the artifact is keyed by the canonical
  // abbreviation, so the resolver is built with an explicit two-entry map.
  const metricResolver = useMemo(() => {
    if (!matchup) return () => null;
    const slugToAbbr = new Map([
      [matchup.away.slug, matchup.away.abbr],
      [matchup.home.slug, matchup.home.abbr],
    ]);
    // EPA comes from its own artifact but answers to the same sample controls,
    // so it is composed ahead of the conventional resolver. It returns null for
    // every non-EPA key, so nothing else is shadowed and no component needs to
    // know a second artifact exists.
    return composeMetricResolvers(
      createEpaResolver(epaArtifact, sampleSettings, slugToAbbr),
      createMatchupMetricResolver(metricsArtifact, sampleSettings, slugToAbbr)
    );
  }, [matchup, metricsArtifact, epaArtifact, sampleSettings]);

  const sample = useMemo(() => {
    if (!matchup) return null;
    return describeMatchupSample(metricsArtifact, sampleSettings, [
      matchup.away.abbr,
      matchup.home.abbr,
    ]);
  }, [matchup, metricsArtifact, sampleSettings]);

  // Success rate uses its own automatic period policy, not the conventional
  // sample controls, because RBSDM publishes rates without play denominators.
  const successRate = useMemo(() => {
    if (!matchup) return undefined;
    const periods = resolveSuccessPeriods(
      completedGamesFor(successArtifact, CURRENT_SEASON, matchup.away.abbr),
      completedGamesFor(successArtifact, CURRENT_SEASON, matchup.home.abbr)
    );
    return { periods, resolve: createSuccessRateResolver(successArtifact) };
  }, [matchup, successArtifact]);

  // ESPN publishes cumulative season figures only, so the trench metrics use
  // their own current-first policy: each team's 2026 value when present, else 2025.
  const trench = useMemo(
    () => (matchup && trenchArtifact ? createTrenchDisplayConfig(trenchArtifact) : undefined),
    [matchup, trenchArtifact]
  );

  // Injuries are keyed by canonical abbreviation like the other artifacts, so
  // the resolver is built with the same explicit two-entry slug map. The
  // resolver returns nothing when the artifact is historical, so a prior
  // season's report is never presented as this week's availability.
  const injuryResolver = useMemo(() => {
    if (!matchup) return () => null;
    const slugToAbbr = new Map([
      [matchup.away.slug, matchup.away.abbr],
      [matchup.home.slug, matchup.home.abbr],
    ]);
    return createInjuryResolver(injuryArtifact, slugToAbbr);
  }, [matchup, injuryArtifact]);

  // Descriptive market profile. Windows follow their own completed-game policy,
  // not the conventional sample controls, and the current line is kept entirely
  // separate from the historical ATS profile.
  const market = useMemo(() => {
    if (!matchup || !marketArtifact) return undefined;
    const slugToAbbr = new Map([
      [matchup.away.slug, matchup.away.abbr],
      [matchup.home.slug, matchup.home.abbr],
    ]);
    const periods = resolveMarketPeriods(
      marketCompletedGamesFor(marketArtifact, CURRENT_SEASON, matchup.away.abbr),
      marketCompletedGamesFor(marketArtifact, CURRENT_SEASON, matchup.home.abbr)
    );
    const resolvers = Object.fromEntries(
      periods.map((period) => [period, createMarketResolver(marketArtifact, slugToAbbr, period)])
    );
    return {
      periods,
      resolvers,
      current: currentMarketFor(marketArtifact, matchup.gameId),
      note: describeMarketPeriods(periods),
    };
  }, [matchup, marketArtifact]);

  // JKB projected spread. The model is market-independent; the market line is
  // joined here, in the consumer layer, purely for side-by-side comparison.
  const projection = useMemo(
    () => projectionFor(projectionArtifact, matchup?.gameId),
    [projectionArtifact, matchup]
  );

  // JKB projected team total. Same market-independent separation as the
  // spread projection above: the model produces both team totals first, and
  // the market total is joined here, in the consumer layer, purely for
  // side-by-side comparison.
  const totalProjection = useMemo(
    () => teamTotalFor(totalsArtifact, matchup?.gameId),
    [totalsArtifact, matchup]
  );

  /**
   * Every comparison category, resolved once for this matchup and shared by the
   * Overview table and the Team Comparison accordions, so the two surfaces can
   * never disagree about what a category contains or which team leads it.
   */
  const modelRatings = useMemo(
    () => createHeroModelRatingResolver(currentRating),
    [currentRating]
  );

  /**
   * Running strength-of-schedule context for the two teams.
   *
   * Reads completed results only, so it grows week by week. Deliberately kept
   * out of `categoryMetrics` and out of every resolver: this is descriptive
   * context rendered in its own block, and it adjusts no metric, rank or colour
   * anywhere on the page.
   */
  const scheduleContext = useMemo(() => {
    if (!matchup) return null;
    const references = buildCompletedSeasonSosReferences(
      priorSeasonData?.results,
      priorSeasonData?.teams,
      CURRENT_SEASON - 1
    );
    return {
      away: references.get(matchup.away.abbr) ?? null,
      home: references.get(matchup.home.abbr) ?? null,
    };
  }, [matchup, priorSeasonData]);

  const { categoryMetrics, categoryResults } = useMemo(() => {
    const metrics = {} as Record<MatchupCategoryId, MatchupDisplayMetric[]>;
    const results = {} as Record<MatchupCategoryId, CategoryAdvantageResult>;
    if (!matchup) return { categoryMetrics: metrics, categoryResults: results };

    const sources: MatchupMetricSources = {
      dedicated: dedicatedLabel ? { resolve: isBlended ? blended.resolve : seasonResolver, label: dedicatedLabel } : undefined,
      projected: isProjection ? projectedResolver : undefined,
      resolver: metricResolver,
      successRate,
      trench,
      modelRatings,
    };
    for (const category of MATCHUP_CATEGORIES) {
      const rows = resolveCategoryMetrics(category, matchup, sources);
      metrics[category.id] = rows;
      results[category.id] = categoryResultFrom(category.id, rows);
    }
    return { categoryMetrics: metrics, categoryResults: results };
  }, [matchup, metricResolver, successRate, trench, modelRatings, isProjection, projectedResolver, dedicatedLabel, isBlended, blended, seasonResolver]);

  const structuredData = useMemo(() => (matchup ? buildNflMatchupStructuredData(matchup) : undefined), [matchup]);
  usePageSeo({
    title: matchup ? buildNflMatchupTitle(matchup) : NFL_MATCHUP_FALLBACK_TITLE,
    description: matchup ? buildNflMatchupDescription(matchup) : NFL_MATCHUP_FALLBACK_DESCRIPTION,
    // Canonical is rebuilt from the resolved game record, never echoed from
    // the request, so case or query variants all point at one URL.
    path: matchup ? nflMatchupPath(matchup) : location.pathname,
    // Valid matchup: index. A malformed or other-season URL is invalid
    // immediately; otherwise, once the season data has settled (loaded or
    // failed) without a matching game, the URL is invalid: noindex. While
    // loading, the page is not yet known to be invalid, so it is not marked.
    noindex: !routeKey || (!loading && !matchup),
    structuredData,
  });

  const advantages = useMemo(
    () => (matchup ? deriveAdvantages(matchup, modelRatings) : []),
    [matchup, modelRatings]
  );
  const angles = useMemo(() => (matchup ? deriveAngles(matchup, modelRatings) : []), [matchup, modelRatings]);

  if (!routeKey) return <Navigate to={NFL_MATCHUPS_BASE_PATH} replace />;
  if (loading) {
    return <p className="text-sm text-slate-500">Loading matchup…</p>;
  }
  if (error) {
    return (
      <>
        <p className="text-sm font-semibold text-red-700">Could not load matchup data. Please try again later.</p>
        <Link to={NFL_MATCHUPS_BASE_PATH} className="mt-3 inline-block text-sm font-black text-emerald-700 hover:underline">← All matchups</Link>
      </>
    );
  }
  if (correctedPath) return <Navigate to={`${correctedPath}${location.search}${location.hash}`} replace />;
  // Loaded but no matching game → safe redirect (invalid/unknown slug).
  if (!matchup) return <Navigate to={NFL_MATCHUPS_BASE_PATH} replace />;

  const previewGame = previewContext.artifact?.games[matchup.gameId] ?? null;

  const panelProps = (tab: (typeof MATCHUP_TABS)[number]["id"]) => ({
    role: "tabpanel" as const,
    id: matchupPanelId(tab),
    "aria-labelledby": matchupTabId(tab),
    tabIndex: 0,
    hidden: navigation.tab !== tab,
  });

  return (
    /**
     * Route-scoped surface: a step darker than the white section cards, so they
     * lift off the ground beneath them. Deliberately applied here rather than on
     * NflPlatformLayout, which wraps every NFL page — the other NFL surfaces keep
     * their existing background and flat cards untouched.
     *
     * The small negative inline margin lets the surface bleed just past the
     * content column so cards keep the width they had before, and stays well
     * inside the layout's column gap at every breakpoint.
     */
    <div className="nfl-matchup-sheet space-y-2" data-theme={theme}>
      <div className="matchup-utility-row">
        <Link to={nflMatchupsWeekPath(matchup.week)} className="text-xs font-black text-emerald-700 hover:underline">← All weekly matchups</Link>
        <MatchupThemeToggle theme={theme} onChange={setTheme} />
      </div>

      <MatchupIdentityHeader
        matchup={matchup}
        market={market?.current ?? null}
        projection={projection}
        totalProjection={totalProjection}
        totalProjectionLoading={totalsLoading}
      />

      <MatchupFreshPickCallout gameId={matchup.gameId} kickoffUtc={matchup.kickoffUtc} />

      <MatchupTabRow
        activeTab={navigation.tab}
        onSelect={navigation.selectTab}
        token={navigation.token}
      />

      {isCompactLayout && (
        <MatchupMobileStickyHeader matchup={matchup} activeTab={navigation.tab} />
      )}

      <div {...panelProps("overview")} className="space-y-2">
        {isProjection && <p className="text-sm text-slate-700"><strong>2026 Projection:</strong> {PROJECTION_LENS_DESCRIPTION}</p>}
        {dedicatedLabel && <p className="text-sm text-slate-700"><strong>{dedicatedLabel}:</strong> {isBlended ? BLENDED_LENS_DESCRIPTION : "Observed regular-season performance only."}</p>}
        <MatchupOverviewPanel
          matchup={matchup}
          categoryResults={categoryResults}
          categoryMetrics={categoryMetrics}
          onOpenCategory={navigation.openCategory}
          projection={projection}
          market={market?.current ?? null}
          projectionLoading={projectionLoading}
          advantages={advantages}
          angles={angles}
          marketProfile={<MatchupMarketProfile matchup={matchup} market={market} compact />}
          scheduleContext={
            scheduleContext && (scheduleContext.away || scheduleContext.home) ? (
              <MatchupScheduleContext
                matchup={matchup}
                awayReference={scheduleContext.away}
                homeReference={scheduleContext.home}
              />
            ) : undefined
          }
        />
        {previewGame && <MatchupPreviewSituation context={previewGame} away={matchup.away} home={matchup.home} />}
        {isLegacyObserved && <MatchupExplainer sampleLabel={sample?.label} sampleSettings={sampleSettings} />}
      </div>

      <div
        {...panelProps("comparison")}
        className="matchup-team-comparison-density space-y-2"
      >
        <MatchupDataControls
          settings={sampleSettings}
          onChange={setSampleSettings}
          sampleLabel={sample?.label}
          lens={comparisonLens}
          onLensChange={setComparisonLens}
        />
        {isProjection && <p role="status" className="text-sm text-slate-600">
          {projectedMetrics.loading ? "Loading projected statistics…" : projectedMetrics.error ?? (
            projectedMetrics.artifact
              ? `2026 Projection · ${projectedMetrics.artifact.projectionVersion} · As of ${projectedMetrics.artifact.asOf.slice(0, 10)}. Ranks cover teams with available projections; missing values are not ranked.`
              : "Season-stat projections are not yet published. JKB Power Rating remains available; other rows show N/A."
          )}
        </p>}
        {isBlended && <div className="space-y-1 text-sm text-slate-600" data-testid="blended-provenance">
          <p>{[matchup.away, matchup.home].map((team) => {
            const count = completed?.byTeam.get(team.abbr)?.length;
            if (count == null) return `${team.abbr.toUpperCase()}: completed-game sample unavailable`;
            const weights = getProjectionBlendWeights(count);
            return `${team.abbr.toUpperCase()}: ${Math.round(weights.projectionWeight * 100)}% projection / ${Math.round(weights.observedWeight * 100)}% observed (${count} completed games)`;
          }).join(" · ")}. Generic statistical weights; Power Rating follows its own model.</p>
          <p role="status">{projectedMetrics.loading ? "Loading projected statistics…" : projectedMetrics.error ?? (!projectedMetrics.artifact ? "Season-stat projections are not yet published; required missing inputs show N/A." : `Projection version: ${projectedMetrics.artifact.projectionVersion}.` )}</p>
          <details>
            <summary className="cursor-pointer">Sources, sample checks and coverage</summary>
            <p>{BLENDED_RATING_NOTE} Its composed board has no aggregate version or timestamp; input versions are nfl-power-v0.4-beta, nfl-power-v0.3.1 and nfl-performance-v1.</p>
            <p>Rating prior verified through: {ratingProvenance?.projectedCutoff ?? "unavailable"}; live performance generated: {ratingProvenance?.observedGeneratedAt ?? "unavailable"}.</p>
            <p>Projection cutoff: {projectedMetrics.artifact?.asOf ?? "unavailable"}; generated: {projectedMetrics.artifact?.generatedAt ?? "unavailable"}. Results: {completed?.source ?? "unavailable"}, generated {completed?.generatedAt ?? "unavailable"}.</p>
            <p>Observed feeds refresh independently. Required observed samples must match final 2026 game IDs. Ranks cover available teams only; missing teams are excluded.</p>
            {[matchup.away, matchup.home].map((team) => <div key={team.abbr}>
              <p>{team.abbr.toUpperCase()} Power Rating: {blended.provenance(team.abbr, "team.overallRating")?.issue ?? "Canonical model value; no second blend."}</p>
              <ul className="list-disc pl-5">{COMPARISON_STAT_KEYS.map((key) => {
                const record = blended.provenance(team.abbr, key);
                return <li key={key}>{key}: {record?.issue ?? `${record?.availableTeams} available teams`}{record?.observed && `; ${record.observed.source} (${record.observed.version}), generated ${record.observed.generatedAt}, through ${record.observed.cutoff ?? "game IDs only"}, ${record.observed.precision} precision`}</li>;
              })}</ul>
            </div>)}
          </details>
        </div>}

        <MatchupComparisonPanel
          projection={isProjection}
          dedicatedLabel={dedicatedLabel}
          matchup={matchup}
          categoryMetrics={categoryMetrics}
          categoryResults={categoryResults}
          onOpenCategory={navigation.openCategory}
          pendingCategory={navigation.category}
          navigationToken={navigation.token}
          coaching={
            isLegacyObserved ? (
              <MatchupCoaching
                matchup={matchup}
                artifact={coachingRatings.artifact}
                loading={coachingRatings.loading}
              />
            ) : undefined
          }
        />

        {isLegacyObserved && successArtifact && successRate && (
          <MatchupPeriodComparison
            matchup={matchup}
            successRate={successRate}
            note={describeSuccessPeriods([...successRate.periods])}
          />
        )}

        {isLegacyObserved && (
          <MatchupUnitBattles
            matchup={matchup}
            resolver={metricResolver}
            successRate={successRate}
            trench={trench}
          />
        )}

        {isLegacyObserved && (
          <MatchupTrenches
            matchup={matchup}
            trench={trench}
            note={trench ? describeTrenchPeriods(trench.periods) : undefined}
          />
        )}

        {isLegacyObserved && (
          <MatchupBookSays matchup={matchup} market={market} projection={projection} />
        )}
      </div>

      <div {...panelProps("trends")} className="space-y-2">
        {previewGame && <MatchupPreviewSplitsAndForm context={previewGame} away={matchup.away} home={matchup.home} />}
        <MatchupSituationalTrendsPanel
          matchup={matchup}
          artifact={situationalTrends.artifact}
          loading={situationalTrends.loading}
          error={situationalTrends.error}
        />
      </div>

      <div {...panelProps("availability")}>
        <MatchupAvailabilityPanel
          matchup={matchup}
          resolver={injuryResolver}
          unavailableMessage={describeUnavailable(injuryArtifact)}
        />
      </div>

      <div {...panelProps("model")}>
        <MatchupModelDetails
          matchup={matchup}
          projection={projection}
          modelVersion={projectionArtifact?.modelVersion ?? null}
          generatedAt={projectionArtifact?._meta?.generatedAt ?? null}
          loading={projectionLoading}
          error={projectionError}
        />
      </div>

      <div {...panelProps("aiPicks")}>
        {jkbBreakdown && (
          <div className="mb-6">
            <MatchupJkbBreakdown artifact={jkbBreakdown} />
          </div>
        )}
        {jkbBreakdown && <h2 className="mb-2 text-sm font-black tracking-tight text-slate-950">AI Handicappers</h2>}
        <MatchupAiPicksPanel
          presentation={aiHandicapPresentation}
          loading={aiHandicapLoading}
          error={aiHandicapError}
          claudeResults={claudeHandicapResults}
        />
      </div>

      {/* Stated once for the whole page, beneath every tab. */}
      {isLegacyObserved && <p className="text-[11px] leading-5 text-slate-400">{CONVENTIONAL_STATS_METHODOLOGY}</p>}

      {isLegacyObserved && successArtifact && successRate && (
        <p className="text-[11px] leading-5 text-slate-400">
          {describeSuccessPeriods([...successRate.periods])} Success rate data: RBSDM.
        </p>
      )}

      {injuryArtifact && (
        <p className="text-[11px] leading-5 text-slate-400">
          Injury and snap data: nflverse; snap counts via Pro-Football-Reference.
        </p>
      )}

      {marketArtifact && (
        <p className="text-[11px] leading-5 text-slate-400">
          Market data: nflverse / nfldata. A single source-published market line; the underlying
          sportsbook composition is not disclosed.
        </p>
      )}

      {totalsArtifact && (
        <p className="text-[11px] leading-5 text-slate-400">
          JKB Projected Score: {totalsArtifact.modelVersion ?? "jkb-nfl-total-ridge"}. Market-independent —
          no Vegas data is used to produce either team's projected points.
        </p>
      )}

      <p className="text-[11px] leading-5 text-slate-400">
        Betting Market Context (Comparison tab): The Odds API. One designated
        sportsbook is shown per game, exactly as that book posts it — it is a
        separate dataset from the nflverse market profile and the two are never
        merged.
      </p>

      {epaArtifact && (
        <p className="text-[11px] leading-5 text-slate-400">
          EPA data: nflverse / nflfastR.
        </p>
      )}

      {aiHandicapPresentation && (
        <p className="text-[11px] leading-5 text-slate-400">
          AI handicappers (Grokowski / Chatty Ice / Claude): independent AI opinions, not JKB&apos;s own model and not
          betting advice. Each forms its own side/total lean and confidence from public evidence; they never see
          each other&apos;s work, and this page never averages, compares or declares a winner between them.
        </p>
      )}

      <p className="text-[11px] leading-5 text-slate-400">
        Informational model preview only — not betting advice. No pick, best bet, confidence
        rating or stake size is produced by JKB&apos;s own model anywhere on this page.
      </p>
    </div>
  );
}
