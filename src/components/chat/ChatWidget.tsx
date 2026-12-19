import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { MessageCircle, Send, X } from "lucide-react";

// Floating betting-analyst chat (Part A): free intent + confirmation flow.
// Paid analysis/checkout arrives in Part B; "Yes, analyze" currently freezes the request only.

type Hint = { gameId: string; market: string; playerId?: string; propStat?: string; pickMarket?: boolean };
type Choice = { label: string; hint: Hint };
type ReplyKind = "confirm" | "choose" | "refuse" | "clarify" | "info" | "confirmed";
type ApiReply = { kind: ReplyKind; text: string; choices?: Choice[]; request?: { hint: Hint } };

type ChatEntry = {
  id: number;
  role: "user" | "assistant";
  text: string;
  kind?: ReplyKind;
  choices?: Choice[];
  confirmHint?: Hint;
  used?: boolean;
};

const GREETING =
  "Hey! I can give you an expert betting analysis of any NFL game, side, total or player prop. What are you looking at?";
const VISITOR_KEY = "jkb-chat-visitor";
const CONVERSATION_KEY = "jkb-chat-conversation";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

function storedId(storage: () => Storage, key: string): string {
  try {
    const existing = storage().getItem(key);
    if (existing) return existing;
    const id = newId();
    storage().setItem(key, id);
    return id;
  } catch {
    return newId();
  }
}

let entrySeq = 0;
const entry = (e: Omit<ChatEntry, "id">): ChatEntry => ({ ...e, id: ++entrySeq });

export default function ChatWidget() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>(() => [entry({ role: "assistant", text: GREETING, kind: "info" })]);
  const ids = useRef<{ visitorId: string; conversationId: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [entries, open]);

  function getIds() {
    if (!ids.current) {
      ids.current = {
        visitorId: storedId(() => window.localStorage, VISITOR_KEY),
        conversationId: storedId(() => window.sessionStorage, CONVERSATION_KEY),
      };
    }
    return ids.current;
  }

  async function send(body: { action: "message" | "select" | "confirm"; message?: string; hint?: Hint }) {
    setBusy(true);
    try {
      const response = await fetch("/api/chat/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...getIds(), pagePath: location.pathname, ...body }),
      });
      const payload = (await response.json().catch(() => null)) as { reply?: ApiReply } | null;
      const reply = payload?.reply ?? { kind: "info" as const, text: "Something went wrong. Please try again." };
      setEntries((prev) => [
        ...prev,
        entry({
          role: "assistant",
          text: reply.text,
          kind: reply.kind,
          choices: reply.kind === "choose" ? reply.choices : undefined,
          confirmHint: reply.kind === "confirm" ? reply.request?.hint : undefined,
        }),
      ]);
    } catch {
      setEntries((prev) => [...prev, entry({ role: "assistant", text: "I couldn't reach the server. Please try again.", kind: "info" })]);
    } finally {
      setBusy(false);
    }
  }

  function markUsed(id: number) {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, used: true } : e)));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setEntries((prev) => [...prev, entry({ role: "user", text })]);
    void send({ action: "message", message: text });
  }

  function onChoice(e: ChatEntry, choice: Choice) {
    markUsed(e.id);
    setEntries((prev) => [...prev, entry({ role: "user", text: choice.label })]);
    void send({ action: "select", hint: choice.hint });
  }

  function onConfirm(e: ChatEntry) {
    if (!e.confirmHint) return;
    markUsed(e.id);
    setEntries((prev) => [...prev, entry({ role: "user", text: "Yes, analyze" })]);
    void send({ action: "confirm", hint: e.confirmHint });
  }

  function onReject(e: ChatEntry) {
    markUsed(e.id);
    setEntries((prev) => [
      ...prev,
      entry({ role: "user", text: "Not quite" }),
      entry({ role: "assistant", text: "No problem. Tell me the game, market or player you meant.", kind: "info" }),
    ]);
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open the betting analyst chat"
          className="fixed bottom-4 right-4 z-[110] flex h-14 w-14 items-center justify-center rounded-full bg-[#111] text-white shadow-lg transition hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          <MessageCircle className="h-6 w-6" aria-hidden />
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="Betting analyst chat"
          className="fixed inset-0 z-[110] flex flex-col bg-white sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[600px] sm:max-h-[calc(100vh-2rem)] sm:w-[380px] sm:rounded-2xl sm:border sm:border-[#e5e5e5] sm:shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-[#eeeeee] px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-[#111]">JKB Betting Analyst</p>
              <p className="text-xs text-[#666]">NFL sides, totals &amp; player props</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="rounded-full p-2 text-[#444] hover:bg-[#f2f2f2]"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
            {entries.map((e) => (
              <div key={e.id} className={e.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={
                    e.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm bg-[#111] px-3 py-2 text-sm text-white"
                      : "max-w-[90%] rounded-2xl rounded-bl-sm bg-[#f3f3f3] px-3 py-2 text-sm text-[#111]"
                  }
                >
                  <p className="whitespace-pre-wrap">{e.text}</p>

                  {e.kind === "choose" && e.choices && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      {e.choices.map((c) => (
                        <button
                          key={c.label}
                          type="button"
                          disabled={e.used || busy}
                          onClick={() => onChoice(e, c)}
                          className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-1.5 text-left text-sm hover:border-[#111] disabled:opacity-50"
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {e.kind === "confirm" && e.confirmHint && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={e.used || busy}
                        onClick={() => onConfirm(e)}
                        className="rounded-lg bg-[#111] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Yes, analyze — $1 first pick / $5 after
                      </button>
                      <button
                        type="button"
                        disabled={e.used || busy}
                        onClick={() => onReject(e)}
                        className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm disabled:opacity-50"
                      >
                        Not quite
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <p className="text-xs text-[#888]">Checking the board…</p>}
          </div>

          <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-[#eeeeee] px-3 py-2">
            <label htmlFor="jkb-chat-input" className="sr-only">
              Ask about a game, side, total or prop
            </label>
            <input
              id="jkb-chat-input"
              value={input}
              onChange={(ev) => setInput(ev.target.value)}
              maxLength={500}
              placeholder="e.g. What side do you like in the Dallas game?"
              className="min-w-0 flex-1 rounded-full border border-[#d4d4d4] px-3 py-2 text-base sm:text-sm focus:border-[#111] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="rounded-full bg-[#111] p-2 text-white disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden />
            </button>
          </form>
          <p className="px-4 pb-3 text-[11px] leading-snug text-[#777]">
            21+. For entertainment and information only; no guaranteed results. Gambling problem? Call 1-800-GAMBLER.
          </p>
        </section>
      )}
    </>
  );
}
