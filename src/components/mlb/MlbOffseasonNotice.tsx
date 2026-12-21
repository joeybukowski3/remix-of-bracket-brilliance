import { useEffect, useState } from "react";

/** Longer than the All-Star break, so this only appears once the season is over. */
const OFFSEASON_AFTER_DAYS = 7;

export function getOffseasonSlateLabel(slateDate: unknown, now: Date): string | null {
  if (typeof slateDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(slateDate)) return null;
  const slate = Date.parse(`${slateDate}T12:00:00Z`);
  if (!Number.isFinite(slate) || (now.getTime() - slate) / 86_400_000 <= OFFSEASON_AFTER_DAYS) return null;
  // November through mid-March only: an old slate in the season is a data problem, not a break.
  const month = now.getUTCMonth();
  if (month > 2 && month < 10) return null;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(slate);
}

export default function MlbOffseasonNotice() {
  const [slateLabel, setSlateLabel] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/data/mlb/hr-props-best-bets.json", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (!cancelled) setSlateLabel(getOffseasonSlateLabel(payload?.date, new Date())); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  if (!slateLabel) return null;

  return (
    <section className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
      <div className="font-semibold">MLB is in its offseason</div>
      <p className="mt-1 leading-6">
        These pages show the last slate of the season, {slateLabel}. Daily updates resume when games return.
      </p>
    </section>
  );
}
