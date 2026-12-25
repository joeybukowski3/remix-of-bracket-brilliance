import { ArrowDown } from "lucide-react";
import { Link } from "react-router-dom";
import { CANONICAL_BASE, usePageSeo } from "@/hooks/usePageSeo";
import { getSeoMeta } from "@/lib/seo";
import SiteShell from "@/components/layout/SiteShell";
import MaxEveeSection from "@/components/home/MaxEveeSection";
import NewsletterSignup from "@/components/NewsletterSignup";
import PickOfTheWeekCard from "@/components/nfl/PickOfTheWeekCard";
import { useJkbPickOfTheWeek } from "@/hooks/useJkbPickOfTheWeek";
import { SITE_TAGLINE } from "@/lib/brand";

const sports = [
  { id: "nfl", name: "NFL", route: "/nfl", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png", logoAlt: "NFL logo" },
  { id: "mlb", name: "MLB", route: "/mlb", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/mlb.png", logoAlt: "MLB logo" },
  { id: "pga", name: "PGA", route: "/pga", logo: "/logos/pga.svg", logoAlt: "PGA logo" },
  { id: "cfb", name: "College Football", route: "/college-football", logo: "/images/leagues/ncaa.svg", logoAlt: "NCAA logo", logoClassName: "h-16 w-16 object-contain", hideLogoFallback: true },
  { id: "nba", name: "NBA", route: "/nba", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nba.png", logoAlt: "NBA logo", locked: true },
] as const;

// Leagues hidden from the home grid while the site focuses on NFL, MLB and PGA.
// Their pages stay live. Remove an id here to show the tile again.
const HIDDEN_SPORT_IDS: ReadonlySet<string> = new Set(["cfb", "nba"]);
const visibleSports = sports.filter((sport) => !HIDDEN_SPORT_IDS.has(sport.id));

function SportCard({
  locked = false,
  logo,
  logoAlt,
  logoClassName,
  hideLogoFallback = false,
  name,
  route,
  gated = false,
}: {
  locked?: boolean;
  logo: string;
  logoAlt: string;
  logoClassName?: string;
  hideLogoFallback?: boolean;
  name: string;
  route: string;
  gated?: boolean;
}) {
  const unavailable = locked || gated;
  const cardClassName = `flex w-full max-w-[160px] flex-col items-center rounded-[14px] border border-black/8 bg-white px-4 py-5 text-center no-underline shadow-[0_4px_20px_rgba(0,0,0,0.08)] max-md:max-w-none ${
    locked
      ? "cursor-default opacity-80"
      : `transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(0,0,0,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20 ${gated ? "opacity-80" : ""}`
  }`;

  const cardContent = (
    <>
      <div className="flex h-[84px] w-full items-center justify-center rounded-[8px]">
        <img
          src={logo}
          alt={logoAlt}
          className={logoClassName ?? "max-h-[72px] w-auto object-contain"}
          onError={(event) => {
            event.currentTarget.style.display = "none";
            const fallback = event.currentTarget.nextElementSibling as HTMLDivElement | null;
            if (fallback) fallback.style.display = "flex";
          }}
        />
        {!hideLogoFallback && (
          <div style={{ display: "none" }} className="hidden h-[72px] items-center justify-center text-[24px] font-bold tracking-[0.02em] text-[#111111]">
            {name}
          </div>
        )}
      </div>
      <span className="mt-3 text-[16px] font-bold text-[#111111]">{name}</span>
      <span className="mt-2 text-[12px] font-semibold text-[#111111]">{unavailable ? "Coming Soon" : "Open"}</span>
    </>
  );

  if (locked) {
    return (
      <div aria-disabled="true" className={cardClassName} style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif' }}>
        {cardContent}
      </div>
    );
  }

  return (
    <Link to={route} className={cardClassName} style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif' }}>
      {cardContent}
    </Link>
  );
}

export default function HomeHeroOnly() {
  const seo = getSeoMeta("home");
  const { artifact: pickOfTheWeek } = useJkbPickOfTheWeek(2026);

  usePageSeo({
    title: seo.title,
    description: seo.description,
    path: seo.path,
    structuredData: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Joe Knows Ball",
      url: CANONICAL_BASE,
    },
  });

  return (
    <SiteShell>
      <main className="bg-[#f8f8f8]" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif' }}>
        <section
          className="relative overflow-hidden"
          style={{
            backgroundImage: "url('/images/Gemini_Generated_Image_r6ys4br6ys4br6ys.png')",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            backgroundSize: "cover",
          }}
        >
          <div className="absolute inset-0 bg-[rgba(0,0,0,0.55)]" />
          <div className="relative mx-auto flex min-h-[calc(100vh-72px)] max-w-[1280px] items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
            <div className="w-full max-w-[920px]">
              <div className="mx-auto flex max-w-[820px] flex-col items-center gap-5 text-center">
                <div className="space-y-2">
                  <h1 className="text-[26px] font-black leading-tight text-white sm:text-[36px]">{SITE_TAGLINE}</h1>
                  <p className="mx-auto max-w-[640px] text-sm leading-6 text-white/85 sm:text-base">
                    Pro-level models, matchup research and prop data, explained in plain English. Make a more educated bet, or dig as deep into the game as you want.
                  </p>
                  <a
                    href="#max-evee"
                    className="!mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#4ade80] px-5 py-2 text-sm font-bold text-[#0b1220] no-underline hover:bg-[#86efac] focus:outline-none focus-visible:ring-4"
                  >
                    Get an NFL game breakdown for $1
                    <ArrowDown className="h-4 w-4" aria-hidden />
                  </a>
                  <p className="text-sm text-white">By our analyst, Max Evee. First one $1, then $5 each. Free sample included.</p>
                </div>
                <h2 className="mt-2 text-[20px] font-bold text-white sm:text-[24px]">Select a League</h2>
                <div className="mx-auto grid w-full max-w-xl grid-cols-3 gap-3">
                  {visibleSports.map((sport) => (
                    <SportCard
                      key={sport.id}
                      locked={Boolean("locked" in sport && sport.locked)}
                      logo={sport.logo}
                      logoAlt={sport.logoAlt}
                      logoClassName={"logoClassName" in sport ? sport.logoClassName : undefined}
                      hideLogoFallback={"hideLogoFallback" in sport && sport.hideLogoFallback}
                      name={sport.name}
                      route={sport.route}
                      gated={Boolean("gated" in sport && sport.gated)}
                    />
                  ))}
                </div>
                {pickOfTheWeek && pickOfTheWeek.picks.length > 0 && <PickOfTheWeekCard artifact={pickOfTheWeek} variant="compact" />}
                <div className="w-full text-left">
                  <NewsletterSignup source="home" tone="dark" />
                </div>
                <section className="mt-4 w-full rounded-[18px] border border-white/15 bg-white/8 px-4 py-5 backdrop-blur-sm sm:px-5">
                  <h2 className="text-base font-bold text-white sm:text-lg">What You Get at Joe Knows Ball</h2>
                  <div className="mt-4 grid gap-3 text-left md:grid-cols-3">
                    <div className="rounded-[14px] border border-white/12 bg-white/8 p-4">
                      <div aria-hidden="true" className="text-lg">⛳</div>
                      <div className="mt-2 text-sm font-bold text-white">Course-Weighted Golf Models</div>
                      <p className="mt-1 text-sm leading-6 text-white/80">Every PGA tournament gets its own player rankings built from real course stats, strokes gained data, and adjustable weights you control.</p>
                    </div>
                    <div className="rounded-[14px] border border-white/12 bg-white/8 p-4">
                      <div aria-hidden="true" className="text-lg">⚾</div>
                      <div className="mt-2 text-sm font-bold text-white">MLB Matchup Intelligence</div>
                      <p className="mt-1 text-sm leading-6 text-white/80">Pitcher-vs-lineup breakdowns, park factors, team form, and run total context for every game on the slate.</p>
                    </div>
                    <div className="rounded-[14px] border border-white/12 bg-white/8 p-4">
                      <div aria-hidden="true" className="text-lg">📈</div>
                      <div className="mt-2 text-sm font-bold text-white">DFS Value Finder</div>
                      <p className="mt-1 text-sm leading-6 text-white/80">Upload your DraftKings or FanDuel salary sheet and instantly see which players are undervalued or overpriced against our model rankings.</p>
                    </div>
                  </div>
                  <p className="mt-4 text-sm text-white/85">Free. No account required. Built by someone who actually bets.</p>
                </section>
              </div>
            </div>
          </div>
        </section>
        <MaxEveeSection />
      </main>
    </SiteShell>
  );
}
