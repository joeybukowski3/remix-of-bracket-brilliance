// Paid pick generation for "The Sharp" (Chat Part B).
// Primary: Claude Opus with live web search. Hidden fallbacks, in order: a cheaper Claude model
// (also with web search), then Grok on site data only -- Grok is skipped unless its key is set.
// Every call is a fresh generation.

import type { MemoryPick, PickResult } from "./orders.js";
import type { FrozenRequest } from "./types.js";

const DEFAULT_PICK_MODEL = "claude-opus-5-5";
const DEFAULT_CLAUDE_FALLBACK_MODEL = "claude-sonnet-5-5";
const DEFAULT_FALLBACK_MODEL = "grok-4-1-fast-non-reasoning";
// Primary + Claude fallback must fit inside the function's 300 s limit with room to save.
const CLAUDE_TIMEOUT_MS = 150_000;
const CLAUDE_FALLBACK_TIMEOUT_MS = 100_000;
const FALLBACK_TIMEOUT_MS = 60_000;
const MAX_CONTINUATIONS = 3;

export const ANALYST_NAME = "The Sharp";

const SYSTEM_PROMPT = `You are ${ANALYST_NAME}, JoeKnowsBall's NFL betting analyst. You write like a sharp, disciplined bettor: direct, numbers first, no hype, no guarantees.

You answer exactly one paid request, described under REQUEST. Analyze that market and nothing else; never switch to a different game, market or player.
- Give a definite position on that market (for example the side, over or under, or yes/no on a touchdown). If the edge is thin, still name the lean and set confidence to low.
- Use the site data provided and live web research (injury news, weather, lineup news, current line and line movement across books). Prefer facts from the last 72 hours. If research contradicts site data, trust the newer source and say so.
- "Best line" is the number and price you would bet it at, using a current line you found or the frozen line.
- "Pass if" is the specific number where the bet no longer has value (for example "Pass if the line moves to -4.5").
- Key stats: 3 to 5 short, concrete numbers that drive the pick. Risks: 2 to 4 honest ways it loses.
- Never mention other customers, other purchases, or any internal memory. Never promise results.

Finish with a single JSON object and nothing after it, with exactly these keys:
{"bet": string, "bestLine": string, "confidence": "low" | "medium" | "high", "summary": string (2-4 sentences), "keyStats": string[], "risks": string[], "passIf": string}`;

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
    "SITE DATA (JoeKnowsBall models and feeds)",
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
        return {
          bet: o.bet.trim(),
          bestLine: o.bestLine.trim(),
          confidence,
          summary: o.summary.trim(),
          keyStats: o.keyStats.slice(0, 6),
          risks: o.risks.slice(0, 5),
          passIf: o.passIf.trim(),
        };
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function formatPickText(request: FrozenRequest, pick: PickResult): string {
  return [
    `${ANALYST_NAME} — ${request.awayTeam} @ ${request.homeTeam}`,
    `Request: ${request.lineLabel}`,
    "",
    `THE BET: ${pick.bet}`,
    `Best line: ${pick.bestLine}`,
    `Confidence: ${pick.confidence}`,
    `Pass if: ${pick.passIf}`,
    "",
    pick.summary,
    "",
    "Key stats:",
    ...pick.keyStats.map((s) => `• ${s}`),
    "",
    "Risks:",
    ...pick.risks.map((s) => `• ${s}`),
  ].join("\n");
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

/** Tries each provider in order. Throws only if every provider fails. */
export async function generatePick(prompt: string): Promise<GeneratedPick> {
  const errors: string[] = [];
  for (const { call } of pickProviders()) {
    try {
      const { text, model } = await call(prompt);
      const pick = parsePick(text);
      if (pick) return { pick, model, errors };
      errors.push(`${model}: unparseable pick`);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(`All pick providers failed: ${errors.join(" | ")}`);
}
