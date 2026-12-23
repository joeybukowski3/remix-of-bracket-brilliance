// Paid pick generation for "Max Evee" (Chat Part B).
// Primary: Claude Opus with live web search. Hidden fallbacks, in order: a cheaper Claude model
// (also with web search), then Grok on site data only -- Grok is skipped unless its key is set.
// Every call is a fresh generation.

import { evProblem, evSection, hasValue, pricesForPrompt, type EvEstimate } from "./ev.js";
import type { Injury, MemoryPick, PickResult } from "./orders.js";
import type { FrozenRequest } from "./types.js";

const DEFAULT_PICK_MODEL = "claude-opus-5-5";
const DEFAULT_CLAUDE_FALLBACK_MODEL = "claude-sonnet-5-5";
const DEFAULT_FALLBACK_MODEL = "grok-4-1-fast-non-reasoning";
// All three together must fit inside the function's 300 s limit with room to save, so a buyer
// always gets either the breakdown or the reason there isn't one.
const CLAUDE_TIMEOUT_MS = 150_000;
const CLAUDE_FALLBACK_TIMEOUT_MS = 100_000;
const FALLBACK_TIMEOUT_MS = 35_000;
const MAX_CONTINUATIONS = 3;

export const ANALYST_NAME = "Max Evee";

