import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { generateSitemaps } from "./seo-sitemap";
import { matchExcludedRoute, matchUnlistedSection } from "./seo-sitemap-routes";
import { getNflSeasonGuide } from "@/lib/nfl/guideData";
import { resolvePageSeo, withShareImage } from "@/lib/seo/pageSeoHead";
import { nflMatchupPrerenderRoutes, outputFileForRoute, PRERENDER_ROUTES, SPA_FALLBACK_FILE } from "./prerender-routes";
import { loadNflSeasonGames } from "./seo-sitemap-routes";

const sitemapPaths = () =>
  new Set(generateSitemaps().sections.flatMap((section) => section.entries.map((entry) => entry.path)));

type VercelConfig = { rewrites?: Array<{ source: string; destination: string }> };
const vercelConfig = (): VercelConfig => JSON.parse(readFileSync(resolve(__dirname, "..", "..", "vercel.json"), "utf8"));

describe("Phase 5A prerender allow-list", () => {
  it("is exactly the approved proof-of-concept routes", () => {
    expect(PRERENDER_ROUTES.map((route) => route.path)).toEqual([
      "/",
      "/nfl/teams/buffalo-bills",
      "/college-football/team/alabama",
      "/nfl",
      "/nfl/matchups/2026/week-4/la-chargers-at-seattle-seahawks",
    ]);
  });

  it("only prerenders indexable URLs: listed in the sitemap or in an intentionally unlisted section, never excluded", () => {
    const inSitemap = sitemapPaths();
    for (const route of PRERENDER_ROUTES) {
      // The CFB team and past-week matchup fixtures stay prerendered (they cover the
      // content-body and NFL-season-seed paths) although the sitemap no longer lists them.
      const pastWeekMatchup = /^\/nfl\/matchups\/2026\/week-\d+\//.test(route.path);
      expect(inSitemap.has(route.path) || matchUnlistedSection(route.path) !== undefined || pastWeekMatchup, route.path).toBe(true);
      expect(matchExcludedRoute(route.path), route.path).toBeUndefined();
    }
  });

  it("maps routes to directory index files (the homepage to dist/index.html) and rejects unsafe paths", () => {
    expect(outputFileForRoute("/")).toBe("index.html");
    expect(outputFileForRoute("/nfl/teams/buffalo-bills")).toBe("nfl/teams/buffalo-bills/index.html");
    expect(outputFileForRoute("/nfl")).toBe("nfl/index.html");
    for (const unsafe of ["/../etc", "/a//b", "/A", "/a?b", "nfl"]) expect(() => outputFileForRoute(unsafe)).toThrow();
  });

  it("never writes a route over the SPA fallback", () => {
    expect(PRERENDER_ROUTES.map((route) => outputFileForRoute(route.path))).not.toContain(SPA_FALLBACK_FILE);
  });
});

describe("matchup share previews", () => {
  const guide = getNflSeasonGuide(2026)!;
  const routesAt = (iso: string) => nflMatchupPrerenderRoutes(loadNflSeasonGames(), guide, Date.parse(iso));

  it("covers this week and next week, each with its own title and image, and never breaks the build", () => {
    const routes = routesAt("2026-12-22T15:00:00Z");
    const route = routes.find((r) => r.path === "/nfl/matchups/2026/week-16/houston-texans-at-philadelphia-eagles");
    expect(route).toMatchObject({
      optional: true,
      expect: { title: "Houston Texans at Philadelphia Eagles — 2026 Week 16 Matchup | Joe Knows Ball" },
      shareImage: { path: "/og/nfl/matchups/2026/week-16/houston-texans-at-philadelphia-eagles.png" },
    });
    expect(routes.some((r) => r.path.includes("/week-17/"))).toBe(true);
    expect(routes.some((r) => r.path.includes("/week-14/"))).toBe(false);
    expect(new Set(routes.map((r) => r.path)).size).toBe(routes.length);
  });

  it("adds nothing in the offseason and never repeats an allow-listed route", () => {
    expect(routesAt("2027-04-01T15:00:00Z")).toEqual([]);
    const allowListed = PRERENDER_ROUTES.map((r) => r.path);
    expect(routesAt("2026-10-01T15:00:00Z").filter((r) => allowListed.includes(r.path))).toEqual([]);
  });

  it("swaps every social image tag and leaves the rest of the head alone", () => {
    const page = resolvePageSeo({ title: "T", description: "D", path: "/nfl" });
    const swapped = withShareImage(page, "https://x.test/a.png", "Alt");
    const value = (key: string) => swapped.metas.find((m) => m.key === key)?.content;
    expect([value("og:image"), value("og:image:secure_url"), value("twitter:image")]).toEqual(Array(3).fill("https://x.test/a.png"));
    expect([value("og:image:alt"), value("twitter:image:alt")]).toEqual(["Alt", "Alt"]);
    expect(swapped.metas.map((m) => m.key)).toEqual(page.metas.map((m) => m.key));
    expect(value("og:title")).toBe(page.title);
  });
});

describe("vercel.json catch-all rewrite", () => {
  it("serves the preserved SPA shell, not the prerendered homepage", () => {
    expect(vercelConfig().rewrites).toEqual([{ source: "/:path*", destination: `/${SPA_FALLBACK_FILE}` }]);
  });
});
