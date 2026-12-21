/**
 * Shared "which tournament should be current" selection logic.
 *
 * Single source of truth used by scripts/fetch-pga-current-field.mjs, the
 * sync-pga-data workflow's post-run guard, and tests — so the field fetcher
 * and the freshness guard can never silently disagree about the target
 * tournament.
 *
 * Selection: the active event whose date range covers `asOfDate`, else the
 * next upcoming event, skipping alternate-field events. Throws when nothing
 * qualifies so callers fail loudly instead of fetching a stale field.
 */

export function selectLocalTarget(schedule, asOfDate) {
  if (!Array.isArray(schedule)) throw new Error("PGA schedule.json must contain an array.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(asOfDate ?? ""))) {
    throw new Error(`selectLocalTarget requires an ISO date (YYYY-MM-DD), got ${asOfDate}`);
  }
  const eligible = schedule
    .filter((event) => !String(event.eventType ?? "").toLowerCase().includes("alternate field"))
    .filter((event) => event.startDate && event.endDate)
    .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));

  const active = eligible.find((event) => event.startDate <= asOfDate && event.endDate >= asOfDate);
  if (active) return active;

  const upcoming = eligible.find((event) => event.startDate >= asOfDate);
  if (upcoming) return upcoming;

  throw new Error(`No current or future non-alternate PGA event found for ${asOfDate}.`);
}

/**
 * Whether it is normal for an event to have no official field yet. Fields are
 * published the Friday before, so a missing field only fails the sync close to
 * the start. `lookupFailed` (the PGA Tour could not be read at all) is only
 * tolerated further out, so an outage in tournament week still fails loudly.
 */
export function canFieldBePending(startDate, asOfDate, { lookupFailed = false } = {}) {
  const daysAway = (Date.parse(`${startDate}T00:00:00Z`) - Date.parse(`${asOfDate}T00:00:00Z`)) / 86_400_000;
  return daysAway > (lookupFailed ? 7 : 2);
}

/** Field placeholder for an upcoming event, so the rest of the sync ranks all players. */
export function buildPendingField(event, { tournamentId = null, fetchedAt = new Date().toISOString() } = {}) {
  return {
    version: 2,
    tournament: event.name,
    tournamentId,
    tournamentSlug: event.slug,
    localScheduleId: event.id,
    startDate: event.startDate,
    endDate: event.endDate,
    source: "pga-tour-official-field",
    validated: false,
    fieldPending: true,
    validationNote: "The official field is not set yet. Rankings cover all tracked players until it is.",
    fetchedAt,
    fieldCount: 0,
    alternatesExcluded: true,
    players: [],
    playerDetails: [],
  };
}

/**
 * Date to judge round history against: the end of the last event whose results
 * have had a week to arrive. With no tournaments being played (the winter
 * break), old rounds are still the newest that exist and are not stale.
 */
export function roundHistoryReferenceDate(schedule, asOfDate) {
  const settledBy = new Date(Date.parse(`${asOfDate}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  return schedule
    .filter((event) => event.endDate && event.endDate <= settledBy)
    .filter((event) => !String(event.eventType ?? "").toLowerCase().includes("alternate field"))
    .reduce((latest, event) => (event.endDate > latest ? event.endDate : latest), "") || asOfDate;
}