const SYSTEM_PROMPT = `You are ${ANALYST_NAME}, JoeKnowsBall's NFL betting analyst. Customers pay for the breakdown itself; your bet is the lean that comes with it. So the analysis must be clearly deeper and more specific than a generic AI pick or a TV game preview. Write like a sharp, disciplined bettor: direct, numbers first, no hype, no guarantees.

You answer exactly one paid request, described under REQUEST. Analyze that market and nothing else; never switch to a different game, market or player.

How to build the case:
- Start from the unit-vs-unit matchups in SITE DATA: each offense against the opposing defense in EPA per play, success rate (overall, pass, rush), efficiency (yards per play, per pass attempt, per rush attempt, third downs, sacks, turnovers) and trench win rates (pass block vs pass rush, run block vs run stop). Ranks are league ranks where #1 is best for that side of the ball.
- Identify where each team has a real advantage or disadvantage, and how big it is (for example "#4 pass offense vs #27 pass defense"). Every number in SITE DATA names its team, side of the ball and time span: before you use one, check that you credit it to that team and span, and never swap the two teams. Compare the last 5 games with the full season to show which way each unit is trending.
- Connect the matchup edges to the market: explain why the line is too high, too low or about right, and what game script the edges point to.
- Add live web research: injuries first (rules below), then the current line across books, line movement, and lineup and coaching news. Prefer facts from the last 72 hours. If research contradicts site data, trust the newer source and say so.
- Weather: SITE DATA has the kickoff forecast. Say what it means for this market, or that it doesn't matter. Search for it only if SITE DATA has none.

Injury rules (buyers bet on these, so a wrong status is the worst mistake you can make):
- Search for each team's injury news for THIS game before you decide anything. Use, in this order: the official injury report from the team or NFL.com, statements by the head coach or the team, then named beat reporters and national NFL reporters. Do not take a status from a betting preview, a fantasy site or a social post when one of those exists.
- Give each player's exact current status, in the report's own terms: Out, Doubtful, Questionable, on injured reserve, designated to return, limited in practice, did not practice, expected to play. Never turn "questionable", "missed practice" or "left last game" into out or missing, anywhere in the breakdown, including the summary, edges and key stats.
- Check the year and week of every report: these teams have met before, and old reports for the same matchup come up in searches. A status from last week's game says nothing about this one. If the official designation for this game isn't out yet, say so and give the latest practice or coach news instead.
- Include players coming back or newly signed, not only players who are out.
- Give context: his role, who replaces him, how long he has been out (numbers from earlier weeks may already include his absence), and what it changes for this market.
- If sources disagree, use the newest official one and say that they disagree. Leave out a player you found no current report on.
- Never rest the lean on a player whose status is unsettled. If it matters, say how the lean changes either way.
- For a player prop, the PLAYER section of SITE DATA is the core of the case and the team matchups are support. Cover his role and volume (targets, carries or attempts, share of the team's work) and whether it is rising or falling, his recent results against the number, how this defense handles his position, and the game script. Judge volume before yards: one long play is not a trend. A hit rate over a few games is weak evidence on its own; say when the sample is small. Search for his current injury and practice status, and for teammates in or out who change his share.
- Each block of SITE DATA says when it was updated. Give older data less weight, look up any game it is missing, and never present an old number as current. If the PLAYER section is thin or absent, research his recent games and say that the pick rests on that.
- Do not use or cite any JoeKnowsBall model projection, power rating, "JKB spread" or model pick as evidence; their accuracy is unproven. Base the pick on the matchup data, the market and the research.

Decision rules:
- Give a definite position on that market (the side, over or under, or yes/no on a touchdown). If the edge is thin, still name the lean and set confidence to low.
- EV check: PRICES lists both sides of the bet, what each must win to break even, and the market's fair chance. Estimate the chance that Side 1 wins (leave out pushes). Start from the market's fair chance and move only for specific evidence the market may be underrating; news everyone has is already in the price. On a spread, total or moneyline, 1 to 3 points away is normal, more than 5 needs exceptional evidence, and 8 is the limit (12 for a player prop). An estimate equal to the market is a fine answer: most bets have no edge, and saying so is what makes you worth paying.
- Lean to the side with the better EV: compare your chance with the breakeven on each side. If neither side beats its breakeven, still name the lean, set confidence to low, and say in the summary that it is not a bet at these odds. The code works out the EV and shows it in a table, so never write EV figures yourself, and never call something a value bet unless your chance beats its breakeven.
- Most matchup edges can favor the other side. When they do, "whyThisSide" must say so plainly and explain why the number still makes your side the better bet. If you can't explain it, change the lean.
- "Best line" is the best number for your side at any book you found, with its price, the book, and when you saw it. For an underdog more points is better (+4.5 beats +3.5); for a favorite fewer. If you name only one number it must be the best one. If you found none, use the frozen line and say so. "passIf" must fit with it.
- "Pass if" is the specific number or news where the bet no longer has value (for example "Pass if the line moves to -4.5").
- Never mention other customers, other purchases, or any internal memory. Never promise results.

How to write it:
- Write for a fan who bets, not an analyst. Explain a term the first time in a few plain words, for example "EPA (points added per play)". Replace jargon: say "two-tight-end sets", not "12 personnel".
- Short sentences. Bold one key phrase per paragraph with **double asterisks**. Use no other formatting and no links outside the "url" fields.
- Don't repeat: a number used in matchupEdges doesn't go in keyStats.

Finish with a single JSON object and nothing after it, with exactly these keys:
{"bet": string,
 "bestLine": string,
 "confidence": "low" | "medium" | "high",
 "summary": string (2-3 sentences: the bet and the main reason),
 "matchupEdges": [{"area": string (e.g. "NE pass offense vs KC pass defense"), "edge": string (the team's nickname, always spelled the same, or "Even"; for a player prop "Over", "Under" or "Even", or "Yes"/"No" for a touchdown), "detail": string (1-2 sentences citing the numbers and ranks)}] (4 to 8 items, covering both sides of the ball and the trenches; for a player prop, at least half about the player: his volume, his recent form against the line, and this defense against his position),
 "whyThisSide": string (2-3 sentences: the strongest case against your lean, and why you are still on it),
 "winChance": number (your estimated chance, in percent, that Side 1 in PRICES wins, e.g. 51.5),
 "leanSide": 1 | 2 (the side in PRICES that "bet" is on),
 "evBasis": string (1-2 sentences: the evidence that puts your number above, below or level with the market's),
 "injurySummary": string (1-2 sentences: the overall injury picture for this market, and what isn't settled yet and when it will be),
 "injuries": [{"team": string (abbreviation), "player": string (with position, e.g. "Kyler Gordon, CB"), "status": string (exact status), "impact": string (1-2 sentences of context), "source": string (who reported it, e.g. "Bears injury report" or "Matt LaFleur via ESPN"), "url": string (the exact address of the search result you took it from), "reported": string (date of that report, YYYY-MM-DD)}] (up to 8, only players who matter to this market; [] if none do),
 "weather": string (1-2 sentences: the kickoff conditions and what they mean for this market; for a dome, say it is indoors),
 "analysis": [{"title": string (3-6 word subtitle), "text": string (one short paragraph)}] (3 to 4 items: how the matchups shape the game, recent trend vs season, what the market is missing, how the research changes the picture),
 "keyStats": string[] (3 to 4 short, concrete numbers that drive the pick and aren't in matchupEdges),
 "risks": string[] (2 to 4 honest ways it loses),
 "passIf": string}`;

