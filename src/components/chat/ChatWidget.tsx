import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Maximize2, Send, Sparkles, X } from "lucide-react";
import BreakdownText from "@/components/chat/BreakdownText";
import ChatStarters from "@/components/chat/ChatStarters";
import { BREAKDOWN_COPY, MAX_EVEE_PATH, OPEN_CHAT_EVENT, type OpenChatDetail } from "@/lib/chat/analystChat";
import { useChatSlot } from "@/lib/chat/chatSlot";
import { trackChatOpen, trackCheckoutStart, trackPaidOrder } from "@/lib/chat/track";

// Betting-analyst chat: a floating popup, or full size on pages that give it a slot (home, /max-evee).
// Orders continue on /max-evee, so checkout returns there and the breakdown is read full page.
// Part A: free intent + confirmation. Part B: email + 21+ check -> Stripe Checkout -> the paid
// pick shows here on return (?jkb_pick=<session id>), with a "Flag this response" button.

type Hint = { gameId: string; market: string; playerId?: string; propStat?: string; pickMarket?: boolean };
type Choice = { label: string; hint?: Hint; message?: string };
type PageLink = { label: string; href: string };
type ReplyKind = "confirm" | "choose" | "refuse" | "clarify" | "info" | "confirmed" | "fantasy";
type ApiReply = { kind: ReplyKind; text: string; choices?: Choice[]; request?: { hint: Hint; line?: Record<string, string | number | null> }; link?: PageLink; upsell?: Choice };
type EntryKind = ReplyKind | "pick" | "sample";

type ChatEntry = {
  id: number;
  role: "user" | "assistant";
  text: string;
  kind?: EntryKind;
  choices?: Choice[];
  confirmHint?: Hint;
  checkoutHint?: Hint;
  /** The line shown to the buyer, so checkout can tell if it has moved since. */
  seenLine?: Record<string, string | number | null>;
  pickSessionId?: string;
  /** Free Game Preview only: when the sample's game starts. */
  sampleKickoffUtc?: string;
  /** Offers the Free Game Preview under this message. */
  offerSample?: boolean;
  link?: PageLink;
  upsell?: Choice;
  used?: boolean;
};

type PickResponse = {
  status?: "pending" | "paid" | "generating" | "delivered" | "failed";
  lineLabel?: string;
  matchup?: string;
  pickText?: string | null;
  failedText?: string | null;
  flagged?: boolean;
  orderId?: string;
  priceCents?: number;
  repeatOrder?: boolean;
  error?: string;
};

const GREETING =
  "Hey! I write in-depth breakdowns of any NFL game, side, total or player prop when you order, with a betting lean included. Fantasy sit/start questions are free. What are you looking at?";
const VISITOR_KEY = "jkb-chat-visitor";
const CONVERSATION_KEY = "jkb-chat-conversation";
const EMAIL_KEY = "jkb-chat-email";
const LAUNCHER_HIDDEN_KEY = "jkb-chat-launcher-hidden";
const PICK_POLL_MS = 4000;
const PICK_POLL_LIMIT_MS = 6 * 60 * 1000;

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

