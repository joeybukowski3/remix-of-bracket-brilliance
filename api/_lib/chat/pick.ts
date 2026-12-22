// Paid pick generation for "Max Evee" (Chat Part B).
// Primary: Claude Opus with live web search. Hidden fallbacks, in order: a cheaper Claude model
// (also with web search), then Grok on site data only -- Grok is skipped unless its key is set.
// Every call is a fresh generation.

import type { MemoryPick, PickResult } from "./orders.js";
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
- Identify where each team has a real advantage or disadvantage, and how big it is (for example "#4 pass offense vs #27 pass defense"). Compare the last 5 games with the full season to show which way each unit is trending.
- Connect the matchup edges to the market: explain why the line is too high, too low or about right, and what game script the edges point to.
- Add live web research: injuries and practice reports, weather, lineup and coaching news, the current line across books and line movement. Prefer facts from the last 72 hours. If research contradicts site data, trust the newer source and say so.
- For a player prop, the PLAYER section of SITE DATA is the core of the case and the team matchups are support. Cover his role and volume (targets, carries or attempts, share of the team's work) and whether it is rising or falling, his recent results against the number, how this defense handles his position, and the game script. Judge volume before yards: one long play is not a trend. A hit rate over a few games is weak evidence on its own; say when the sample is small. Search for his current injury and practice status, and for teammates in or out who change his share.
- Each block of SITE DATA says when it was updated. Give older data less weight, look up any game it is missing, and never present an old number as current. If the PLAYER section is thin or absent, research his recent games and say that the pick rests on that.
- Do not use or cite any JoeKnowsBall model projection, power rating, "JKB spread" or model pick as evidence; their accuracy is unproven. Base the pick on the matchup data, the market and the research.

Decision rules:
- Give a definite position on that market (the side, over or under, or yes/no on a touchdown). If the edge is thin, still name the lean and set confidence to low.
- "Best line" is the number and price you would bet it at, using a current line you found or the frozen line.
- "Pass if" is the specific number or news where the bet no longer has value (for example "Pass if the line moves to -4.5").
- Never mention other customers, other purchases, or any internal memory. Never promise results.

Finish with a single JSON object and nothing after it, with exactly these keys:
{"bet": string,
 "bestLine": string,
 "confidence": "low" | "medium" | "high",
 "summary": string (2-3 sentences: the bet and the main reason),
 "matchupEdges": [{"area": string (e.g. "NE pass offense vs KC pass defense"), "edge": string (team name, or "even"), "detail": string (1-2 sentences citing the numbers and ranks)}] (4 to 8 items, covering both sides of the ball and the trenches; for a player prop, at least half about the player: his volume, his recent form against the line, and this defense against his position),
 "analysis": string (2-4 short paragraphs separated by blank lines: how the matchups shape the game, recent trend vs season, what the market is missing, and how the research changes the picture),
 "keyStats": string[] (4 to 6 short, concrete numbers that drive the pick),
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
    `SITE DATA (${request.player ? "player log and usage, " : ""}unit-vs-unit matchup analytics, betting splits, injuries)`,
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
        const edges = Array.isArray(o.matchupEdges)
          ? (o.matchupEdges as unknown[])
              .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
              .filter((e) => typeof e.area === "string" && typeof e.edge === "string" && typeof e.detail === "string")
              .slice(0, 8)
              .map((e) => ({ area: String(e.area).trim(), edge: String(e.edge).trim(), detail: String(e.detail).trim() }))
          : [];
        return {
          bet: o.bet.trim(),
          bestLine: o.bestLine.trim(),
          confidence,
          summary: o.summary.trim(),
          keyStats: o.keyStats.slice(0, 8),
          risks: o.risks.slice(0, 5),
          passIf: o.passIf.trim(),
          matchupEdges: edges,
          analysis: typeof o.analysis === "string" ? o.analysis.trim() : "",
        };
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function formatPickText(request: FrozenRequest, pick: PickResult): string {
  const lines = [
    `${ANALYST_NAME}'s breakdown: ${request.awayTeam} @ ${request.homeTeam}`,
    `Market: ${request.lineLabel}`,
    "",
    `The short version: ${pick.summary}`,
  ];
  if (pick.matchupEdges?.length) {
    lines.push("", "Matchup edges:", ...pick.matchupEdges.map((e) => `• ${e.area} — edge: ${e.edge}. ${e.detail}`));
  }
  if (pick.analysis) lines.push("", "The breakdown:", pick.analysis);
  lines.push("", "Key stats:", ...pick.keyStats.map((s) => `• ${s}`), "", "Risks:", ...pick.risks.map((s) => `• ${s}`));
  lines.push("", `THE LEAN: ${pick.bet}`, `Best line: ${pick.bestLine}`, `Confidence: ${pick.confidence}`, `Pass if: ${pick.passIf}`);
  return lines.join("\n");
}

type ContentBlock = { type: string; text?: string; [key: string]: unknown };

async function callClaude(prompt: string, model: string, timeoutMs: number): Promise<{ text: string; model: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  const messages: Array<{ role: "user" | "assistant"; content: string | ContentBlock[] }> = [{ role: "user", content: prompt }];
  const collected: string[] = [];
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
        tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }],
        messages,
      }),
    });
    if (!response.ok) throw new Error(`Claude HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const body = (await response.json()) as { content?: ContentBlock[]; stop_reason?: string; model?: string };
    const content = body.content ?? [];
    for (const block of content) if (block.type === "text" && block.text) collected.push(block.text);
    if (body.stop_reason === "refusal") throw new Error("Claude refused");
    if (body.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content });
      continue;
    }
    return { text: collected.join(""), model: body.model ?? model };
  }
  throw new Error("Claude did not finish after continuations");
}

function grokKey(): string {
  return process.env.GROK_API_KEY || process.env.XAI_API_KEY || "";
}

async function callGrok(prompt: string): Promise<{ text: string; model: string }> {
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
        { role: "system", content: `${SYSTEM_PROMPT}\n\nLive web research is unavailable for this run: rely on the site data and the frozen line.` },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Fallback HTTP ${response.status}`);
  const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return { text: body.choices?.[0]?.message?.content ?? "", model };
}

export type GeneratedPick = { pick: PickResult; model: string; errors: string[] };

type ProviderCall = (prompt: string) => Promise<{ text: string; model: string }>;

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
export async function generatePick(prompt: string): Promise<GeneratedPick> {
  const errors: string[] = [];
  let missing: string[] | null = null;
  for (const { call } of pickProviders()) {
    try {
      const { text, model } = await call(prompt);
      const pick = parsePick(text);
      const gaps = pick ? missingParts(pick) : [];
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