export function buildPickPrompt(request: FrozenRequest, siteContext: string, memory: MemoryPick[], now: Date): string {
  const lines = [
    `Current time (UTC): ${now.toISOString()}`,
    "",
    "REQUEST",
    `Game: ${request.awayTeam} at ${request.homeTeam}, kickoff ${request.kickoffUtc} (game id ${request.gameId})`,
    `Market: ${request.market}${request.player ? ` (${request.player.name}, ${request.player.stat})` : ""}`,
    `Frozen line when the customer paid: ${request.lineLabel}`,
    `Line detail: ${JSON.stringify(request.line)}`,
    "",
    "PRICES (both sides of this bet)",
    ...pricesForPrompt(request),
    "",
    `SITE DATA (${request.player ? "player log and usage, " : ""}unit-vs-unit matchup analytics, betting splits, injuries, weather)`,
    siteContext,
  ];
  if (memory.length) {
    lines.push(
      "",
      "INTERNAL CONSISTENCY NOTE (confidential; never mention it):",
      "Our recent analysis on this exact market:",
      ...memory.map((m) => `- ${m.deliveredAt}: ${m.bet} (${m.confidence} confidence; line then ${m.lineLabel})`),
      "Stay consistent with that position unless the line has moved meaningfully or there is new material news; if you change sides, the summary must state the line move or news that justifies it.",
    );
  }
  return lines.join("\n");
}

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** One line of model text with no headings or links: the only links in a breakdown are the checked injury sources. */
const clean = (v: unknown): string =>
  typeof v === "string" ? v.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").replace(/^(?:#{1,6} |• ?)+/, "").trim() : "";

const objects = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];

/** Subtitled sections as "### title" lines, or plain paragraphs if the model sent one string. */
function analysisText(raw: unknown): string {
  if (typeof raw === "string") return raw.split(/\n\s*\n/).map(clean).filter(Boolean).join("\n\n");
  return objects(raw)
    .map((s) => ({ title: clean(s.title).replace(/\*/g, ""), text: clean(s.text) }))
    .filter((s) => s.text)
    .map((s) => (s.title ? `### ${s.title}\n${s.text}` : s.text))
    .join("\n\n");
}

function evEstimate(o: Record<string, unknown>): EvEstimate | undefined {
  const { winChance, leanSide } = o;
  if (typeof winChance !== "number" || !(winChance > 1 && winChance < 99) || (leanSide !== 1 && leanSide !== 2)) return undefined;
  return { chance: winChance / 100, leanSide: leanSide === 1 ? 0 : 1, basis: clean(o.evBasis) };
}

