import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import SiteShell from "@/components/layout/SiteShell";
import PgaFreshnessStatusPanel, { type PgaFreshnessStatusPanelItem } from "@/components/pga/PgaFreshnessStatusPanel";
import PgaHistoryModelTable, { type PgaRankMode } from "@/components/pga/PgaHistoryModelTable";
import PgaLatestArticlesCard from "@/components/pga/PgaLatestArticlesCard";
import PgaPlayerHistoryRefreshNotice from "@/components/pga/PgaPlayerHistoryRefreshNotice";
import PgaScheduleSidebarCard from "@/components/pga/PgaScheduleSidebarCard";
import PgaFieldCoverageNote from "@/components/pga/PgaFieldCoverageNote";
import {
  findCourseWeightEntry,
  getCurrentAndNextEvents,
  usePgaHubData,
} from "@/components/pga/PgaHubShared";
import { usePgaPlayerHistory } from "@/hooks/usePgaPlayerHistory";
import { usePgaCurrentField } from "@/hooks/usePgaCurrentField";
import { assessPgaFreshness } from "@/lib/pga/pgaFreshness";
import { getPgaFieldPending } from "@/lib/pga/pgaFieldPending";
import PgaFieldPendingNotice from "@/components/pga/PgaFieldPendingNotice";
import {
  buildPgaCurrentFieldKeys,
  isPgaCurrentFieldUsable,
} from "@/lib/pga/currentField";
import {
  buildCurrentPgaModelRows,
  normalizePlayerKey,
  resolveMajorType,
} from "@/lib/pga/historyModel";
import { selectPgaScoreComparisonRows } from "@/lib/pga/pgaScoreColorScale";
import { SPORTSBOOKS } from "@/lib/sportsbooks";
import { usePageSeo } from "@/hooks/usePageSeo";
import { getSeoMeta } from "@/lib/seo";

type PlayerStatsMeta = Record<string, unknown>;

