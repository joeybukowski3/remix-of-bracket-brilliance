import { useEffect } from "react";
import SiteShell from "@/components/layout/SiteShell";
import { usePageSeo } from "@/hooks/usePageSeo";
import { MAX_EVEE_PATH } from "@/lib/chat/analystChat";
import { setChatSlot } from "@/lib/chat/chatSlot";

/** The full-page Max Evee chat. Orders from any page finish here, and paid breakdowns are read here. */
export default function MaxEvee() {
  usePageSeo({
    title: "Max Evee, AI Betting Analyst | Joe Knows Ball",
    description: "Ask Max Evee about any NFL game, side, total or player prop and get an in-depth breakdown with a betting lean. Your first is $1.",
    path: MAX_EVEE_PATH,
  });

  // Buyers arrive here from partway down other pages.
  useEffect(() => window.scrollTo(0, 0), []);

  return (
    <SiteShell>
      <main>
        <h1 className="sr-only">Max Evee, AI betting analyst</h1>
        {/* 73px is the site header, so the chat fills the rest of the screen. */}
        <div ref={setChatSlot} className="h-[calc(100svh-73px)] min-h-[480px]" />
      </main>
    </SiteShell>
  );
}