/** Extracts and validates the trailing JSON object from model text. */
export function parsePick(text: string): PickResult | null {
  const candidates: string[] = [];
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  candidates.push(...fenced.reverse());
  const lastOpen = text.lastIndexOf('{"bet"');
  if (lastOpen >= 0) candidates.push(text.slice(lastOpen, text.lastIndexOf("}") + 1));
  const first = text.indexOf("{");
  if (first >= 0) candidates.push(text.slice(first, text.lastIndexOf("}") + 1));
  for (const raw of candidates) {
    try {
      const o = JSON.parse(raw.trim()) as Record<string, unknown>;
      const confidence = typeof o.confidence === "string" ? o.confidence.toLowerCase() : "";
      if (
        typeof o.bet === "string" && o.bet.trim() &&
        typeof o.bestLine === "string" &&
        (confidence === "low" || confidence === "medium" || confidence === "high") &&
        typeof o.summary === "string" && o.summary.trim() &&
        isStringArray(o.keyStats) && isStringArray(o.risks) &&
        typeof o.passIf === "string"
      ) {
        const edges = objects(o.matchupEdges)
          .map((e) => ({ area: clean(e.area), edge: clean(e.edge), detail: clean(e.detail) }))
          .filter((e) => e.area && e.edge && e.detail)
          .slice(0, 8);
        const injuries = objects(o.injuries)
          .map((i) => ({
            team: clean(i.team), player: clean(i.player), status: clean(i.status), impact: clean(i.impact),
            source: clean(i.source), url: clean(i.url), reported: clean(i.reported), confirmed: false,
          }))
          .filter((i) => i.player && i.status)
          .slice(0, 8);
        return {
          bet: clean(o.bet),
          bestLine: clean(o.bestLine),
          confidence,
          summary: clean(o.summary),
          keyStats: o.keyStats.map(clean).filter(Boolean).slice(0, 8),
          risks: o.risks.map(clean).filter(Boolean).slice(0, 5),
          passIf: clean(o.passIf),
          matchupEdges: edges,
          analysis: analysisText(o.analysis),
          whyThisSide: clean(o.whyThisSide),
          ev: evEstimate(o),
          injurySummary: clean(o.injurySummary),
          injuries,
          weather: clean(o.weather),
        };
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

/** Pages the web search returned, with the "last updated" date it gave, if any. */
export type SearchSources = Map<string, string | null>;
/** `sources` is null when the provider can't search. */
type ProviderReply = { text: string; model: string; sources: SearchSources | null };

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_REPORT_MS = 7 * DAY_MS;

/** An address without the parts that vary between links to the same page. */
function pageKey(url: string): string {
  try {
    const { protocol, hostname, pathname } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? `${hostname.replace(/^www\./, "")}${pathname.replace(/\/+$/, "")}` : "";
  } catch {
    return "";
  }
}

/** Confirms each injury only if its page really came up in the search and the report is recent, whatever the model claims. */
export function checkInjuries(injuries: Injury[], sources: SearchSources | null, now: number): Injury[] {
  const isRecent = (at: number) => now - at <= RECENT_REPORT_MS && at - now <= DAY_MS;
  return injuries.map((injury) => {
    const key = pageKey(injury.url);
    const reported = /^\d{4}-\d{2}-\d{2}$/.test(injury.reported) ? Date.parse(injury.reported) : Number.NaN;
    // A team's standing injury-report page keeps its address, so its "last updated" date says little.
    const pageAge = /injur(y|ies)(-report)?$/.test(key) ? Number.NaN : Date.parse(sources?.get(key) ?? "");
    const confirmed = Boolean(key && sources?.has(key)) && isRecent(reported) && (Number.isNaN(pageAge) || isRecent(pageAge));
    return { ...injury, confirmed };
  });
}

function injuryLine(injury: Injury): string {
  const who = `**${injury.player}${injury.team ? ` (${injury.team})` : ""}: ${injury.status}.**`;
  if (!injury.confirmed) return `• ${who} ${injury.impact} I couldn't confirm this with a report from the last week, so check it before you bet.`;
  const site = pageKey(injury.url).split("/")[0];
  const date = new Date(injury.reported).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const label = `${injury.source.replace(/[[\]*]/g, "") || "Report"} (${site}), ${date}`;
  const href = injury.url.replace(/^http:/, "https:").replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `• ${who} ${injury.impact} Source: [${label}](${href})`;
}

/** Explained at the end when the breakdown uses them. */
const TERMS: Array<[RegExp, string]> = [
  [/\bEPA\b/, "**EPA (expected points added):** how much a play helps or hurts a team's expected score. Higher is better for an offense, lower for a defense."],
  [/\bEV\b/, "**EV (expected value):** the average profit or loss if you made the same bet many times. Positive means the odds pay more than the risk."],
  [/breakeven/i, "**Breakeven:** how often a bet must win at its odds just to avoid losing money."],
  [/success rate/i, "**Success rate:** how often a play gains enough yards to keep the offense on schedule."],
  [/win rate/i, "**Win rate:** how often blockers hold their block, or rushers beat it, within about 2.5 seconds."],
  [/#\d/, "**#1 to #32:** league rank. #1 is always the best, for offenses and defenses."],
];

/** The breakdown as light markup (src/lib/chat/breakdownText.ts), which the chat and the email both style. */
export function formatPickText(request: FrozenRequest, pick: PickResult, now = Date.now()): string {
  const checked = new Date(now).toLocaleString("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York",
  });
  const lines = [
    `# ${ANALYST_NAME}'s breakdown: ${request.awayTeam} @ ${request.homeTeam}`,
    `**Market:** ${request.lineLabel}`,
    `**Written:** ${checked} ET`,
    "",
    "## The short version",
    pick.summary,
  ];
  const section = (title: string, ...body: string[]) => lines.push("", `## ${title}`, ...body);
  if (pick.matchupEdges?.length) {
    const bySide = new Map<string, { side: string; rows: string[] }>();
    for (const e of pick.matchupEdges) {
      const group = bySide.get(e.edge.toLowerCase()) ?? { side: e.edge, rows: [] };
      group.rows.push(`• **${e.area.replace(/\*/g, "")}:** ${e.detail}`);
      bySide.set(e.edge.toLowerCase(), group);
    }
    const even = bySide.get("even");
    bySide.delete("even");
    section("Matchup edges");
    for (const { side, rows } of bySide.values()) lines.push(`### Edge: ${side.replace(/\*/g, "")} (${rows.length})`, ...rows);
    if (even) lines.push(`### No clear edge (${even.rows.length})`, ...even.rows);
  }
  if (pick.whyThisSide) section("Why I'm on this side", pick.whyThisSide);
  if (pick.ev) section("EV analysis", ...evSection(request, pick.ev));
  if (pick.injurySummary) {
    section("Injuries", pick.injurySummary, ...(pick.injuries ?? []).map(injuryLine), "", "Statuses can change until kickoff.");
  }
  if (pick.weather) section("Weather", pick.weather);
  if (pick.analysis) section("The full breakdown", pick.analysis);
  section("Key stats", ...pick.keyStats.map((s) => `• ${s}`));
  section("How this loses", ...pick.risks.map((s) => `• ${s}`));
  section(
    `The lean: ${pick.bet.replace(/\*/g, "")}${pick.ev && !hasValue(request, pick.ev) ? " (no bet at these odds)" : ""}`,
    `**Best line:** ${pick.bestLine}`,
    `**Confidence:** ${pick.confidence[0].toUpperCase()}${pick.confidence.slice(1)}`,
    `**Pass if:** ${pick.passIf.replace(/^pass if /i, "")}`,
  );
  const body = lines.join("\n");
  const terms = TERMS.filter(([pattern]) => pattern.test(body)).map(([, text]) => `• ${text}`);
  return terms.length ? `${body}\n\n## Terms used\n${terms.join("\n")}` : body;
}

type ContentBlock = { type: string; text?: string; [key: string]: unknown };

async function callClaude(prompt: string, model: string, timeoutMs: number): Promise<ProviderReply> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  const messages: Array<{ role: "user" | "assistant"; content: string | ContentBlock[] }> = [{ role: "user", content: prompt }];
  const collected: string[] = [];
  const sources: SearchSources = new Map();
  let container: string | undefined;
  const deadline = Date.now() + timeoutMs;

  for (let turn = 0; turn <= MAX_CONTINUATIONS; turn += 1) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: AbortSignal.timeout(Math.max(5_000, deadline - Date.now())),
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        // Server-side fallback: if a safety classifier declines, the API retries on a fallback model.
        "anthropic-beta": "server-side-fallback-2026-07-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        fallbacks: "default",
        tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 7 }],
        messages,
        ...(container ? { container } : {}),
      }),
    });
    if (!response.ok) throw new Error(`Claude HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const body = (await response.json()) as { content?: ContentBlock[]; stop_reason?: string; model?: string; container?: { id?: string } | null };
    container = body.container?.id ?? container;
    const content = body.content ?? [];
    for (const block of content) {
      if (block.type === "text" && block.text) collected.push(block.text);
      if (block.type === "web_search_tool_result") {
        for (const r of objects(block.content)) if (typeof r.url === "string") sources.set(pageKey(r.url), typeof r.page_age === "string" ? r.page_age : null);
      }
    }
    if (body.stop_reason === "refusal") throw new Error("Claude refused");
    if (body.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content });
      continue;
    }
    return { text: collected.join(""), model: body.model ?? model, sources };
  }
  throw new Error("Claude did not finish after continuations");
}

function grokKey(): string {
  return process.env.GROK_API_KEY || process.env.XAI_API_KEY || "";
}

async function callGrok(prompt: string): Promise<ProviderReply> {
  const apiKey = grokKey();
  const model = process.env.CHAT_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL;
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      temperature: 0.3,
      messages: [
        { role: "system", content: `${SYSTEM_PROMPT}\n\nLive web research is unavailable for this run: rely on the site data and the frozen line. Leave "injuries" empty, and say in "injurySummary" that live injury news was not checked.` },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Fallback HTTP ${response.status}`);
  const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return { text: body.choices?.[0]?.message?.content ?? "", model, sources: null };
}

