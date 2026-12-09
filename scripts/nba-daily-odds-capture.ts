/**
 * Daily NBA odds capture under the owner's standing approval (docs/DECISIONS.md KS-015). Run by .github/workflows/nba-daily-props.yml.
 *
 *   npx tsx scripts/nba-daily-odds-capture.ts --dry-run    # free /events discovery only; prints the plan, buys nothing
 *   npx tsx scripts/nba-daily-odds-capture.ts --execute    # discovery, then one player_points request per selected game in window
 *
 * 1. One free GET /events. Its x-requests-* headers are the fresh provider usage evidence; a charge above zero is a breach that
 *    blocks every later NBA request.
 * 2. The earliest 6 capturable games of today's Eastern game date (dailyCapture.ts). A game already attempted keeps its slot.
 * 3. For each selected game now 47-240 minutes before tipoff and not yet attempted: one event-odds request, player_points, us,
 *    one credit, through the unchanged request gate (NBA 15/day and 206/month caps, fresh evidence, peer reserve, account
 *    ceiling, breach lock) and the one-attempt claim. The response is stored before the quota is settled.
 * 4. The private state goes to Blob after every request (scripts/lib/nba-blob-state.ts); if that fails, no further request is made.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PROVIDER_ACCOUNTS } from "../src/lib/api-quota/accounts";
import { QuotaManager } from "../src/lib/api-quota/manager";
import { FileUsageStore } from "../src/lib/api-quota/store";
import { nbaAllowance } from "../src/lib/nba/props/pipeline/allowance";
import { quotaRequestGate } from "../src/lib/nba/props/pipeline/budget";
import { DAILY_CAPTURE_SCOPE, DAILY_CAPTURE_WORKFLOW, DAILY_DISCOVERY_SCOPE, DAILY_DISCOVERY_WORKFLOW, derivedApproval, easternDate, inCaptureWindow, KS015, minutesToTipoff, selectDailyCaptures, standingApprovalActive } from "../src/lib/nba/props/pipeline/dailyCapture";
import { assertCaptureDirWritable, fileLineCaptureSink } from "../src/lib/nba/props/pipeline/lineCapture";
import { accountWithOddsApproval, activationDir, ODDS_ACCOUNT_ID } from "../src/lib/nba/props/pipeline/oddsActivation";
import { ODDS_SOURCE_LICENSES } from "../src/lib/nba/props/pipeline/oddsSources";
import { claimFilePath, fileProbeClaim } from "../src/lib/nba/props/pipeline/probeClaim";
import { createTheOddsApiNbaProvider } from "../src/lib/nba/props/pipeline/theOddsApiNba";
import { discoverNbaEventsOnce } from "../src/lib/nba/props/pipeline/theOddsApiNbaEvents";
import { oneCreditNbaProbe } from "../src/lib/nba/props/pipeline/theOddsApiNbaProbe";
import { pushState } from "./lib/nba-blob-state";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const log = (record: Record<string, unknown>) => console.log(JSON.stringify(record));

async function saveState(): Promise<void> {
  if (process.argv.includes("--no-blob")) return;
  const saved = await pushState(root);
  log({ step: "state-saved", objects: saved });
}

async function main(): Promise<void> {
  const execute = process.argv.includes("--execute");
  if (execute === process.argv.includes("--dry-run")) throw new Error("pass exactly one of --dry-run or --execute");
  if (!ODDS_SOURCE_LICENSES["the-odds-api"].permittedUses.includes("private-research")) throw new Error("NBA Odds API license gate remains closed");
  const apiKey = process.env.THE_ODDS_API_KEY?.trim();
  if (!apiKey) throw new Error("THE_ODDS_API_KEY is not set; nothing was requested");
  const start = new Date();
  if (!standingApprovalActive(start)) { log({ step: "inactive", reason: `${KS015.ref} standing approval not active`, validUntil: KS015.validUntil }); return; }
  const dir = activationDir(root);
  const claimsDir = path.join(dir, "claims");
  const capturesDir = path.join(root, "data", "nba", "odds-captures");
  assertCaptureDirWritable(capturesDir);

  // 1. Free discovery. Caps only: its own headers are the evidence the paid gate needs, so the age and peer checks apply there.
  const discoveryApproval = derivedApproval("discovery", start);
  const discoveryAccounts = accountWithOddsApproval(PROVIDER_ACCOUNTS, discoveryApproval);
  const { peerReserveCredits: _peer, maxEvidenceAgeMs: _age, ...caps } = nbaAllowance(start);
  const discovery = await discoverNbaEventsOnce({
    apiKey,
    approvalId: discoveryApproval.id,
    scope: DAILY_DISCOVERY_SCOPE,
    gate: quotaRequestGate(new QuotaManager({ accounts: discoveryAccounts, store: new FileUsageStore(dir) }), ODDS_ACCOUNT_ID, DAILY_DISCOVERY_WORKFLOW, caps),
    claim: fileProbeClaim(claimsDir),
  }).finally(saveState);
  log({ step: "discovery", events: discovery.events.length, quarantined: discovery.quarantined, issue: discovery.issue });

  // 2. Selection.
  const gameDate = easternDate(start);
  const attempted = new Set(discovery.events.filter((event) => existsSync(claimFilePath(claimsDir, derivedApproval("capture", start, event.id, gameDate).id))).map((event) => event.id));
  const selection = selectDailyCaptures(discovery.events, attempted, start);
  log({
    step: "plan",
    gameDate,
    mode: execute ? "execute" : "dry-run",
    selected: selection.selected.map((event) => ({ eventId: event.id, tipoffUtc: event.commenceTimeUtc, game: `${event.awayTeam} @ ${event.homeTeam}`, attempted: attempted.has(event.id), minutesToTipoff: Math.round(minutesToTipoff(event.commenceTimeUtc, start)) })),
    captureNow: selection.captureNow.map((event) => event.id),
    skipped: selection.skipped,
    maxCreditsThisRun: selection.captureNow.length,
  });
  if (!execute) return;

  // 3. One request per game, each with its own single-use approval and a fresh gate.
  let failures = 0;
  for (const event of selection.captureNow) {
    const now = new Date();
    if (!inCaptureWindow(event.commenceTimeUtc, now)) { log({ step: "capture-skipped", eventId: event.id, reason: "window closed while this run was working" }); continue; }
    const approval = derivedApproval("capture", now, event.id, gameDate);
    const accounts = accountWithOddsApproval(PROVIDER_ACCOUNTS, approval);
    const manager = new QuotaManager({ accounts, store: new FileUsageStore(dir) });
    const gate = quotaRequestGate(manager, ODDS_ACCOUNT_ID, DAILY_CAPTURE_WORKFLOW, nbaAllowance(now));
    const provider = createTheOddsApiNbaProvider({ apiKey });
    const result = await oneCreditNbaProbe({ eventId: event.id, gate, provider, claim: fileProbeClaim(claimsDir), approvalId: approval.id, scope: DAILY_CAPTURE_SCOPE, captureSink: fileLineCaptureSink(capturesDir) })();
    await saveState(); // throws: no further request without durable state
    if (result.status === "error") {
      log({ step: "capture-refused", eventId: event.id, message: result.message, creditsCharged: result.creditsCharged });
      if (/quota denied/.test(result.message)) break; // a cap, the reserve or stale evidence: every later request would be refused too
      failures += 1;
      continue;
    }
    const stored = result.capture?.status === "stored" || result.capture?.status === "duplicate";
    log({ step: "captured", eventId: event.id, creditsCharged: result.creditsCharged, lines: result.lines.length, capture: result.capture?.status ?? "none" });
    if (!stored) failures += 1;
  }
  if (failures > 0) throw new Error(`${failures} capture(s) failed or were not persisted; see the log above`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message.replace(/apiKey=[^&\s]+/g, "apiKey=<redacted>").slice(0, 300) : "NBA daily capture failed");
  process.exitCode = 1;
});
