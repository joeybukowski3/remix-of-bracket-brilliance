type UpcomingEvent = { name: string; shortName?: string; startDate: string };

/** Official fields are published the Friday before a tournament, so anything further out is a genuine gap. */
const BREAK_AFTER_DAYS = 7;

/** Describes the gap between tournaments, or null during a normal tournament week. */
export function getPgaTourBreak(event: UpcomingEvent | null | undefined, today: string) {
  if (!event) return null;
  const start = Date.parse(`${event.startDate}T00:00:00Z`);
  const daysAway = (start - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  if (!Number.isFinite(daysAway) || daysAway <= BREAK_AFTER_DAYS) return null;
  return {
    nextEvent: event.shortName || event.name,
    startLabel: new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(start),
  };
}
