# NFL preview engine — Layer 1 (deterministic preview packets)

Layer 1 of the NFL preview engine handoff (the "JoeKnowsBall NFL Preview Agent Handoff" brief). Each Tuesday it freezes one data
packet per upcoming game and adds the missing preview sections to the existing `/nfl/matchups` pages. Everything is computed
in code from committed JKB artifacts plus the free National Weather Service API. It makes no model calls and no paid API calls,
and it never publishes a pick.

Layer 2 (below) is a Claude scheduled task that reads these frozen packets, writes the independent handicap in the AI Picks
v2 record format, and opens a weekly PR. Mid-week refreshes and admin controls follow in PR 2.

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

## Layer 2 -- the independent Claude handicap

A weekly Claude scheduled task (Tuesday 1:40 PM America/New_York, after the 8:00 AM packet run) handicaps every game that has
a frozen Tuesday packet. It is free: Claude is the session running the task, and the CLI makes no model call, no paid API call
and no network request. Decision: KS-017.

- Library: `scripts/lib/nfl-claude-handicap.ts`; CLI: `scripts/nfl-claude-handicap.ts`
- Grading: `scripts/grade-nfl-claude-handicaps.ts`, `src/lib/nfl/claudeHandicapResults.ts`,
  workflow `.github/workflows/nfl-claude-handicap-grading.yml`
- UI: the "Claude" tab on AI Picks (`MatchupAiPicksPanel.tsx`), grades via `src/hooks/useClaudeHandicapResults.ts`
- Tests: `scripts/lib/nfl-claude-handicap.test.ts`, `src/lib/nfl/claudeHandicapResults.test.ts`,
  `src/components/nfl/matchups/MatchupAiPicksPanel.claude.test.tsx`

### Flow (one game)

    npx tsx scripts/nfl-claude-handicap.ts list    --week=15
    npx tsx scripts/nfl-claude-handicap.ts stage-a --week=15 --game=<gameId>                  # market-blind prompt
    npx tsx scripts/nfl-claude-handicap.ts lock-a  --week=15 --game=<gameId> --file=a.json    # validate + LOCK, prints Stage B
    npx tsx scripts/nfl-claude-handicap.ts freeze  --week=15 --game=<gameId> --file=b.json    # validate + write once
    npx tsx scripts/nfl-claude-handicap.ts summary --week=15                                  # PR body, JKB reveal last

The prompts, validators and record builder are the AI Picks v2 ones (`nfl-ai-handicap-v2.md`), unchanged, in site-only mode with
an empty evidence set; the record's `provider` is `"claude"` and `researchMode` is `"site-only"`. A rejected Stage A can be
corrected and resubmitted (retries are free); once locked, Stage A cannot change. A rejected Stage B writes nothing.

### Independence

- **Market-blind Stage A.** The shared prompt builder removes `market`, and the prompt passes the existing market-pricing audit.
- **Tuesday market for Stage B.** Stage B sees the market frozen in the packet (`asOf` = `frozenAt`), not a live line, and no
  cross-book range. A packet with no usable spread is skipped.
- **JKB model hidden until frozen.** `parseFrozenPacketForHandicap` drops `jkbModels` straight after parsing, the rehydrated
  packet carries an empty JKB section, and no prompt contains a JKB value (tested). `reveal` and `summary` read the JKB numbers
  only for games whose record is already frozen, and refuse otherwise. The scheduled task is told not to open packet files or JKB
  artifacts directly; this is an instruction to the session, the code paths above are the mechanical guarantee.
- **Rehydration.** The prompt builders take an `NflGameContextPacket`. `rehydrateFrozenPacket` rebuilds one from the frozen
  blind context and market (mapping `*_coach_record` back to `*_coach_context`), and re-sanitizing it reproduces
  `independentContext` exactly (tested).
- Layer 1 preview sections (splits, last 5, rest, line movement, NWS weather) are not added to the prompt: the v2 prompt contract
  is shared with Grok/ChatGPT and stays unchanged.

### Storage and publication

| Output | Committed | Mutability |
|---|---|---|
| `data/nfl/claude-handicaps/<season>/week-<NN>/<gameId>.json` (HandicapV2Record) | yes, via the weekly PR | write-once |
| `public/data/nfl/<season>/ai-handicaps/<gameId>.json` `handicapV2.claude` | yes, via the weekly PR | set by `freeze` |
| `public/data/nfl/<season>/claude-handicap-results.json` | yes, by the grading workflow | regenerated, deterministic |

`freeze` merges only `handicapV2.claude` into the game's existing public artifact and carries everything else over unchanged,
because the task's checkout has none of the uncommitted Grok/ChatGPT analysis data. The full exporter
(`generate-nfl-ai-handicap-presentation.ts`) also reads the committed Claude record, so a Grok/ChatGPT re-export keeps it.
`EvidenceModel` is not widened: the paid v2 slate planner, evidence store and research pipeline never see Claude.

### Grading

Daily 6:40 AM ET in season (after "NFL Schedules and Results"), free. Each record is graded against the spread at the line frozen
in its Tuesday packet (`preferredLine`), not a closing line: margin of the preferred side plus that line, above 0 a win, 0 a push.
BET and LEAN count as plays; PASS picks are graded on the side Claude would take if forced, and reported separately. A game
without a final score stays pending. The artifact carries the results file's `generatedAt`, not a wall-clock time, so a day with
no new finals commits nothing. Manual dispatch defaults to a dry run.