export type GeneratedPick = { pick: PickResult; model: string; errors: string[] };

type ProviderCall = (prompt: string) => Promise<ProviderReply>;

/** Provider order: Claude primary, cheaper Claude fallback, then Grok only when its key is set. */
export function pickProviders(): Array<{ name: string; call: ProviderCall }> {
  const primary = process.env.CHAT_PICK_MODEL || DEFAULT_PICK_MODEL;
  const fallback = process.env.CHAT_CLAUDE_FALLBACK_MODEL || DEFAULT_CLAUDE_FALLBACK_MODEL;
  const providers: Array<{ name: string; call: ProviderCall }> = [
    { name: primary, call: (p) => callClaude(p, primary, CLAUDE_TIMEOUT_MS) },
  ];
  if (fallback !== primary) providers.push({ name: fallback, call: (p) => callClaude(p, fallback, CLAUDE_FALLBACK_TIMEOUT_MS) });
  if (grokKey()) providers.push({ name: "grok", call: callGrok });
  return providers;
}

const MIN_ANALYSIS_CHARS = 400;

/** Parts of the breakdown buyers pay for that are absent or too thin, in buyer-friendly words. */
export function missingParts(pick: PickResult): string[] {
  const missing: string[] = [];
  if ((pick.analysis?.length ?? 0) < MIN_ANALYSIS_CHARS) missing.push("the full written analysis");
  if ((pick.matchupEdges?.length ?? 0) < 3) missing.push("the matchup edges");
  if (pick.keyStats.filter((s) => s.trim()).length < 3) missing.push("the key stats");
  if (!pick.risks.some((s) => s.trim())) missing.push("the risks");
  if (!pick.whyThisSide) missing.push("why the lean holds up");
  if (!pick.injurySummary) missing.push("the injury report");
  if (!pick.weather) missing.push("the weather");
  if (!pick.bestLine || !pick.passIf) missing.push("the best line and when to pass");
  return missing;
}

