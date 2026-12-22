# In-season Rest-of-Season rankings

CURRENT methodology authority for the default board at `/fantasy-football?view=ros`
(`fantasy-ros-in-season-v1`). It replaced the August PAR board as the default
because that board contains no 2026 games. The August board is unchanged and
stays at `/fantasy-football?view=ros&board=preseason`; see [fantasy-par.md](fantasy-par.md).

## Method

1. **Projected PPG** = `(season PPG × games + August PPG × 4) / (games + 4)`, full
   PPR (`jkb-full-ppr-v1.0.0`). August PPG is `rosProjectedPpg` from the published
   weekly projection rows. A player with none uses the frozen model's
   `positionMeanPpgFromTraining`. A player with no 2026 games is not listed.
2. **Weekly points** = projected PPG + the existing capped opponent
   points-allowed adjustment (`computeOpponentFpaContext`,
   `weekly-fantasy-production-context-v1`). A bye is zero.
3. **Weeks counted**: every week with a game still to kick off, through Week 17
   (fantasy finals). Week 18 is projected only once Week 17 is over.
4. **Position rank** orders total projected points. **Overall rank** orders
   points above the replacement player (QB13 / RB25 / WR37 / TE13).
5. **Availability** is applied in the browser before ranking. Reserve, off-roster
   and backup-QB players are hidden, as is anyone ruled out who last played three
   or more weeks ago. Other "out" players are tagged; their points are not reduced.

No betting-market input is used.

## Why four games

Predicting average points in later weeks (mean absolute error, lower is better;
top 32 QB / 60 RB / 80 WR / 30 TE; players who played again):

| Method | 2026, from weeks 8, 10 and 12 | 2023–25, from weeks 13–15 * |
| --- | --- | --- |
| August / prior-season number only | 3.93 | 5.08 |
| Season average only | 3.85 | 4.33 |
| Last five games only | 4.08 | 4.59 |
| **Blend, prior counts as 4 games** | **3.65** | **4.33** |

\* August projections exist only for 2026, so earlier seasons use the prior
season's average as the stand-in. Nearby weights (2 to 6 games) and
recency-weighted versions scored within about 0.07 of this one, so the simplest was kept.
The weight was chosen on these same samples; this is not an independent holdout.

## Data and refresh

`scripts/generate-fantasy-ros-current.ts` (`npm run fantasy:ros:current`) reads
committed files only and writes `public/data/fantasy/rest-of-season.json`.
`postbuild` runs it again into `dist/`, so each deploy uses the latest committed
player stats, schedule and projections. If that step fails, the build continues
with the committed file. The page shows the last week included.

## Known limits

- The season average treats every game alike: a recent role change shows in the
  Last 5 column but not in the projection.
- Weekly projections use the same blend from inference policy v2 on, plus usage and
  betting-market adjustments this board leaves out, so small differences are expected.
