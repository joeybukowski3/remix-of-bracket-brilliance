/**
 * Writes the 1200x630 link-preview image for each remaining regular-season
 * matchup to public/og<matchup path>.png. scripts/prerender.ts points a matchup
 * page's social tags at its file when one exists. Existing files are kept.
 *
 *   npm run nfl:matchup-share-images            missing images only
 *   npm run nfl:matchup-share-images -- --force redraw all remaining games
 *
 * No logos, odds or picks: the image is cached by X, so it holds only facts
 * that do not change (teams and week).
 */
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { getNflSeasonGuide } from "../src/lib/nfl/guideData";
import { nflMatchupPath } from "../src/lib/nfl/matchupRoutes";
import { buildMatchupFromGame, type NflMatchup } from "../src/lib/nfl/matchups";
import teamsJson from "../public/data/nfl/teams.json";
import { NFL_SITEMAP_SEASON, loadNflSeasonGames } from "./lib/seo-sitemap-routes";

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), "../public");
const teams = new Map(teamsJson.teams.map((team) => [team.abbr, team]));

function side(abbr: string): string {
  const team = teams.get(abbr);
  if (!team) throw new Error(`Unknown NFL team: ${abbr}`);
  const city = team.name.slice(0, team.name.length - team.shortName.length).trim();
  return `<div class="side"><i style="background:${team.primaryColor}"></i><small>${city}</small><b>${team.shortName}</b></div>`;
}

function html(matchup: NflMatchup, awayAbbr: string, homeAbbr: string): string {
  return `<!doctype html><style>
    *{box-sizing:border-box;margin:0}
    body{width:1200px;height:630px;background:#071326;color:#fff;font-family:Inter,sans-serif;padding:56px 64px;display:flex;flex-direction:column;justify-content:space-between}
    header,footer{display:flex;justify-content:space-between;font-size:30px;font-weight:700}
    header span:last-child,footer span:last-child{color:#ff8a2a}
    main{display:grid;grid-template-columns:1fr 90px 1fr;align-items:end}
    .side i{display:block;height:20px;border-radius:4px;margin-bottom:32px;border:2px solid #ffffff55}
    small{display:block;font-size:34px;color:#b9c6d8;font-weight:600}
    b{display:block;font-size:84px;line-height:1.1;font-weight:800;letter-spacing:-2px}
    em{font-style:normal;text-align:center;font-size:36px;color:#b9c6d8;padding-bottom:22px}
  </style><header><span>NFL Week ${matchup.week}</span><span>Matchup breakdown</span></header>
  <main>${side(awayAbbr)}<em>${matchup.neutralSite ? "vs" : "at"}</em>${side(homeAbbr)}</main>
  <footer><span>Power ratings, matchup stats, betting lines</span><span>JoeKnowsBall.com</span></footer>`;
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const guide = getNflSeasonGuide(NFL_SITEMAP_SEASON);
  if (!guide) throw new Error(`No NFL season guide for ${NFL_SITEMAP_SEASON}`);
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  let written = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    for (const game of loadNflSeasonGames()) {
      if (game.seasonType !== "REG" || game.status === "final") continue;
      const matchup = buildMatchupFromGame(game, guide);
      if (!matchup) continue;
      const file = resolve(PUBLIC, `.${`/og${nflMatchupPath(matchup)}.png`}`);
      if (existsSync(file) && !force) continue;
      mkdirSync(dirname(file), { recursive: true });
      await page.setContent(html(matchup, game.awayAbbr, game.homeAbbr));
      await page.screenshot({ path: file });
      written += 1;
    }
  } finally {
    await browser.close();
  }
  console.log(`Wrote ${written} matchup share image(s).`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
