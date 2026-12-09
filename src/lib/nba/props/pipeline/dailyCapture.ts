/**
 * The daily NBA odds capture under the owner's standing approval (docs/DECISIONS.md KS-015).
 *
 * The standing approval replaces the per-request approval files. It never widens what one request may cost: every paid
 * request still gets its own single-use approval id (one game, `player_points`, `us`, one credit), and the request gate
 * and quota policy keep every check (NBA daily and monthly caps, fresh provider evidence, the peer reserve, the account
 * ceiling, the breach lock). Pure: no clock, network or filesystem here.
 */
import type { LiveApproval } from "../../../api-quota/types";
import { CAPTURE_BOUNDS } from "./contracts";
import type { NbaDiscoveredEvent } from "./theOddsApiNbaEvents";

export const DAILY_DISCOVERY_SCOPE = "NBA KS-015 daily events discovery";
export const DAILY_CAPTURE_SCOPE = "NBA KS-015 daily player_points capture";
export const DAILY_DISCOVERY_WORKFLOW = "daily-discovery";
export const DAILY_CAPTURE_WORKFLOW = "daily-capture";

/** The owner's standing approval. Changing any figure here is a new decision, recorded in docs/DECISIONS.md. */
export const KS015 = Object.freeze({
  ref: "KS-015",
  approvedBy: "OWNER",
  approvedOn: "2026-12-09T00:00:00Z",
  validUntil: "2027-06-30T23:59:59Z",
  maxGamesPerDay: 6,
  /** Scheduled run times (UTC, HH:MM), matching .github/workflows/nba-daily-props.yml. */
  runSlotsUtc: ["20:10", "22:50"] as readonly string[],
});

/** Earliest and latest minutes before tipoff at which a capture is made (the 45-minute floor plus the 2-minute margin). */
export const WINDOW = Object.freeze({ earliest: CAPTURE_BOUNDS.earliestMinutes, latest: CAPTURE_BOUNDS.floorMinutes + 2 });

const MINUTE = 60_000;

/** YYYY-MM-DD of `instant` in America/New_York: the NBA game date. */
export function easternDate(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function standingApprovalActive(now: Date): boolean {
  return now.getTime() >= Date.parse(KS015.approvedOn) && now.getTime() < Date.parse(KS015.validUntil);
}

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 32);

/**
 * One single-use approval derived from the standing approval. Capture ids are fixed per game date and event, so a game is
 * bought at most once whichever run reaches it; discovery ids are unique per run. Expires within 24 hours and never after
 * the standing approval.
 */
export function derivedApproval(kind: "discovery" | "capture", now: Date, eventId?: string, gameDate?: string): LiveApproval {
  if (!standingApprovalActive(now)) throw new Error(`the ${KS015.ref} standing approval is not active at ${now.toISOString()}`);
  const expiresAt = new Date(Math.min(now.getTime() + 24 * 3_600_000, Date.parse(KS015.validUntil))).toISOString();
  if (kind === "discovery") {
    const stamp = now.toISOString().replace(/[^0-9]/g, "").slice(0, 14);
    return { id: `nba-odds-ks015-d-${stamp}`, approvedBy: KS015.approvedBy, approvedOn: KS015.approvedOn, scope: DAILY_DISCOVERY_SCOPE, maxUnits: 0, expiresAt };
  }
  if (!eventId || !/^\d{4}-\d{2}-\d{2}$/.test(gameDate ?? "")) throw new Error("a capture approval needs an event id and a game date");
  return { id: `nba-odds-ks015-c-${gameDate!.replace(/-/g, "")}-${slug(eventId)}`, approvedBy: KS015.approvedBy, approvedOn: KS015.approvedOn, scope: DAILY_CAPTURE_SCOPE, maxUnits: 1, expiresAt };
}

/** Run slot instants for an Eastern game date. A slot's UTC calendar date equals the game date (both runs are ET afternoon). */
function slotInstants(gameDate: string): number[] {
  return KS015.runSlotsUtc.map((slot) => Date.parse(`${gameDate}T${slot}:00Z`));
}

/** True when at least one scheduled run falls inside this tipoff's capture window. */
export function reachableBySchedule(tipoffMs: number, gameDate: string): boolean {
  return slotInstants(gameDate).some((slot) => {
    const minutes = (tipoffMs - slot) / MINUTE;
    return minutes >= WINDOW.latest && minutes <= WINDOW.earliest;
  });
}

export function minutesToTipoff(tipoffUtc: string, now: Date): number {
  return (Date.parse(tipoffUtc) - now.getTime()) / MINUTE;
}

export const inCaptureWindow = (tipoffUtc: string, now: Date): boolean => {
  const minutes = minutesToTipoff(tipoffUtc, now);
  return minutes >= WINDOW.latest && minutes <= WINDOW.earliest;
};

export interface DailySelection {
  gameDate: string;
  /** The day's games that count toward the cap, earliest first: already attempted, then still capturable. */
  selected: NbaDiscoveredEvent[];
  /** Selected games to request now (in window, not yet attempted). */
  captureNow: NbaDiscoveredEvent[];
  /** Today's games left out, with the reason. */
  skipped: { eventId: string; tipoffUtc: string; reason: "no-scheduled-run-reaches-window" | "window-closed" | "over-daily-game-cap" }[];
}

/**
 * The earliest `maxGamesPerDay` capturable games of today's Eastern game date. A game already attempted today keeps its slot.
 * A game no scheduled run can reach (a matinee), or whose window closed before any run reached it, gives its slot to the next
 * game, so every slot goes to a game that can still get a line.
 */
export function selectDailyCaptures(events: readonly NbaDiscoveredEvent[], attemptedEventIds: ReadonlySet<string>, now: Date): DailySelection {
  const gameDate = easternDate(now);
  const today = [...events]
    .filter((event) => easternDate(new Date(event.commenceTimeUtc)) === gameDate)
    .sort((a, b) => Date.parse(a.commenceTimeUtc) - Date.parse(b.commenceTimeUtc) || a.id.localeCompare(b.id));
  const selected: NbaDiscoveredEvent[] = [];
  const skipped: DailySelection["skipped"] = [];
  const attempted = today.filter((event) => attemptedEventIds.has(event.id));
  selected.push(...attempted.slice(0, KS015.maxGamesPerDay));
  for (const event of today) {
    if (attemptedEventIds.has(event.id)) continue;
    const tipoff = Date.parse(event.commenceTimeUtc);
    if (!reachableBySchedule(tipoff, gameDate) && !inCaptureWindow(event.commenceTimeUtc, now)) { skipped.push({ eventId: event.id, tipoffUtc: event.commenceTimeUtc, reason: "no-scheduled-run-reaches-window" }); continue; }
    if (minutesToTipoff(event.commenceTimeUtc, now) < WINDOW.latest) { skipped.push({ eventId: event.id, tipoffUtc: event.commenceTimeUtc, reason: "window-closed" }); continue; }
    if (selected.length >= KS015.maxGamesPerDay) { skipped.push({ eventId: event.id, tipoffUtc: event.commenceTimeUtc, reason: "over-daily-game-cap" }); continue; }
    selected.push(event);
  }
  selected.sort((a, b) => Date.parse(a.commenceTimeUtc) - Date.parse(b.commenceTimeUtc));
  const captureNow = selected.filter((event) => !attemptedEventIds.has(event.id) && inCaptureWindow(event.commenceTimeUtc, now));
  return { gameDate, selected, captureNow, skipped };
}
