/**
 * Draws the picture attached to an automatic NFL X post: 1200x675, one finding
 * per card, readable on a phone. Text sizes stay large because X shows the card
 * at about a third of its width there. No team logos: names and colors only.
 *
 * Layouts: "matchup" (rank gaps), "trend" (last 5 games), "money" (betting
 * splits), "pick" (our lean against our fair number).
 */
import { readFileSync } from "node:fs";

const ASSETS = new URL("../assets/nfl-x-card/", import.meta.url);
const ICON = new URL("../../public/images/jkb-icon-trimmed.png", import.meta.url);
const base64 = (url) => readFileSync(url).toString("base64");
const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Dark ink on light team colors (Steelers gold, Saints gold), white on the rest. */
function ink(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#101a2b" : "#fff";
}

const CSS = `
*{box-sizing:border-box;margin:0}
body{width:1200px;height:675px;background:#f6f8fb;color:#101a2b;font-family:"DM Sans",sans-serif;font-weight:500;display:flex;flex-direction:column;font-variant-numeric:tabular-nums}
.teams{position:relative;height:158px;flex:none}
.teams div{position:absolute;inset:0;display:flex;align-items:center;padding:0 48px;font-size:80px;font-weight:900;letter-spacing:-3px}
.teams div:first-child{clip-path:polygon(0 0,calc(50% + 24px) 0,calc(50% - 32px) 100%,0 100%)}
.teams div:last-child{justify-content:flex-end;clip-path:polygon(calc(50% + 32px) 0,100% 0,100% 100%,calc(50% - 24px) 100%)}
.when{display:flex;justify-content:space-between;padding:18px 48px 0;font-size:27px;font-weight:700;color:#4a5a72}
main{flex:1;padding:12px 48px 0;display:flex;flex-direction:column}
h1{font-size:54px;line-height:1.06;font-weight:900;letter-spacing:-1.6px;text-wrap:balance}
footer{display:flex;justify-content:space-between;align-items:center;padding:0 48px 24px;font-size:23px;color:#4a5a72}
footer b{display:flex;align-items:center;gap:12px;font-size:30px;font-weight:900;color:#101a2b;white-space:nowrap}
footer img{height:44px}
.rows{flex:1;display:flex;flex-direction:column;justify-content:space-evenly}
.row{display:grid;grid-template-columns:470px 1fr;align-items:center;gap:34px}
.row p{font-size:31px;line-height:1.2;font-weight:700}
.row p span{display:block;color:#4a5a72;font-weight:500}
.scale{position:relative;height:66px;margin:0 33px}
.scale:before{content:"";position:absolute;left:-33px;right:-33px;top:31px;height:4px;background:#d3dbe6}
.scale u{position:absolute;top:27px;height:12px;background:#9aa8bb}
.row:first-child u{background:#e4593f;top:23px;height:20px}
.dot{position:absolute;top:0;width:66px;height:66px;margin-left:-33px;border-radius:50%;display:grid;place-items:center;font-size:32px;font-weight:900;border:6px solid}
.ends{display:grid;grid-template-columns:470px 1fr;gap:34px;font-size:23px;color:#4a5a72}
.ends div{display:flex;justify-content:space-between}
.split{flex:1;display:grid;grid-template-columns:480px 1fr;gap:44px;align-items:center}
.big{font-size:176px;line-height:.95;font-weight:900;letter-spacing:-8px}
.say{font-size:38px;line-height:1.18;font-weight:700;margin-top:14px}
.bars{display:grid;grid-template-columns:repeat(5,1fr);gap:20px;height:318px}
.bar{position:relative;display:flex;flex-direction:column;justify-content:flex-end;text-align:center;font-size:27px;font-weight:700}
.bar i{display:block;border-radius:4px 4px 0 0}
.bar em{position:absolute;left:-9px;right:-9px;height:8px;background:#e4593f;box-shadow:0 0 0 2px #f6f8fb}
.bar p{height:74px;font-size:34px;font-weight:900;line-height:1.1;padding-top:4px}
.bar small{display:block;font-size:25px;font-weight:500;color:#4a5a72}
.key{font-size:25px;color:#4a5a72;margin-bottom:12px;display:flex;align-items:center;gap:10px}
.key i{width:44px;height:8px;background:#e4593f;margin-left:14px}
.share{margin:20px 0}
.share p{font-size:33px;font-weight:700;margin-bottom:8px;display:flex;justify-content:space-between}
.share div{height:62px;background:#d9e0ea;border-radius:4px}
.share i{display:block;height:62px;border-radius:4px}
.nums{flex:1;display:grid;grid-template-columns:1fr 1fr;align-items:center}
.nums div+div{border-left:4px solid #d3dbe6;padding-left:52px}
.nums span{font-size:32px;font-weight:700;color:#4a5a72}
.nums b{display:block;font-size:136px;line-height:1.05;font-weight:900;letter-spacing:-5px;white-space:nowrap}
`;

