// The chat's "Free Game Preview": one real Max Evee breakdown, so visitors can see what they'd get.
// Loaded only when someone opens it.
//
// To change the game, replace both values below. `text` is the breakdown as saved with the order
// (chat_orders.pick_text), including its #, • and | markup. Check every stat against the site first.

export type SampleBreakdown = { kickoffUtc: string; text: string };

export const SAMPLE_BREAKDOWN: SampleBreakdown = {
  kickoffUtc: "2026-12-27T21:05:00Z",
  text: `# Max Evee's breakdown: Tennessee Titans @ Las Vegas Raiders
**Market:** Spread: Raiders -2.5 (DraftKings)
**Written:** Wed, Dec 23, 7:38 AM ET

## The short version
Lean Titans +2.5. The Titans offense has been rising over the last five games and the Raiders offense has been falling, against two of the worst defenses in the league. The edge is about as thin as it gets: my number only just clears the 49.8% breakeven, and Carnell Tate's ankle could wipe it out.

## Matchup edges
### Edge: Titans (5)
• **TEN offense vs LV defense (last 5):** Over the last 5 games the Titans offense is #9 in EPA (points added per play) at 0.073 and #2 in success rate at 50.6%. The Raiders defense is #29 in EPA allowed (0.125) and #30 in success rate allowed over the same span.
• **TEN pass offense vs LV pass defense:** Over the last 5, the Titans pass offense is #7 in EPA (0.142) and gains 7.68 yards per attempt (#10). The Raiders pass defense is #29 in EPA (0.219) and allows 8.44 yards per attempt (#30).
• **LV offense trend:** The Raiders offense has fallen from #18 in EPA for the season (0.005) to #26 over the last 5 (-0.055). Its last-5 success rate of 36.2% ranks #30, and it scores 20.2 points per game over that span (#24).
• **TEN run game vs LV run defense:** The Titans run game is #6 in success rate for the season (45.7%) and #2 over the last 5 (48.2%). The Raiders are #31 in run stop win rate (26%, how often defenders beat blocks on runs) and #31 in run success rate allowed for the season.
• **LV run game vs TEN run defense:** The Raiders run game is #30 in EPA (-0.132) and averages 3.42 yards per carry (#32) for the season. The Titans are #8 in run stop win rate at 30%.
### Edge: Raiders (2)
• **LV offense vs TEN defense (last 5):** The Titans defense is #31 in EPA allowed both for the season (0.108) and over the last 5 (0.162), and allows 30.6 points per game over the last 5 (#30). Even a fading Raiders offense should move the ball here.
• **LV pass block vs TEN pass rush:** The Raiders are #1 in pass block win rate (64%, through week 14). The Titans pass rush is #31 at 41% and has 1.40 sacks per game over the last 5 (#29), so Fernando Mendoza should have time.
### No clear edge (1)
• **TEN pass block vs LV pass rush:** Both units are #30 in win rate: the Titans block at 41% and the Raiders rush at 42%. Crosby's shoulder decides whether this stays even or tilts toward the Titans.

## Why I'm on this side
The best case for the Raiders: the Titans defense is #31 in EPA, Las Vegas protects the passer better than anyone, and Tate's 141, 187 and 112 yards in Weeks 12 to 14 are part of why Tennessee's last-5 passing numbers look so good. I still lean Titans because the Raiders offense has gone backwards, Tennessee has the run-game edges on both sides, and getting points against a shaky home favorite in a meaningless game is the better side of a near coin flip.

## EV analysis
|  | Titans +2.5 | Raiders -2.5
| Odds | +101 DraftKings | -120 FanDuel
| Breakeven | 49.8% | 54.5%
| Market's fair chance | 47.8% | 52.2%
| Market's fair price | +110 | -109
| My estimate | 50.3% | 49.7%
| EV per $100 bet | +$1.10 | -$8.90

Titans +2.5 has a thin edge at +101. By my estimate it wins 50.3% of the time and needs 49.8% to break even. The edge is gone below -101.

**What my estimate rests on:** I move 2.5 points above the market's 47.8%. The reasons are the opposite trends of the two offenses over the last 5 games and the Titans' run-game edges on both sides. I keep it small because Tate's ankle sprain is already public and partly in the price.

The market's fair chance is the average of 3 sportsbooks with the book's cut taken out. My estimate is a judgment, not a guarantee.

## Injuries
The official Week 16 report starts today (Dec 23), so no game designations exist yet. The open questions are Tate (week-to-week ankle), Franklin-Myers (concussion protocol), Crosby (shoulder, more imaging) and Bech (concussion). Final statuses come Friday. If Tate is ruled out and Crosby is cleared, my lean drops to a pass at +2.5.
• **Carnell Tate, WR (TEN): Low-grade ankle sprain, week-to-week; no Week 16 designation yet.** He is the Titans' top receiver and left the Colts game in the first quarter. If he sits, the likely starters are Elic Ayomanor, Xavier Restrepo and Calvin Ridley, and the Titans passing edge shrinks. Source: Adam Schefter (ESPN) via DK Network (dknetwork.draftkings.com), Dec 22
• **John Franklin-Myers, DE (TEN): In concussion protocol; ruled out of the second half in Week 15; status TBD.** One of the few pass rushers on the #31 pass rush. Without him, Mendoza gets even more time. Source: DK Network injury report (dknetwork.draftkings.com), Dec 22
• **Maxx Crosby, DE (LV): Right shoulder; undergoing more imaging; status TBD.** He is the Raiders' best pass rusher, and Kubiak admitted Crosby should have come out of the Week 15 game. If he is out, the Titans' #30 pass block faces a weaker rush. Source: Klint Kubiak via Ryan McFadden, ESPN (DK Network) (dknetwork.draftkings.com), Dec 22
• **Jack Bech, WR (LV): Concussion/neck; inactive in Week 15; status TBD.** A rotational receiver (44% of offensive snaps this season). The Raiders' Week 15 numbers already reflect his absence. Source: DK Network injury report (dknetwork.draftkings.com), Dec 22
• **Tyjae Spears, RB (TEN): Injured reserve (knee).** Tony Pollard carries the backfield, with Nicholas Singleton behind him. That's a small hit to the run-game depth behind the Titans' rushing edge. Source: DK Network injury report (dknetwork.draftkings.com), Dec 22
• **Wan'Dale Robinson, WR (TEN): Out for the season (ankle), per Robert Saleh.** Thins a receiver room that may also be without Tate. Source: Robert Saleh via DK Network (dknetwork.draftkings.com), Dec 22

Statuses can change until kickoff.

## Weather
Allegiant Stadium has a fixed roof, so the game is indoors. Weather plays no part in this spread.

## The full breakdown
### Two bad defenses, one shootout
Both defenses rank #29 to #31 in EPA allowed, and the total sits around 51.5. In a high-scoring game, 2.5 points is a small cushion, and the side whose offense moves the ball more steadily has the edge. Right now that is Tennessee: #2 in success rate over the last 5, against a Raiders defense that ranks #31 for the season.
### Opposite trend lines
The Titans offense has climbed from #21 in EPA for the season to #9 over the last 5. The Raiders have slid from #18 to #26. Las Vegas has gained a first down on just 24.4% of plays over the last 5 (#30), and its run game ranks #30 in EPA for the season against a Titans run defense that is #8 at beating blocks.
### What the market prices
The line opened at -2.5 and hasn't moved, and bets are split 50/50 with 53% of the money on the Raiders. The market sees two eliminated teams and calls it a near coin flip with home field. That's fair, but it doesn't fully credit how far the Raiders offense has fallen over the last month.
### Tate is the swing factor
Tate's three straight 100-yard games came during the Titans' surge, so the last-5 passing numbers overstate what this offense looks like without him. On the other side, Crosby's shoulder could leave the Raiders pass rush even thinner. Both are unsettled until Friday, which is why confidence stays low.

## Key stats
• Titans: 0.20 turnovers per game over the last 5 (#1)
• Raiders defense: 54.1% third-down conversions allowed over the last 5 (#32)
• Raiders: 5.80 sacks allowed per game over the last 5 (#32), despite the #1 pass block win rate
• Raiders blew a six-point lead with under four minutes left in their 31-30 loss to Denver

## How this loses
• Tate sits and the Titans passing game falls back toward its season level (#23 in EPA).
• Mendoza gets all day against the #31 pass rush and the Raiders win by a field goal or more.
• The Titans' last-5 run of just one turnover is unlikely to hold, and one giveaway decides a game this close.
• A Raiders win by exactly 3 beats +2.5, and a key number like that lands often.

## The lean: Titans +2.5 (+101, DraftKings)
**Best line:** Titans +3 (-115) at BetMGM, from an SI preview seen 2026-12-23, but BetMGM's own page showed +2.5 (-102) the same day, so check before betting. Confirmed: Titans +2.5 (+101) at DraftKings, 2026-12-23 12:36 UTC.
**Confidence:** Low
**Pass if:** Tate is ruled out and Crosby is cleared to play, or if the line falls to Titans +2 or shorter. A +3 at -115 or better is worth taking.

## Terms used
• **EPA (expected points added):** how much a play helps or hurts a team's expected score. Higher is better for an offense, lower for a defense.
• **EV (expected value):** the average profit or loss if you made the same bet many times. Positive means the odds pay more than the risk.
• **Breakeven:** how often a bet must win at its odds just to avoid losing money.
• **Success rate:** how often a play gains enough yards to keep the offense on schedule.
• **Win rate:** how often blockers hold their block, or rushers beat it, within about 2.5 seconds.
• **#1 to #32:** league rank. #1 is always the best, for offenses and defenses.`,
};
