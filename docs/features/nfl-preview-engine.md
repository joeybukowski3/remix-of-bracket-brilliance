# NFL preview engine — Layer 1 (deterministic preview packets)

Layer 1 of the NFL preview engine handoff (the "JoeKnowsBall NFL Preview Agent Handoff" brief). Each Tuesday it freezes one data
packet per upcoming game and adds the missing preview sections to the existing `/nfl/matchups` pages. Everything is computed
in code from committed JKB artifacts plus the free National Weather Service API. It makes no model calls and no paid API calls,
and it never publishes a pick.

Layer 2 (a separate PR) is a Claude scheduled task that reads these frozen packets, writes the independent handicap in the
AI Picks v2 record format, and opens a weekly PR. Mid-week refreshes and admin controls follow in PR 2.

- Pure builders: `scripts/lib/nfl-full-game-context.ts`, section "NFL preview engine, Layer 1"
  (`closingSpreadFromHistory`, `buildPreviewTeamSplits`, `buildPreviewTeamForm`, `buildPreviewRest`, `buildPreviewLineMovement`)
- Weather: `scripts/lib/nfl-weather-nws.ts` (stadium roof table, NWS fetch with injectable `fetch`, parsers)
- Script: `scripts/build-nfl-preview-packets.ts`
- Shared types and sentence helpers: `src/lib/nfl/previewContext.ts`
- UI: `src/components/nfl/matchups/MatchupPreviewPanels.tsx` and `src/hooks/useNflPreviewContext.ts`, rendered by `src/pages/NFLMatchupDetail.tsx`
- Workflow: `.github/workflows/nfl-preview-packets.yml` (Tuesday 8:00 AM America/New_York; manual dispatch defaults to a dry run)
- Tests: `scripts/lib/nfl-preview-context.test.ts`, `src/components/nfl/matchups/MatchupPreviewPanels.test.tsx`

## Outputs

| Output | Committed | Mutability |
|---|---|---|
| `data/nfl/preview-packets/<season>/week-<NN>/<gameId>.tuesday.json` | yes | write-once; an existing file is never overwritten, and the workflow refuses to commit a modified or deleted packet |
| `public/data/nfl/<season>/preview-context.json` | yes | regenerated; entries are keyed by gameId and merged, so earlier weeks stay available |

A packet holds:
- `independentContext`: the market-blind, JKB-blind packet (`sanitizeGameContextPacketForBlindStageA`)
- `preview`: the Layer 1 sections below
- `market`
- `jkbModels`: flagged `revealOnlyAfterPicksFrozen`
- `footballContextHash` and provenance

The public artifact carries only the preview sections and their sources. It never includes a JKB model value or a pick.

## Independence from AI Picks v2

The preview sections are **not** fields of `NflGameContextPacket`. Adding them therefore leaves `footballContextHash` unchanged,
so the AI Picks v2 planner can never treat a game as "changed" because of Layer 1 and re-run a paid provider call. The game
context artifact under `data/nfl/game-context/` stays throwaway scratch state, as `nfl-ai-handicap-v2.md` describes. The frozen
Tuesday packet lives in its own path.

## Definitions

- **Eligible games:** same-season, regular-season games with a final result whose scheduled kickoff is strictly before the
  previewed game's kickoff.
- **ATS line:** the last observed pre-kickoff spread in `public/data/market/betting-lines-history/nfl/<gameId>.json`. The book is
  the first in `SPORTSBOOK_PRIORITY` that has a capture, otherwise the alphabetically first book. The line is labelled "last
  observed", not a verified closing line. A game with no captured spread counts as `noLine` and is never guessed.
- **ATS result:** team margin plus the team-oriented spread; above 0 is a cover, 0 is a push, below 0 is a loss.
- **Splits:** overall, home, away and neutral site. Neutral-site games are never counted as home or away. Points are per-game
  averages to one decimal, and `null` when there are no games.
- **Last-5 form:** the most recent 5 eligible games, newest first. Each game shows the opponent's straight-up record in its own
  eligible games before the previewed kickoff (point in time). `opponentsWinPct` = (W + 0.5·T) / games across those opponents.
  This is separate from the AI Picks v2 form facts (`RECENT_WINDOW_GAMES = 3`), which are unchanged.
- **Rest:** reuses `buildSchedule` / `buildSituational` (rest days, short week < 6 days, off a bye > 13 days, differential, divisional).
- **Line movement:** from the existing market section (the same book the matchup page uses). The first observation is the
  earliest JKB capture, not a verified opener. Key numbers 3 and 7 are reported when the spread passed strictly through them,
  or sits on one now; a change of favorite is flagged.
- **Weather:** roof type comes from a fixed stadium table, because nflverse's `isDome` flips for retractable roofs:
  - Fixed domes are "indoor", and no request is made.
  - Retractable roofs get the outdoor forecast with a note.
  - Neutral-site and international games are "unavailable".

  The forecast is the NWS hourly period containing kickoff, at the home team's coordinates (`teams.json`), with gusts from the
  gridpoint `windGust` layer. A kickoff beyond the hourly horizon (about 156 hours, which can include Monday night games on a
  Tuesday run) is "unavailable", never extrapolated. The forecast's update time and retrieval time are stored.

## Running it

    npx tsx scripts/build-nfl-preview-packets.ts --dry-run            # current week, builds and validates, writes nothing
    npx tsx scripts/build-nfl-preview-packets.ts --week=15 --dry-run
    npx tsx scripts/build-nfl-preview-packets.ts --game=2026_15_X_Y --no-weather --dry-run

Each game runs through the existing packet validators (`validateGameContextPacket`). A game that fails is held and reported as a
`::warning::`, and the rest of the slate continues. The run fails only when every targeted game is held.

## Known limits

- NWS covers US locations only. International games always show weather as unavailable.
- Travel distance and time zones are not computed yet (the context builder leaves travel null).
- Injuries, market sentiment and the advanced metrics already on the matchup page are unchanged by Layer 1.
