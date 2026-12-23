import { Activity, BarChart3, Search, ShieldCheck } from "lucide-react";
import { setChatSlot } from "@/lib/chat/chatSlot";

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
  return (
    <section id="max-evee" aria-labelledby="max-evee-heading" className="scroll-mt-[72px] bg-white px-3 py-10 text-[#111] sm:px-6 sm:py-14 lg:px-8">
      <div className="mx-auto max-w-[1280px]">
        <div className="mx-auto max-w-[760px] px-1 text-center">
          <p className="text-sm font-bold text-[#15803d]">Meet Max Evee, our AI betting analyst</p>
          <h2 id="max-evee-heading" className="mt-2 text-[28px] font-black leading-tight sm:text-[42px]">
            Know why before you bet.
          </h2>
          <p className="mt-3 text-base leading-7 text-[#333]">
            Ask about any NFL game, side, total or player prop. You get an in-depth, organized breakdown of the matchup: who has the edge, where, and
            why. A betting lean is included, but the analysis is what you're paying for.
          </p>
          <p className="mt-3 text-sm font-semibold">Your first breakdown is $1, then $5 each. No account or subscription.</p>
        </div>

        {/* The live chat, not a preview of it. Slightly shorter than the screen, so the page can still be scrolled around it. */}
        <div
          ref={setChatSlot}
          className="mt-8 h-[calc(100svh-120px)] min-h-[520px] overflow-hidden rounded-2xl border border-[#d4d4d4] bg-white shadow-[0_12px_40px_rgba(0,0,0,0.12)]"
        />

        <ul className="mt-10 grid gap-6 px-1 sm:grid-cols-2 lg:grid-cols-4">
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
        <p className="mt-6 text-center text-sm text-[#444]">Built by someone who actually bets. No promised winners.</p>
      </div>
    </section>
  );
}