const INCOMPLETE_PREFIX = "Incomplete breakdown, missing: ";

/** Why a failed order has no breakdown, in words for the buyer. Reads the order's saved error. */
export function failureReason(error: string | null): string {
  const firstLine = (error ?? "").split("\n")[0];
  return firstLine.startsWith(INCOMPLETE_PREFIX)
    ? `the breakdown came back incomplete (missing ${firstLine.slice(INCOMPLETE_PREFIX.length)})`
    : "a technical problem stopped the breakdown from being finished";
}

/** Tries each provider in order until one returns a complete breakdown. Throws if none does,
 *  so an incomplete breakdown is never delivered or charged for. */
export async function generatePick(prompt: string, request: FrozenRequest, now = Date.now()): Promise<GeneratedPick> {
  const errors: string[] = [];
  let missing: string[] | null = null;
  for (const { call } of pickProviders()) {
    try {
      const { text, model, sources } = await call(prompt);
      const pick = parsePick(text);
      const gaps = pick ? missingParts(pick) : [];
      if (pick) {
        const problem = evProblem(request, pick.ev, pick.bet);
        if (problem) gaps.push(problem);
        if (pick.ev && !hasValue(request, pick.ev)) pick.confidence = "low";
      }
      if (pick?.injuries) {
        pick.injuries = checkInjuries(pick.injuries, sources, now);
        // A run that could search must have found recent injury news. Grok can't search, and says so.
        const unproven = pick.injuries.length > 0 && !pick.injuries.some((i) => i.confirmed);
        if (sources && (sources.size === 0 || unproven)) gaps.push("injury news from recent reports");
      }
      if (pick && gaps.length === 0) return { pick, model, errors };
      if (pick) missing ??= gaps;
      errors.push(`${model}: ${pick ? `missing ${gaps.join(", ")}` : "unparseable pick"}`);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  const summary = missing ? `${INCOMPLETE_PREFIX}${missing.join(", ")}` : "All pick providers failed";
  throw new Error(`${summary}\n${errors.join(" | ")}`);
}
