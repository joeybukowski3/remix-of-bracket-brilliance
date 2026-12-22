import { useEffect, useRef, useState, type FormEvent } from "react";
import { Activity, BarChart3, Search, Send, ShieldCheck, Sparkles } from "lucide-react";
import { ASK_BOX_VISIBLE_ATTR, askAnalystChat } from "@/lib/chat/analystChat";
import { FALLBACK_STARTERS, FANTASY_STARTER, buildStarters, type ScheduledGame } from "@/lib/chat/starters";

const SEASON = 2026;

// Each claim matches what the paid breakdown does today (api/_lib/chat/pick.ts and liveLines.ts).
const SELLING_POINTS = [
  {
    icon: Search,
    title: "Researched when you order",
    text: "Max Evee searches for the latest injuries, news, weather and line movement, then writes your breakdown. Nothing is pre-written.",
  },
  {
    icon: Activity,
    title: "Live line check before you pay",
    text: "Spreads, totals and moneylines are checked against the current market. If a line isn't live, Max Evee tells you.",
  },
  {
    icon: BarChart3,
    title: "Built on real matchup data",
    text: "Offense against defense in EPA, success rate, efficiency and trench play, with league ranks and recent form.",
  },
  {
    icon: ShieldCheck,
    title: "Shows the risks, not just the case",
    text: "You get a confidence level, the ways the bet can lose, and the number where you should pass.",
  },
];

export default function MaxEveeSection() {
  const [starters, setStarters] = useState(FALLBACK_STARTERS);
  const [question, setQuestion] = useState("");
  const askBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/data/nfl/${SEASON}/games.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { games?: ScheduledGame[] } | null) => {
        if (!cancelled && Array.isArray(body?.games)) setStarters(buildStarters(body.games, Date.now()));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // While this box is on screen the floating chat button hides, so it never covers the send button on phones.
  useEffect(() => {
    if (!askBoxRef.current || typeof IntersectionObserver === "undefined") return;
    const root = document.documentElement;
    const observer = new IntersectionObserver((records) => root.toggleAttribute(ASK_BOX_VISIBLE_ATTR, records[records.length - 1].isIntersecting));
    observer.observe(askBoxRef.current);
    return () => {
      observer.disconnect();
      root.removeAttribute(ASK_BOX_VISIBLE_ATTR);
    };
  }, []);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text) return;
    setQuestion("");
    askAnalystChat(text);
  }

  return (
    <section id="max-evee" aria-labelledby="max-evee-heading" className="scroll-mt-[72px] bg-white px-4 py-12 text-[#111] sm:px-6 sm:py-16 lg:px-8">
      <div className="mx-auto grid max-w-[1120px] gap-x-14 gap-y-8 lg:grid-cols-2 lg:gap-y-6">
        <div>
          <p className="text-sm font-bold text-[#15803d]">Meet Max Evee, our AI betting analyst</p>
          <h2 id="max-evee-heading" className="mt-2 text-[26px] font-black leading-tight sm:text-[34px]">
            Know why before you bet.
          </h2>
          <p className="mt-3 text-base leading-7 text-[#333]">
            Ask about any NFL game, side, total or player prop. You get an in-depth, organized breakdown of the matchup: who has the edge, where, and
            why. A betting lean is included, but the analysis is what you're paying for.
          </p>
        </div>

        {/* After the chat box on phones, so visitors reach it sooner; under the intro on larger screens. */}
        <div className="order-last lg:order-none lg:col-start-1">
          <ul className="space-y-4">
            {SELLING_POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#15803d]" aria-hidden />
                <div>
                  <p className="text-sm font-bold">{title}</p>
                  <p className="mt-0.5 text-sm leading-6 text-[#444]">{text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm font-semibold">Your first breakdown is $1, then $5 each. No account or subscription.</p>
          <p className="mt-1 text-sm text-[#444]">Built by someone who actually bets. No promised winners.</p>
        </div>

        <div ref={askBoxRef} className="overflow-hidden rounded-2xl border border-[#d4d4d4] bg-white lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center shadow-[0_12px_40px_rgba(0,0,0,0.12)]">
          <div className="flex items-center gap-3 bg-[#0b1220] px-4 py-3 text-white">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#15803d]">
              <Sparkles className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-bold">Ask Max Evee</p>
              <p className="text-xs text-[#86efac]">Asking is free. You see the price before you order.</p>
            </div>
          </div>
          <div className="px-4 py-5 sm:px-5">
            <p className="max-w-[90%] rounded-2xl rounded-bl-sm bg-[#f3f3f3] px-4 py-3 text-sm leading-6">
              Which game or player are you looking at? Ask in your own words, or tap one of these to start.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {starters.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => askAnalystChat(starter)}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-[#d4d4d4] bg-white px-4 py-2 text-left text-sm font-medium hover:border-[#111] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d]"
                >
                  {starter}
                  {starter === FANTASY_STARTER && <span className="shrink-0 text-xs font-semibold text-[#15803d]">Free answer</span>}
                </button>
              ))}
            </div>
            <form onSubmit={onSubmit} className="mt-4 flex items-center gap-2">
              <label htmlFor="max-evee-question" className="sr-only">
                Your question for Max Evee
              </label>
              <input
                id="max-evee-question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                maxLength={500}
                placeholder="Type a game, player or prop"
                className="min-h-12 min-w-0 flex-1 rounded-full border border-[#8a8a8a] bg-white px-4 text-base focus:border-[#111] focus:outline-none focus:ring-2 focus:ring-[#15803d]/40"
              />
              <button
                type="submit"
                disabled={!question.trim()}
                aria-label="Ask Max Evee"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#111] text-white disabled:opacity-40"
              >
                <Send className="h-5 w-5" aria-hidden />
              </button>
            </form>
          </div>
          <p className="border-t border-[#eeeeee] px-4 py-3 text-xs leading-5 text-[#555] sm:px-5">
            21+. For entertainment and information only; no guaranteed results. Gambling problem? Call 1-800-GAMBLER.
          </p>
        </div>
      </div>
    </section>
  );
}
