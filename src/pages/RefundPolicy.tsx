import { Link } from "react-router-dom";
import SiteShell from "@/components/layout/SiteShell";
import { usePageSeo } from "@/hooks/usePageSeo";

// Refund policy and disclaimer for paid AI betting analysis (Chat Part B).
// Plain-language draft: have a professional review it before launch.

export default function RefundPolicy() {
  usePageSeo({
    title: "Refund Policy & Disclaimer | Joe Knows Ball",
    description: "Refund policy and disclaimer for paid AI betting analysis on Joe Knows Ball.",
    path: "/refund-policy",
  });

  return (
    <SiteShell>
      <main className="min-w-0 bg-[#f8fafc]">
        <section className="site-container max-w-3xl space-y-6 py-12 text-slate-800 sm:py-16">
          <h1 className="text-3xl font-bold text-slate-950">Refund Policy &amp; Disclaimer</h1>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-slate-950">What you are buying</h2>
            <p>
              A paid pick is a one-time AI-written betting analysis of the single game, market or player prop you confirm
              in the chat before checkout. It is information and entertainment, not financial advice and not a guarantee
              of any result.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-slate-950">Refunds</h2>
            <ul className="list-disc space-y-1 pl-6">
              <li>Picks are not refunded because a bet loses.</li>
              <li>
                If the analysis did not answer the request you confirmed, could not be delivered, or contains a clear
                factual error, use the <strong>Flag this response</strong> button under your pick and explain why.
              </li>
              <li>Every flag is reviewed by a person. Refunds are decided case by case and are never automatic.</li>
              <li>Approved refunds go back to the original payment method through Stripe.</li>
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-slate-950">Eligibility</h2>
            <p>
              You must be 21 or older and located where sports wagering is legal to use paid picks. Joe Knows Ball does
              not accept or place bets.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-slate-950">Disclaimer</h2>
            <p>
              Betting involves risk. Lines move, news breaks and no analysis wins every time. Never bet more than you can
              afford to lose.
            </p>
            <p className="font-semibold">Gambling problem? Call 1-800-GAMBLER.</p>
          </div>

          <p className="text-sm text-slate-600">
            Questions? Visit the <Link to="/support" className="underline">support page</Link>.
          </p>
        </section>
      </main>
    </SiteShell>
  );
}
