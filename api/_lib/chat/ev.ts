// EV analysis for a breakdown. All the odds math is here; the AI only supplies its estimated chance
// that the first side wins. Pushes are left out everywhere: the stake comes back, so they don't
// change which side has value.

import type { FrozenRequest, MarketPrices, SidePrice } from "./types.js";

/** The AI's part: chance (0 to 1) that side 1 wins, which side it leans to, and why. */
export type EvEstimate = { chance: number; leanSide: 0 | 1; basis: string };

/** What a book usually charges on a spread or total, used only when no live price is available. */
const STANDARD_PRICE = -110;
/** An estimate further than this from the market is a mistake far more often than an edge. */
const MAX_GAP = { game: 0.08, prop: 0.12 };

const BOOK_NAMES: Record<string, string> = {
  draftkings: "DraftKings", fanduel: "FanDuel", betmgm: "BetMGM", williamhill_us: "Caesars", caesars: "Caesars", pinnacle: "Pinnacle", bovada: "Bovada",
};

const isPrice = (n: number) => Number.isFinite(n) && Math.abs(n) >= 100;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const percent = (p: number) => `${(p * 100).toFixed(1)}%`;

/** Chance a bet at this American price must win to break even. */
export function breakeven(price: number): number {
  return price < 0 ? -price / (-price + 100) : 100 / (price + 100);
}

/** Average profit per $100 staked, rounded to what is shown so the words always match the number. */
export function evPer100(chance: number, price: number): number {
  return Math.round((chance / breakeven(price) - 1) * 1000) / 10 || 0;
}

/** The lowest American price that still breaks even at this chance. */
export function minimumPrice(chance: number): number {
  const exact = chance > 0.5 ? (-100 * chance) / (1 - chance) : (100 * (1 - chance)) / chance;
  const price = Math.ceil(exact);
  return price === -100 ? 100 : price;
}

/** The first side's chance with the book's cut removed, from both prices at one book. */
export function fairChance(first: number, second: number): number {
  const a = breakeven(first);
  return a / (a + breakeven(second));
}

/** Prices for one number across books: the best one on each side, and the average fair chance. */
export function combineBooks(quotes: Array<{ book: string; prices: [number, number] }>): MarketPrices | null {
  const valid = quotes.filter((q) => q.prices.every(isPrice));
  if (!valid.length) return null;
  const best = (side: 0 | 1): SidePrice =>
    valid.map((q) => ({ price: q.prices[side], book: q.book })).reduce((a, b) => (breakeven(b.price) < breakeven(a.price) ? b : a));
  const fair = valid.reduce((sum, q) => sum + fairChance(...q.prices), 0) / valid.length;
  return { sides: [best(0), best(1)], fair, books: valid.length };
}

type Sides = MarketPrices & { labels: [string, string]; assumed: boolean };

/** Both sides of the ordered bet with their prices. */
export function betSides(request: FrozenRequest): Sides {
  const { line, market } = request;
  const nickname = (team: string) => team.split(" ").at(-1) ?? team;
  const away = nickname(request.awayTeam);
  const home = nickname(request.homeTeam);
  const isTd = request.player?.stat === "anytimeTd";
  const spread = (v: unknown) => (Number(v) === 0 ? "pick'em" : signed(Number(v)));
  const labels: [string, string] =
    market === "spread" ? [`${away} ${spread(line.awaySpread)}`, `${home} ${spread(line.homeSpread)}`]
    : market === "moneyline" ? [away, home]
    : market === "total" ? [`Over ${line.total}`, `Under ${line.total}`]
    : isTd ? ["Yes", "No"]
    : [`Over ${line.point}`, `Under ${line.point}`];
  if (request.prices) return { ...request.prices, labels, assumed: false };
  if (market === "spread" || market === "total") {
    const side = { price: STANDARD_PRICE, book: null };
    return { sides: [side, side], fair: null, books: 0, labels, assumed: true };
  }
  const raw = market === "moneyline" ? [line.awayMoneyline, line.homeMoneyline] : isTd ? [line.odds, null] : [line.over, line.under];
  const book = typeof line.book === "string" ? line.book : null;
  const sides = raw.map((v) => (v !== null && isPrice(Number(v)) ? { price: Number(v), book } : null)) as MarketPrices["sides"];
  const fair = sides[0] && sides[1] ? fairChance(sides[0].price, sides[1].price) : null;
  return { sides, fair, books: fair === null ? 0 : 1, labels, assumed: false };
}

const priceText = (side: SidePrice | null) =>
  side ? `${signed(side.price)}${side.book ? ` ${BOOK_NAMES[side.book] ?? side.book}` : ""}` : "not posted";