function readStored(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

let entrySeq = 0;
const entry = (e: Omit<ChatEntry, "id">): ChatEntry => ({ ...e, id: ++entrySeq });

function CheckoutForm({ hint, seenLine, disabled, onDone, onLineChanged }: {
  hint: Hint;
  seenLine: ChatEntry["seenLine"];
  disabled: boolean;
  onDone: (error?: string) => void;
  onLineChanged: (reply: ApiReply) => void;
}) {
  const location = useLocation();
  const [email, setEmail] = useState(() => readStored(EMAIL_KEY));
  const [age, setAge] = useState(false);
  const [optIn, setOptIn] = useState(true);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!age) {
      setError("Please confirm you are 21 or older.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const ids = {
        visitorId: storedId(() => window.localStorage, VISITOR_KEY),
        conversationId: storedId(() => window.sessionStorage, CONVERSATION_KEY),
      };
      const response = await fetch("/api/chat/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...ids, hint, seenLine, email, emailOptIn: optIn, ageConfirmed: age, promoCode: promoCode.trim() || undefined, pagePath: location.pathname }),
      });
      const payload = (await response.json().catch(() => null)) as { url?: string; priceCents?: number; error?: string; reply?: ApiReply } | null;
      if (payload?.reply?.kind === "confirm") {
        onLineChanged(payload.reply);
        return;
      }
      if (!response.ok || !payload?.url) {
        setError(payload?.error ?? "Checkout is unavailable right now. You have not been charged.");
        return;
      }
      try {
        window.localStorage.setItem(EMAIL_KEY, email.trim());
      } catch {
        // storage unavailable; ignore
      }
      trackCheckoutStart(payload.priceCents);
      onDone();
      window.location.assign(payload.url);
    } catch {
      setError("I couldn't reach checkout. You have not been charged.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-2" aria-label="Checkout">
      <label className="text-xs text-[#444]" htmlFor="jkb-chat-email">
        Email (decides $1 first breakdown vs $5 after)
      </label>
      <input
        id="jkb-chat-email"
        type="email"
        required
        value={email}
        onChange={(ev) => setEmail(ev.target.value)}
        placeholder="you@example.com"
        className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#111] focus:outline-none"
      />
      <label className="flex items-start gap-2 text-xs text-[#333]">
        <input type="checkbox" checked={age} onChange={(ev) => setAge(ev.target.checked)} className="mt-0.5" />
        <span>I am 21 or older and sports betting is legal where I am.</span>
      </label>
      <label className="flex items-start gap-2 text-xs text-[#333]">
        <input type="checkbox" checked={optIn} onChange={(ev) => setOptIn(ev.target.checked)} className="mt-0.5" />
        <span>Email me a copy of this breakdown, plus future breakdowns and picks.</span>
      </label>
      {promoOpen ? (
        <div className="flex flex-col gap-1">
          <label className="text-xs text-[#444]" htmlFor="jkb-chat-promo">
            Promo code
          </label>
          <input
            id="jkb-chat-promo"
            value={promoCode}
            onChange={(ev) => setPromoCode(ev.target.value)}
            maxLength={100}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#111] focus:outline-none"
          />
        </div>
      ) : (
        <button type="button" onClick={() => setPromoOpen(true)} className="self-start text-xs text-[#444] underline">
          Have a promo code?
        </button>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={disabled || submitting}
        className="rounded-lg bg-[#111] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {promoCode.trim() ? (submitting ? "Checking your code…" : "Use promo code") : submitting ? "Opening checkout…" : "Continue to secure checkout"}
      </button>
      <p className="text-[11px] text-[#666]">
        You are charged only when your complete breakdown is ready. No guaranteed results. See the{" "}
        <Link to="/refund-policy" className="underline">
          refund policy
        </Link>
        .
      </p>
    </form>
  );
}

function FlagForm({ sessionId }: { sessionId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) return;
    setState("sending");
    setError("");
    try {
      const response = await fetch("/api/chat/flag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, reason }),
      });
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? "Could not send the flag. Please try again.");
        setState("idle");
        return;
      }
      setState("sent");
    } catch {
      setError("Could not send the flag. Please try again.");
      setState("idle");
    }
  }

  if (state === "sent") return <p className="mt-2 text-xs text-[#444]">Thanks. A person will review this breakdown.</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 text-xs text-[#555] underline">
        Flag this response
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-1.5">
      <label htmlFor={`jkb-flag-${sessionId}`} className="text-xs text-[#444]">
        What's wrong with this breakdown?
      </label>
      <textarea
        id={`jkb-flag-${sessionId}`}
        value={reason}
        onChange={(ev) => setReason(ev.target.value)}
        maxLength={500}
        rows={3}
        className="rounded-lg border border-[#d4d4d4] bg-white px-2 py-1.5 text-base sm:text-sm"
      />
      {error && <p className="text-xs text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending" || !reason.trim()}
        className="rounded-lg border border-[#111] bg-white px-3 py-1.5 text-sm disabled:opacity-50"
      >
        Send flag
      </button>
    </form>
  );
}

function SampleButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-2 w-full rounded-lg border border-[#16a34a] bg-white px-3 py-2 text-left text-sm hover:bg-[#f0fdf4]"
    >
      <span className="block font-semibold text-[#166534]">Free Game Preview</span>
      <span className="block text-xs text-[#444]">See a full breakdown before you order one.</span>
    </button>
  );
}

