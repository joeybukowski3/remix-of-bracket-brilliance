# NFL JKB game breakdowns

The owner's weekly independent handicapping report, shown at the top of the **JKB Picks** tab on each matchup page
(the tab formerly labelled "AI Picks"; its URL hash is still `#aiPicks` so existing links keep working). The AI
handicappers (Grokowski, Chatty Ice, Claude) follow below it under "AI Handicappers". Decision: KS-018.

The report is the owner's own research. It states `jkb_projections_used: false`: it does not use the JKB model, and the
page says so. Nothing on the page recomputes or edits its values.

## Weekly flow

1. The owner supplies the report JSON (schema_version `"1.0"`; the PDF is its readable version).
2. Validate, then import:

       npx tsx scripts/import-nfl-jkb-breakdowns.ts --file=<report.json> --dry-run
       npx tsx scripts/import-nfl-jkb-breakdowns.ts --file=<report.json>

3. Commit the new files and open a PR.

A refreshed report for the same slate (for example a Friday update) is imported the same way: it replaces the published
artifacts and is archived next to the earlier edition.

## Files

| Path | Committed | Notes |
|---|---|---|
| `data/nfl/jkb-breakdowns/<season>/week-<NN>.<generated_date>.json` | yes | the report as supplied, one per edition |
| `public/data/nfl/<season>/jkb-breakdowns/<gameId>.json` | yes | one artifact per game, `nfl-jkb-breakdown-v1` |

Code: `scripts/lib/nfl-jkb-breakdown-import.ts` (pure validation and mapping), `scripts/import-nfl-jkb-breakdowns.ts`
(CLI), `src/lib/nfl/jkbBreakdown.ts` (contract and formatters), `src/hooks/useNflJkbBreakdown.ts`,
`src/components/nfl/matchups/MatchupJkbBreakdown.tsx`. Tests: `scripts/lib/nfl-jkb-breakdown-import.test.ts`,
`src/components/nfl/matchups/MatchupJkbBreakdown.test.tsx`.

## Import rules

- Each report game must match a scheduled game in `public/data/nfl/<season>/games.json` by season, week, team codes
  (`<season>_<WW>_<AWAY>_<HOME>`) and kickoff time; the report's own `game_id` (e.g. `2026_REG_14_TB_BAL`) is kept but not
  used for routing.
- Picks are checked: the ATS team is one of the two teams, decisions are `bet`, `conditional_bet`, `lean` or `pass`,
  confidence is 0-10, and every source has an https URL. Any problem rejects the whole report; nothing partial is written.
- The report's field names and values are published as supplied. Only the per-team 12-game logs (the page shows the last
  five) and the internal stat-source mapping are dropped. The import writes no wall-clock time, so re-importing an unchanged
  report changes nothing.

## Page

Projection and fair line, the spread and total picks (decision badge, confidence, the price and line condition), the verdict
and line sensitivity, matchup analysis, the case for each side and total, availability/rest/weather, market snapshot,
season efficiency, home/away and recent form, and a collapsed "Sources, limitations & method" section with every source
linked. The research date is always shown with a caveat to verify the current line and final injury report, because the
report is a dated snapshot. Games with no breakdown show the tab as before.