/** The PRICES section of the prompt. */
export function pricesForPrompt(request: FrozenRequest): string[] {
  const { sides, fair, labels, assumed } = betSides(request);
  const lines = labels.map((label, i) => {
    const side = sides[i];
    const fairText = fair === null ? "" : `, market's fair chance ${percent(i ? 1 - fair : fair)}`;
    return `Side ${i + 1}: ${label} at ${priceText(side)}${side ? `, breakeven ${percent(breakeven(side.price))}` : ""}${fairText}`;
  });
  return assumed ? [...lines, `No live price was available, so both sides assume ${STANDARD_PRICE}.`] : lines;
}

/** EV per $100 on each side at its price, or null where no price is posted. */
export function evBySide(request: FrozenRequest, ev: EvEstimate): [number | null, number | null] {
  const { sides } = betSides(request);
  const at = (i: 0 | 1) => (sides[i] ? evPer100(i ? 1 - ev.chance : ev.chance, sides[i].price) : null);
  return [at(0), at(1)];
}

/** Why the AI's estimate can't be delivered, in the words of the incomplete-breakdown message; null when it's fine. */
export function evProblem(request: FrozenRequest, ev: EvEstimate | undefined, bet: string): string | null {
  if (!ev) return "the EV analysis";
  const { fair, sides, labels } = betSides(request);
  // The written bet must not name the other side ("Bears -3.5" with the EV lean on the Packers).
  const names = (i: number) => new RegExp(`\\b${labels[i].split(" ")[0]}\\b`, "i").test(bet);
  if (names(1 - ev.leanSide) && !names(ev.leanSide)) return "a lean that matches its EV";
  // With only one side posted, that side's breakeven includes the book's cut, so it is a looser guide.
  const anchor = fair ?? (sides[0] ? breakeven(sides[0].price) : null);
  const limit = request.market === "prop" ? MAX_GAP.prop : MAX_GAP.game;
  if (anchor !== null && Math.abs(ev.chance - anchor) > limit) return "a realistic win estimate";
  const values = evBySide(request, ev);
  const mine = values[ev.leanSide];
  const other = values[1 - ev.leanSide];
  if (mine !== null && other !== null ? other > mine : mine === null && other !== null && other > 0) return "a lean that matches its EV";
  return null;
}

export function hasValue(request: FrozenRequest, ev: EvEstimate): boolean {
  return (evBySide(request, ev)[ev.leanSide] ?? 0) > 0;
}

const money = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;

/** The body of the "EV analysis" section, in the breakdown's light markup. */
export function evSection(request: FrozenRequest, ev: EvEstimate): string[] {
  const { sides, fair, books, labels, assumed } = betSides(request);
  const values = evBySide(request, ev);
  const chances = [ev.chance, 1 - ev.chance];
  const row = (name: string, cell: (i: 0 | 1) => string) => `| ${name} | ${cell(0)} | ${cell(1)}`;
  const posted = (i: 0 | 1, text: (side: SidePrice) => string) => (sides[i] ? text(sides[i]) : "n/a");
  const rows = [
    row("", (i) => labels[i]),
    row("Odds", (i) => (assumed ? `${STANDARD_PRICE} (assumed)` : priceText(sides[i]))),
    row("Breakeven", (i) => posted(i, (s) => percent(breakeven(s.price)))),
    ...(fair === null
      ? []
      : [
          row("Market's fair chance", (i) => percent(i ? 1 - fair : fair)),
          row("Market's fair price", (i) => signed(minimumPrice(i ? 1 - fair : fair))),
        ]),
    row("My estimate", (i) => percent(chances[i])),
    row("EV per $100 bet", (i) => { const value = values[i]; return value === null ? "n/a" : `**${money(value)}**`; }),
  ];
  const label = labels[ev.leanSide];
  const side = sides[ev.leanSide];
  const value = values[ev.leanSide];
  const floor = signed(minimumPrice(chances[ev.leanSide]));
  let verdict: string;
  if (!side || value === null) {
    verdict = `**No price to judge.** I lean ${label}, but no price is posted for it here. By my estimate it needs ${floor} or better.`;
  } else if (value > 0) {
    verdict = `**${label} has ${value < 2 ? "a thin edge" : "positive EV"} at ${signed(side.price)}.** By my estimate it wins ${percent(chances[ev.leanSide])} of the time and needs ${percent(breakeven(side.price))} to break even. The edge is gone below ${floor}.`;
  } else {
    verdict = `**No bet at these odds.** Neither side clears its breakeven by my estimate. I lean ${label}, but it needs ${floor} or better to be worth betting.`;
  }
  const source =
    assumed ? `I couldn't get a live price, so this assumes ${STANDARD_PRICE} on both sides. Check it against your book's real odds.`
    : fair === null ? "Only one side has a posted price, so the book's cut can't be removed and there is no fair market price to compare."
    : `The market's fair chance is ${books > 1 ? `the average of ${books} sportsbooks` : "one sportsbook's odds"} with the book's cut taken out.`;
  return [...rows, "", verdict, "", ...(ev.basis ? [`**What my estimate rests on:** ${ev.basis}`, ""] : []), `${source} My estimate is a judgment, not a guarantee.`];
}