function SampleNotice({ kickoffUtc }: { kickoffUtc: string }) {
  const started = Date.now() >= Date.parse(kickoffUtc);
  return (
    <div className="mb-3 rounded-lg bg-[#f0fdf4] px-3 py-2 text-xs text-[#14532d]">
      <p className="font-bold">Free Game Preview</p>
      <p>
        {started
          ? "This game has already started, so this is an example only, not a current lean."
          : "This is a real breakdown, free to read. Its odds and injuries are from when it was written, so check them before you bet."}
      </p>
    </div>
  );
}

export default function ChatWidget() {
  const location = useLocation();
  const navigate = useNavigate();
  const slot = useChatSlot();
  const [open, setOpen] = useState(false);
  // The full launcher pill can be shrunk to a small icon; remembered across visits.
  const [launcherHidden, setLauncherHidden] = useState(() => readStored(LAUNCHER_HIDDEN_KEY) === "1");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>(() => [entry({ role: "assistant", text: GREETING, kind: "info", offerSample: true })]);
  const ids = useRef<{ visitorId: string; conversationId: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pollingRef = useRef<string | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (entries.length === 1) return;
    list.scrollTop = list.scrollHeight;
    // Breakdowns are long, so start the reader at the top of one.
    const breakdown = [...list.querySelectorAll<HTMLElement>("[data-breakdown]")].at(-1);
    const lastKind = entries.at(-1)?.kind;
    if (breakdown && (lastKind === "sample" || lastKind === "pick")) list.scrollTop += breakdown.getBoundingClientRect().top - list.getBoundingClientRect().top - 12;
  }, [entries, open, slot]);

  // On the home page the chat is always showing, so there it counts from the first tap (send, showSample).
  useEffect(() => {
    if (open || location.pathname === MAX_EVEE_PATH) trackChatOpen();
  }, [open, location.pathname]);

  // The popup stays closed after leaving a page that shows the chat full size.
  useEffect(() => {
    if (slot && open) setOpen(false);
  }, [slot, open]);

  // Returning from Stripe: ?jkb_pick=<session id> or ?jkb_checkout=cancelled.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const sessionId = params.get("jkb_pick");
    const cancelled = params.get("jkb_checkout") === "cancelled";
    if (!sessionId && !cancelled) return;
    // The full page keeps the order in its address, so refreshing shows the breakdown again.
    if (location.pathname !== MAX_EVEE_PATH) params.delete("jkb_pick");
    params.delete("jkb_checkout");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
    setOpen(true);
    if (cancelled) {
      setEntries((prev) => [...prev, entry({ role: "assistant", text: "Checkout cancelled. You have not been charged.", kind: "info" })]);
      return;
    }
    if (sessionId && /^cs_[A-Za-z0-9_]{10,220}$/.test(sessionId) && pollingRef.current !== sessionId) {
      pollingRef.current = sessionId;
      void pollPick(sessionId);
    }
  }, [location.pathname, location.search]);

  async function pollPick(sessionId: string) {
    const free = sessionId.startsWith("cs_promo");
    setEntries((prev) => [
      ...prev,
      entry({ role: "assistant", text: `${free ? "Promo code accepted." : "Checkout complete."} Max Evee is checking the latest news and writing your breakdown now; this usually takes 1–2 minutes. ${free ? "This one is free." : "Your card is on hold and is charged only when the complete breakdown is ready."}`, kind: "info" }),
    ]);
    setBusy(true);
    const started = Date.now();
    try {
      while (Date.now() - started < PICK_POLL_LIMIT_MS) {
        const response = await fetch(`/api/chat/pick?session_id=${encodeURIComponent(sessionId)}`).catch(() => null);
        const payload = (response ? await response.json().catch(() => null) : null) as PickResponse | null;
        if (payload?.status === "delivered" && payload.pickText) {
          trackPaidOrder(payload.orderId, payload.priceCents, payload.repeatOrder === true);
          setEntries((prev) => [...prev, entry({ role: "assistant", text: payload.pickText as string, kind: "pick", pickSessionId: sessionId })]);
          return;
        }
        if (payload?.status === "failed") {
          setEntries((prev) => [
            ...prev,
            entry({
              role: "assistant",
              text: payload.failedText ?? "Something went wrong writing your breakdown. Joey has been notified and will make it right.",
              kind: "info",
            }),
          ]);
          return;
        }
        if (response && response.status === 404) break;
        await new Promise((resolve) => setTimeout(resolve, PICK_POLL_MS));
      }
      setEntries((prev) => [
        ...prev,
        entry({ role: "assistant", text: `Your breakdown is taking longer than usual. Refresh this page in a minute to see it.${free ? "" : " You are charged only when it is ready."}`, kind: "info" }),
      ]);
    } finally {
      setBusy(false);
    }
  }

  function setLauncherCollapsed(hidden: boolean) {
    setLauncherHidden(hidden);
    try {
      window.localStorage.setItem(LAUNCHER_HIDDEN_KEY, hidden ? "1" : "0");
    } catch {
      // storage unavailable; ignore
    }
  }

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
    const afterFantasy = entries.filter((e) => e.role === "assistant" && e.kind !== "sample").slice(-1)[0]?.kind === "fantasy";
    setBusy(true);
    trackChatOpen();
    try {
      const response = await fetch("/api/chat/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...getIds(), pagePath: location.pathname, ...(afterFantasy ? { afterFantasy } : {}), ...body }),
      });
      const payload = (await response.json().catch(() => null)) as { reply?: ApiReply } | null;
      const reply = payload?.reply ?? { kind: "info" as const, text: "Something went wrong. Please try again." };
      setEntries((prev) => [
        ...prev,
        entry({
          role: "assistant",
          text: reply.text,
          kind: reply.kind,
          choices: reply.kind === "choose" || reply.kind === "fantasy" ? reply.choices : undefined,
          link: reply.kind === "fantasy" ? reply.link : undefined,
          upsell: reply.kind === "fantasy" ? reply.upsell : undefined,
          confirmHint: reply.kind === "confirm" ? reply.request?.hint : undefined,
          checkoutHint: reply.kind === "confirmed" ? reply.request?.hint : undefined,
          seenLine: reply.kind === "confirmed" ? reply.request?.line : undefined,
        }),
      ]);
      if (reply.kind === "confirmed" && location.pathname !== MAX_EVEE_PATH) navigate(MAX_EVEE_PATH);
    } catch {
      setEntries((prev) => [...prev, entry({ role: "assistant", text: "I couldn't reach the server. Please try again.", kind: "info" })]);
    } finally {
      setBusy(false);
    }
  }

  function ask(text: string) {
    setEntries((prev) => [...prev, entry({ role: "user", text })]);
    void send({ action: "message", message: text });
  }

  // A page callout opens the chat on its own game. The ref keeps one listener on the latest state.
  const openFromPage = useRef<(detail: OpenChatDetail) => void>(() => {});
  openFromPage.current = (detail) => {
    setOpen(true);
    if (!busy) void send({ action: "select", hint: { gameId: detail.gameId, market: "spread", pickMarket: true } });
  };
  useEffect(() => {
    const onOpen = (event: Event) => openFromPage.current((event as CustomEvent<OpenChatDetail>).detail);
    window.addEventListener(OPEN_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpen);
  }, []);

  async function showSample() {
    trackChatOpen();
    try {
      const { SAMPLE_BREAKDOWN } = await import("@/lib/chat/sampleBreakdown");
      // Opening it again moves it to the end instead of repeating it.
      setEntries((prev) => [
        ...prev.filter((e) => e.kind !== "sample"),
        entry({ role: "assistant", text: SAMPLE_BREAKDOWN.text, kind: "sample", sampleKickoffUtc: SAMPLE_BREAKDOWN.kickoffUtc }),
      ]);
    } catch {
      setEntries((prev) => [...prev, entry({ role: "assistant", text: "I couldn't load the preview. Refresh the page and try again.", kind: "info" })]);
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
    ask(text);
  }

  function onChoice(e: ChatEntry, choice: Choice) {
    markUsed(e.id);
    setEntries((prev) => [...prev, entry({ role: "user", text: choice.label })]);
    if (choice.message) void send({ action: "message", message: choice.message });
    else void send({ action: "select", hint: choice.hint });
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

  const place = (panel: ReactElement) => (slot ? createPortal(panel, slot) : panel);

  return (
    <>
      {!slot && !open && launcherHidden && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open the betting analyst chat"
          title="AI Betting Analyst"
          className="fixed bottom-4 right-4 z-[110] flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#0b1220] to-[#1e293b] text-[#4ade80] shadow-lg ring-2 ring-[#22c55e]/70 transition hover:scale-105 focus:outline-none focus-visible:ring-4"
        >
          <Sparkles className="h-5 w-5" aria-hidden />
        </button>
      )}

      {/* Phones: icon only, so it never covers table data. Larger screens: labeled pill. */}
      {!slot && !open && !launcherHidden && (
        <div className="fixed bottom-4 right-4 z-[110]">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open the betting analyst chat"
            className="group flex items-center gap-3 rounded-full bg-gradient-to-r from-[#0b1220] to-[#1e293b] p-1 text-left sm:py-2 sm:pl-2 sm:pr-5 text-white shadow-[0_10px_30px_rgba(22,163,74,0.35)] ring-2 ring-[#22c55e]/70 transition hover:-translate-y-0.5 hover:ring-[#22c55e] focus:outline-none focus-visible:ring-4"
          >
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16a34a] text-white">
              <Sparkles className="h-5 w-5" aria-hidden />
              <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4ade80] opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex h-3 w-3 rounded-full border-2 border-[#0b1220] bg-[#4ade80]" />
              </span>
            </span>
            <span className="hidden flex-col leading-tight sm:flex">
              <span className="text-sm font-bold tracking-wide">AI Betting Analyst</span>
              <span className="text-xs text-[#86efac]">In-depth game breakdowns</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setLauncherCollapsed(true)}
            aria-label="Shrink the betting analyst button"
            title="Shrink"
            className="absolute -left-2 -top-2 hidden h-6 w-6 sm:flex items-center justify-center rounded-full border border-[#d4d4d4] bg-white text-[#444] shadow hover:bg-[#f2f2f2] focus:outline-none focus-visible:ring-2"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      )}

      {(slot || open) && place(
        <section
          role={slot ? "region" : "dialog"}
          aria-label="Betting analyst chat"
          className={slot ? "flex h-full flex-col bg-white text-[#111]" : "fixed inset-0 z-[110] flex flex-col bg-white sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[640px] sm:max-h-[calc(100vh-2rem)] sm:w-[400px] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-[#e5e5e5] sm:shadow-2xl lg:h-[760px] lg:w-[460px]"}
        >
          <header className="flex items-center justify-between bg-gradient-to-r from-[#0b1220] to-[#1e293b] px-4 py-3 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#16a34a]">
                <Sparkles className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-bold">Max Evee, JKB AI Betting Analyst</p>
                <p className="text-xs text-[#86efac]">{slot ? "Asking is free. You see the price before you order." : "NFL bets, props & fantasy sit/start"}</p>
              </div>
            </div>
            {!slot && (
              <div className="flex items-center">
                <Link to={MAX_EVEE_PATH} aria-label="Open full page" title="Open full page" className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white">
                  <Maximize2 className="h-4 w-4" aria-hidden />
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close chat"
                  className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>
            )}
          </header>

          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3" aria-live="polite">
            <div className={slot ? "mx-auto max-w-[860px] space-y-4 py-2 sm:py-4" : "space-y-3"}>
            {entries.map((e) => (
              <div key={e.id} data-breakdown={e.kind === "sample" || e.kind === "pick" || undefined} className={e.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={`rounded-2xl ${slot ? "px-4 py-3 text-base" : "px-3 py-2 text-sm"} ${
                    e.role === "user"
                      ? "max-w-[85%] rounded-br-sm bg-[#111] text-white"
                      : e.kind === "pick" || e.kind === "sample"
                        ? `rounded-bl-sm border border-[#111] bg-white text-[#111] ${slot ? "w-full sm:px-8 sm:py-6" : "max-w-[95%]"}`
                        : `rounded-bl-sm bg-[#f3f3f3] text-[#111] ${slot ? "max-w-[95%] sm:max-w-[640px]" : "max-w-[90%]"}`
                  }`}
                >
                  {e.kind === "sample" && e.sampleKickoffUtc && <SampleNotice kickoffUtc={e.sampleKickoffUtc} />}
                  {e.kind === "pick" || e.kind === "sample" ? <BreakdownText text={e.text} large={Boolean(slot)} /> : <p className="whitespace-pre-wrap">{e.text}</p>}

                  {e.offerSample && <SampleButton onClick={() => void showSample()} />}

                  {(e.kind === "choose" || e.kind === "fantasy") && e.choices && (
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

                  {e.link && (
                    <Link to={e.link.href} className="mt-2 inline-block text-xs underline">
                      {e.link.label}
                    </Link>
                  )}

                  {e.upsell && (
                    <div className="mt-2 border-t border-[#dddddd] pt-2">
                      <p className="text-xs text-[#444]">Want the full breakdown of this game? Your first is $1.</p>
                      <button
                        type="button"
                        disabled={e.used || busy}
                        onClick={() => onChoice(e, e.upsell as Choice)}
                        className="mt-1.5 w-full rounded-lg border border-[#d4d4d4] bg-white px-3 py-1.5 text-left text-sm hover:border-[#111] disabled:opacity-50"
                      >
                        {e.upsell.label}
                      </button>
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
                        Yes, analyze — $1 first breakdown / $5 after
                      </button>
                      <p className="text-xs text-[#444]">{BREAKDOWN_COPY}</p>
                      <button
                        type="button"
                        disabled={e.used || busy}
                        onClick={() => onReject(e)}
                        className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm disabled:opacity-50"
                      >
                        Not quite
                      </button>
                      <button type="button" onClick={() => void showSample()} className="self-start text-xs text-[#166534] underline">
                        See a Free Game Preview first
                      </button>
                    </div>
                  )}

                  {e.kind === "confirmed" && e.checkoutHint && !e.used && (
                    <CheckoutForm
                      hint={e.checkoutHint}
                      seenLine={e.seenLine}
                      disabled={busy}
                      onDone={() => markUsed(e.id)}
                      onLineChanged={(reply) => {
                        markUsed(e.id);
                        setEntries((prev) => [
                          ...prev,
                          entry({ role: "assistant", text: reply.text, kind: "confirm", confirmHint: reply.request?.hint }),
                        ]);
                      }}
                    />
                  )}

                  {e.kind === "sample" && (
                    <p className="mt-3 border-t border-[#dddddd] pt-3 text-sm font-semibold">
                      Want one for your game? Type any NFL game, total or player prop below. Your first is $1, then $5.
                    </p>
                  )}

                  {e.kind === "pick" && e.pickSessionId && (
                    <>
                      <p className="mt-2 text-[11px] text-[#666]">
                        21+. For entertainment and information only; no guaranteed results. Gambling problem? Call 1-800-GAMBLER.
                      </p>
                      <FlagForm sessionId={e.pickSessionId} />
                    </>
                  )}
                </div>
              </div>
            ))}
            {slot && entries.length === 1 && <ChatStarters disabled={busy} onAsk={ask} />}
            {busy && <p className="text-xs text-[#888]">Checking the board…</p>}
            </div>
          </div>

          <form onSubmit={onSubmit} className={`flex items-center gap-2 border-t border-[#eeeeee] ${slot ? "px-4 py-3 sm:justify-center" : "px-3 py-2"}`}>
            <label htmlFor="jkb-chat-input" className="sr-only">
              Ask about a game, side, total or prop
            </label>
            <input
              id="jkb-chat-input"
              value={input}
              onChange={(ev) => setInput(ev.target.value)}
              maxLength={500}
              placeholder="e.g. What side do you like in the Dallas game?"
              className={`min-w-0 flex-1 rounded-full border focus:border-[#111] focus:outline-none ${slot ? "min-h-12 max-w-[800px] border-[#8a8a8a] px-5 text-base focus:ring-2 focus:ring-[#15803d]/40" : "border-[#d4d4d4] px-3 py-2 text-base sm:text-sm"}`}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className={`rounded-full bg-[#111] text-white disabled:opacity-40 ${slot ? "flex h-12 w-12 shrink-0 items-center justify-center" : "p-2"}`}
            >
              <Send className="h-4 w-4" aria-hidden />
            </button>
          </form>
          <p className={`px-4 pb-3 leading-snug ${slot ? "text-xs text-[#555] sm:text-center" : "text-[11px] text-[#777]"}`}>
            21+. For entertainment and information only; no guaranteed results. Gambling problem? Call 1-800-GAMBLER.{" "}
            <Link to="/refund-policy" className="underline">
              Refund policy
            </Link>
          </p>
        </section>
      )}
    </>
  );
}
