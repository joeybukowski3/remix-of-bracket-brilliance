type UpcomingEvent = { name: string; shortName?: string; startDate: string };

/** Fields are published the Friday before. Further out, a missing field needs no data warning. */
const WARN_WITHIN_DAYS = 7;

/**
 * Describes the next tournament while its official field is not set yet.
 * Null once the field is loaded or the tournament has started -- a missing
 * field during a live event is a data problem and keeps its own warning.
 */
export function getPgaFieldPending(
  event: UpcomingEvent | null | undefined,
  fieldReady: boolean,
  today: string,
) {
  if (!event || fieldReady || event.startDate <= today) return null;
  const start = Date.parse(`${event.startDate}T00:00:00Z`);
  if (!Number.isFinite(start)) return null;
  return {
    nextEvent: event.shortName || event.name,
    startLabel: new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(start),
    showWarnings: (start - Date.parse(`${today}T00:00:00Z`)) / 86_400_000 <= WARN_WITHIN_DAYS,
  };
}