const fit = (text, base, max) => (text.length > max ? Math.floor((base * max) / text.length) : base);

function matchupBody(card) {
  const at = (rank) => `${((rank - 1) / 31) * 100}%`;
  const rows = card.rows.map((row) => {
    const [low, high] = [Math.min(row.offRank, row.defRank), Math.max(row.offRank, row.defRank)];
    return `<div class="row"><p>${esc(row.offLabel)}<span>vs. ${esc(row.defLabel)}</span></p><div class="scale">
      <u style="left:${at(low)};width:${((high - low) / 31) * 100}%"></u>
      <div class="dot" style="left:${at(row.offRank)};background:${row.offColor};border-color:${row.offColor};color:${ink(row.offColor)}">${row.offRank}</div>
      <div class="dot" style="left:${at(row.defRank)};background:#f6f8fb;border-color:${row.defColor}">${row.defRank}</div></div></div>`;
  });
  return `<h1 style="font-size:${fit(card.headline, 58, 38)}px">${esc(card.headline)}</h1><div class="rows">${rows.join("")}</div>
    <div class="ends"><span>Solid = offense, ring = defense</span><div><span>1st in NFL</span><span>32nd</span></div></div>`;
}

function trendBody(card) {
  const top = Math.max(...card.games.flatMap((g) => [g.actual, g.usual]));
  const px = (value) => Math.round((value / top) * 236);
  const bars = card.games.map((g) => `<div class="bar"><i style="height:${Math.max(px(g.actual), 3)}px;background:${card.color}"></i><em style="bottom:${74 + px(g.usual) - 4}px"></em><p>${Math.round(g.actual)}<small>${esc(g.opponent.toUpperCase())}</small></p></div>`);
  return `<div class="split"><div><div class="big">${card.pct > 0 ? "+" : "\u2212"}${Math.abs(card.pct)}%</div><p class="say">${esc(card.headline)}</p></div>
    <div><p class="key">${esc(card.unit)} by opponent <i></i> their average</p><div class="bars">${bars.join("")}</div></div></div>`;
}

function moneyBody(card) {
  const share = (label, pct) => `<div class="share"><p><span>${label}</span><span>${pct}%</span></p><div><i style="width:${pct}%;background:${card.color}"></i></div></div>`;
  return `<div class="split"><div><div class="big">${card.handlePct}%</div><p class="say">${esc(card.headline)}</p></div><div>${share("Share of the money", card.handlePct)}${share("Share of the bets", card.betsPct)}</div></div>`;
}

function pickBody(card) {
  const size = fit(card.headline, 80, 26);
  return `<h1 style="font-size:${size}px;margin-top:10px">${esc(card.headline)}</h1><div class="nums">${card.numbers.map((n) => `<div><span>${esc(n.label)}</span><b style="font-size:${fit(n.value, 136, 7)}px">${esc(n.value)}</b></div>`).join("")}</div>`;
}

const BODIES = { matchup: matchupBody, trend: trendBody, money: moneyBody, pick: pickBody };

export function cardHtml(card) {
  const fonts = [500, 700, 900].map((w) => `@font-face{font-family:"DM Sans";font-weight:${w};src:url(data:font/woff2;base64,${base64(new URL(`dm-sans-latin-${w}-normal.woff2`, ASSETS))})}`).join("");
  const team = (t) => `<div style="background:${t.color};color:${ink(t.color)}">${esc(t.name)}</div>`;
  return `<!doctype html><meta charset="utf-8"><style>${fonts}${CSS}</style>
    <div class="teams">${team(card.away)}${team(card.home)}</div>
    <div class="when"><span>${esc(card.label)}</span><span>${esc(card.when)}</span></div>
    <main>${BODIES[card.layout](card)}</main>
    <footer><span>${esc(card.source)}</span><b><img src="data:image/png;base64,${base64(ICON)}">JoeKnowsBall.com</b></footer>`;
}

/** PNG buffer. Uses PLAYWRIGHT_CHROMIUM_PATH, else the Chrome already on GitHub's runners. */
export async function renderCard(card) {
  const { chromium } = await import("@playwright/test");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 675 }, deviceScaleFactor: 2 });
    await page.setContent(cardHtml(card));
    await page.evaluate(() => document.fonts.ready);
    return await page.screenshot({ type: "png" });
  } finally {
    await browser.close();
  }
}