export default function PgaHistoryModel() {
  const seo = getSeoMeta("pga");
  usePageSeo({ title: seo.title, description: seo.description, path: seo.path });
  const { schedule, courseWeights, playerStats, loading } = usePgaHubData();
  const { playerHistory, playerHistoryMap, majorHistoryMap, loading: historyLoading, error: historyError } = usePgaPlayerHistory();
  const { payload: field, field: currentField, loaded: fieldLoaded } = usePgaCurrentField();
  const [playerStatsMeta, setPlayerStatsMeta] = useState<PlayerStatsMeta | null>(null);
  const [playerStatsMetaLoaded, setPlayerStatsMetaLoaded] = useState(false);
  const [fieldOnly, setFieldOnly] = useState(true);
  const [search, setSearch] = useState("");
  const [statView, setStatView] = useState<"percentile" | "raw">("percentile");

  useEffect(() => {
    let cancelled = false;
    fetch("/data/pga/player-stats-meta.json", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((json) => { if (!cancelled) setPlayerStatsMeta(json); })
      .catch(() => { if (!cancelled) setPlayerStatsMeta(null); })
      .finally(() => { if (!cancelled) setPlayerStatsMetaLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  const { active, current } = useMemo(() => getCurrentAndNextEvents(schedule), [schedule]);
  const event = active ?? current;
  const statsAsOf = typeof playerStatsMeta?.exportDate === "string"
    ? new Date(playerStatsMeta.exportDate).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })
    : null;
  const eventSlug = event?.slug ?? "travelers-championship";
  const eventName = event?.shortName || event?.name || "Current Tournament";
  const majorType = resolveMajorType(eventName, eventSlug);
  const isMajor = event?.category === "major" || majorType != null;
  const activeWeights = useMemo(
    () => event ? findCourseWeightEntry(courseWeights, event.name, event.courseName)?.weights : null,
    [courseWeights, event],
  );
  const fieldFreshness = useMemo(
    () => assessPgaFreshness(field, { payloadType: "current-field", expectedEvent: event }),
    [field, event],
  );
  const playerStatsFreshness = useMemo(
    () => assessPgaFreshness(playerStatsMeta, { payloadType: "player-stats-meta" }),
    [playerStatsMeta],
  );
  const freshnessItems = useMemo(() => {
    const items: PgaFreshnessStatusPanelItem[] = [];
    if (fieldLoaded) {
      items.push({
        label: "Current field",
        freshness: fieldFreshness,
        impactText: "Current field filtering may be disabled or unreliable.",
        actualLabel: "Current field",
      });
    }
    if (playerStatsMetaLoaded) {
      items.push({
        label: "Player stats metadata",
        freshness: playerStatsFreshness,
        impactText: "Displayed model inputs may be stale or unverified.",
      });
    }
    return items;
  }, [fieldLoaded, fieldFreshness, playerStatsMetaLoaded, playerStatsFreshness]);

  const fieldUsable = isPgaCurrentFieldUsable(currentField, event ?? null);
  const fieldPending = fieldLoaded
    ? getPgaFieldPending(event, fieldUsable, new Date().toISOString().slice(0, 10))
    : null;

  const fieldSet = useMemo(
    () => buildPgaCurrentFieldKeys(currentField, fieldUsable, playerStats),
    [currentField, fieldUsable, playerStats],
  );

  const fieldCoverage = useMemo(() => {
    if (!fieldUsable || !currentField?.players?.length || !playerStats.length) return null;
    const modeled = new Set(playerStats.map((player) => normalizePlayerKey(player.player)));
    const unmodeledPlayers = currentField.players
      .filter((player) => !modeled.has(normalizePlayerKey(player)))
      .sort((left, right) => left.localeCompare(right));
    const fieldCount = currentField.players.length;
    return {
      fieldCount,
      modeledCount: fieldCount - unmodeledPlayers.length,
      unmodeledCount: unmodeledPlayers.length,
      coveragePct: Number((((fieldCount - unmodeledPlayers.length) / fieldCount) * 100).toFixed(1)),
      unmodeledPlayers,
      reason: "no current statistics available for these official entrants",
    };
  }, [currentField, fieldUsable, playerStats]);

  const rankMode: PgaRankMode = fieldOnly && fieldUsable && fieldSet.size > 0 ? "field" : "tour";

  const modelRows = useMemo(() => {
    return buildCurrentPgaModelRows({
      players: playerStats,
      playerHistoryMap,
      majorHistoryMap,
      activeWeights,
      event: {
        slug: eventSlug,
        name: eventName,
        category: event?.category,
        yardage: event?.yardage,
      },
      fieldKeys: fieldUsable ? fieldSet : new Set<string>(),
    });
  }, [playerStats, playerHistoryMap, majorHistoryMap, activeWeights, eventSlug, eventName, event, fieldSet, fieldUsable]);

  const scoreComparisonRows = useMemo(
    () => selectPgaScoreComparisonRows(modelRows, rankMode),
    [modelRows, rankMode],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scoreComparisonRows.filter((row) => !query || row.player.toLowerCase().includes(query));
  }, [scoreComparisonRows, search]);

  return (
    <SiteShell>
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 px-4 py-8 text-center text-white">
        <div className="mx-auto max-w-[1800px]"><div className="text-xs font-black uppercase tracking-widest text-emerald-400">Joe Knows Ball</div><h1 className="mt-1 text-3xl font-black">PGA Tournament Model</h1><p className="mt-1 text-sm text-slate-300">{eventName} · recent form, course history, course fit and trend</p></div>
      </div>
      <div className="mx-auto grid w-full max-w-[1800px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(220px,240px)_minmax(0,1fr)] xl:px-8">
        <aside className="order-2 min-w-0 space-y-4 lg:order-1 lg:sticky lg:top-4 lg:self-start" aria-label="PGA articles, schedule and partners">
          <PgaLatestArticlesCard />
          <PgaScheduleSidebarCard schedule={schedule} activeEventId={event?.id ?? null} />
          <section className="rounded-xl border bg-white p-3 shadow-sm" aria-labelledby="pga-partners-heading">
            <h2 id="pga-partners-heading" className="mb-2 text-[11px] font-black uppercase text-slate-500">Bet with our partners</h2>
            <div className="space-y-1">{SPORTSBOOKS.map((book) => <a key={book.name} href={book.referralUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded px-2 py-1.5 text-[11px] font-bold" style={{ backgroundColor: book.bgColor, color: book.textColor }}>{book.name}</a>)}</div>
          </section>
        </aside>
        <main className="order-1 min-w-0 lg:order-2">
          <div className="mb-4 flex flex-wrap gap-2"><Link to="/pga/best-bets" className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Best Bets</Link><Link to="/pga/dfs" className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">DFS Upload</Link></div>
          {fieldPending ? (
            <PgaFieldPendingNotice pending={fieldPending}>
              {`The field isn't set yet, so these rankings include all players until it is.${statsAsOf ? ` Player stats are from ${statsAsOf}.` : ""}`}
            </PgaFieldPendingNotice>
          ) : null}
          {!fieldPending || fieldPending.showWarnings ? (
            <PgaFreshnessStatusPanel
              items={freshnessItems}
              cleanTitle="PGA data status:"
              warningTitle="PGA data freshness warning"
              cleanMessage={`Field and player-stat metadata are within freshness checks for ${eventName}.`}
            />
          ) : null}
          <PgaFieldCoverageNote coverage={fieldCoverage} className="mb-3 rounded-xl border bg-white p-3 shadow-sm" />
          <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border bg-white p-3 shadow-sm">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search player..." className="min-w-52 flex-1 rounded-lg border px-3 py-2 text-sm" />
            <button
              type="button"
              disabled={!fieldUsable}
              onClick={() => setFieldOnly((value) => !value)}
              className={`rounded-full px-3 py-1.5 text-xs font-black ${!fieldUsable ? "cursor-not-allowed bg-slate-100 text-slate-400" : fieldOnly ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {!fieldUsable ? fieldPending ? "All players (field not set)" : "Field sync pending" : fieldOnly ? `Field only (${filtered.length})` : "All players"}
            </button>
            <div className="inline-flex rounded-full border p-0.5 text-xs font-bold"><button onClick={() => setStatView("percentile")} className={`rounded-full px-3 py-1 ${statView === "percentile" ? "bg-emerald-600 text-white" : ""}`}>Percentile</button><button onClick={() => setStatView("raw")} className={`rounded-full px-3 py-1 ${statView === "raw" ? "bg-emerald-600 text-white" : ""}`}>Raw</button></div>
          </div>

          {fieldUsable && currentField ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <span><strong>Official PGA TOUR field:</strong> {currentField.fieldCount ?? currentField.players.length} players for {currentField.tournament}{currentField.alternatesExcluded ? " · alternates excluded" : ""}</span>
              {currentField.sourceUrl ? <a href={currentField.sourceUrl} target="_blank" rel="noreferrer" className="font-black text-emerald-800 underline">View source</a> : null}
            </div>
          ) : currentField && (!fieldPending || fieldPending.showWarnings) ? (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              The saved field is for <strong>{currentField.tournament}</strong>, not {eventName}. Current field filtering may be disabled or unreliable until the official PGA TOUR field sync runs.
            </div>
          ) : null}

          {historyError && <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">History data is partially unavailable: {historyError}</div>}
          {loading || historyLoading ? (
            <div className="py-16 text-center text-sm text-slate-400">Loading tournament model…</div>
          ) : (
            <>
              <PgaHistoryModelTable rows={filtered} scoreComparisonRows={scoreComparisonRows} statView={statView} isMajor={isMajor} eventLabel={eventName} rankMode={rankMode} />
              <PgaPlayerHistoryRefreshNotice lastRefresh={playerHistory?.lastRefresh} />
            </>
          )}
          <p className="mt-3 text-[11px] text-slate-400">Regular events use core stats, the last five starts, course fit, same-event history and trend. Majors replace event history with the last four starts in that major plus the last eight major starts overall.</p>
        </main>
      </div>
    </SiteShell>
  );
}
