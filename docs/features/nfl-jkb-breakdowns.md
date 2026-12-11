# NFL JKB game breakdowns

The owner's weekly independent handicapping report, shown at the top of the **JKB Picks** tab on each matchup page
(the tab formerly labelled "AI Picks"; its URL hash is still `#aiPicks` so existing links keep working). The AI
handicappers (Grokowski, Chatty Ice, Claude) follow below it under "AI Handicappers". Decisions: KS-018 (breakdowns), KS-019 (Pick of the Week, newsletter, positioning).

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

## Pick of the Week

Mark one game in the weekly report with `"pick_of_the_week": "ats"` (the spread pick) or `"total"` (`true` means `"ats"`).
The import rejects a report that marks more than one game or uses another value, publishes `pickOfTheWeek` on that game's
breakdown, and rebuilds `public/data/nfl/<season>/jkb-pick-of-the-week.json` (one pick per week, newest first, with the
season record).

- Builder: `src/lib/nfl/jkbPickOfTheWeek.ts` (pure); file IO: `scripts/lib/nfl-jkb-pick-of-the-week-build.ts`;
  CLI: `npx tsx scripts/build-nfl-jkb-pick-of-the-week.ts [--dry-run]`.
- Grading: at the line in the report, not the closing line. Spread: the picked team's margin plus the line above zero wins.
  Total: the final total on the picked side of the line wins. Equal is a push; no final yet is pending. The daily
  `.github/workflows/nfl-claude-handicap-grading.yml` run rebuilds the file and commits it only when it changed.
- Matchup links are built from the site's own team slugs (`buildMatchupSlug`, `nflMatchupPath`), not the report's names.
- Shown on: the homepage hero (compact card, only once a pick exists), `/nfl/pick-of-the-week` (current pick, every pick,
  record, responsible-gambling line), a badge on the picked market in the game's breakdown, and a footer link.

## Newsletter

Signup form `src/components/NewsletterSignup.tsx` on the homepage and the Pick of the Week page, posting to
`/api/newsletter/subscribe`, which will add the reader to the owner's Kit form through Kit's v4 API (create the subscriber,
then add them to the form) with the Kit API key kept on the server. Request parsing and the honeypot live in
`src/lib/newsletter.ts`.

**Status: the endpoint is not deployed yet.** The Vercel Hobby plan allows at most 12 serverless functions per deployment,
every file under `api/` counts (test files included), and the site already has 12. The first attempt (PR #467) was rejected
by Vercel for that reason. The endpoint ships once a slot is freed. Until then the form is hidden
(`VITE_NEWSLETTER_ENABLED` unset).

Setup (owner), once the endpoint ships: create a free Kit account and a form; in Vercel set `KIT_API_KEY` and
`KIT_FORM_ID` (server), then `VITE_NEWSLETTER_ENABLED=true` and redeploy. The weekly email itself is written and sent from
Kit.
