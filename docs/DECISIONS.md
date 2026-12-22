# Decision registry

This file records accepted, durable repository-level decisions. It is not a sports-model methodology reference, implementation diary, audit log, or substitute for feature documentation.

## Status definitions

- **Accepted:** current repository direction until superseded by a higher-authority instruction or a later recorded decision
- **Superseded:** retained for provenance but no longer current
- **Open:** unresolved question; not authority for choosing an outcome

## Registry

| ID | Date | Status | Decision |
| --- | --- | --- | --- |
| KS-001 | 2026-08-21 | Accepted | Repository context follows the authority hierarchy recorded below. |
| KS-002 | 2026-08-21 | Accepted | Routine startup uses `AGENTS.md` and task-routed durable documentation; `SOUL.md`, `USER.md`, and daily `memory/` files are not mandatory startup context. |
| KS-003 | 2026-08-21 | Accepted | Documentation/implementation conflicts must be investigated and reported, never silently resolved. |
| KS-004 | 2026-08-21 | Accepted | Historical plans, audits, migrations, memory, and PR history remain provenance but do not automatically describe current authority. |
| KS-005 | 2026-08-21 | Accepted | Generated artifacts are changed through their producers unless artifact-level editing is explicitly authorized; unclear ownership must be investigated. |
| KS-006 | 2026-08-21 | Accepted | Automated browser work must use the repository analytics-blocking setup and must not send Google Analytics or Google Tag Manager traffic. |
| KS-007 | 2026-08-29 | Accepted | Model methodology and presentation/comparison layers are distinct; presentation helpers must not silently recompute or redefine model outputs. |
| KS-008 | 2026-08-29 | Accepted | A model output, or a model-versus-market comparison, is not by itself an edge, +EV claim, best bet, recommendation, or calibrated win probability; those claims require an explicitly documented calibration or validation gate. |
| KS-009 | 2026-08-29 | Accepted | Independent predictive ratings/models and market-informed composites must stay explicitly distinguishable; market information is never silently fed into an independent model, and a market-informed composite is never relabelled as independent. |
| KS-010 | 2026-08-31 | Accepted | Analytical heat color encodes goodness percentile: gold/green is favorable, red is unfavorable. Any alternate semantic palette must be explicitly documented as an exception. |
| KS-011 | 2026-08-31 | Accepted | Percentile computations may use different denominator conventions for large populations versus fixed small pools, but the choice follows the documented `docs/TABLE_CONVENTIONS.md` rule and direction is always explicit at the call site. |
| KS-012 | 2026-08-31 | Accepted | UI is light-first; new pages and components are not required to implement dark mode until dark mode is explicitly reopened as a dedicated project. |
| KS-013 | 2026-09-02 | Accepted | K Projection V2.2 (`projectStrikeoutsV2`, artifact/field model version `mlb-k-projection-v2-production`) is the production Projected K, resolved into `hr-props-raw.json` `pitchers[].projectedKs` by `mlb-k-production-projection-v1`; the legacy `IP × K9 / 9` projection is a per-row fail-safe fallback only. Calibration: pitcher-skill shrinkage α = 0.55, opponent matchup multiplier = 0.75, matchup clamp = ±0.035. |
| KS-014 | 2026-12-09 | Accepted | NFL matchup injuries (`scripts/generate-nfl-matchup-injuries.mjs`): an offense/defense team-game snap denominator that does not resolve uniquely is never estimated; that unit is excluded from both numerator and denominator of season snap shares and listed in `provenance.denominators.failures`. Publishing still fails closed when more than 1% of units are unresolved. A week with no reportable designations yet keeps the existing artifact. Approved by the owner after `2026_08_BAL_BUF` BAL offense blocked the 2026 season. |
| KS-015 | 2026-12-09 | Accepted | Daily NBA odds capture under a standing owner approval through 2027-06-30 (`.github/workflows/nba-daily-props.yml`, `src/lib/nba/props/pipeline/dailyCapture.ts`). The Odds API `player_points`, `us` region, 1 credit per game, at most 6 games a day (earliest tipoffs that a scheduled run can reach), each 47-240 minutes before tipoff, one free `/events` discovery per run first; about 180 credits a month. It replaces the per-request approval files; every quota check stays. Details below. |
| KS-016 | 2026-12-10 | Accepted | NFL preview engine Layer 1 (`scripts/build-nfl-preview-packets.ts`, `docs/features/nfl-preview-engine.md`): weekly preview packets are committed write-once under `data/nfl/preview-packets/`, separate from the throwaway `data/nfl/game-context/` artifact, and the preview sections stay outside `NflGameContextPacket` so `footballContextHash` and the AI Picks v2 planner are unaffected. ATS is graded against the last observed pre-kickoff spread from the JKB line history, labelled as such. Weather comes from the free NWS API only. Approved by the owner on 2026-12-10, including the new `.github/workflows/nfl-preview-packets.yml`. |
| KS-017 | 2026-12-10 | Accepted | NFL preview engine Layer 2 (`scripts/nfl-claude-handicap.ts`, `docs/features/nfl-preview-engine.md`): a weekly Claude scheduled task (Tuesday 1:40 PM ET) handicaps each game from its frozen Tuesday packet through the unchanged AI Picks v2 prompts and validators, with the JKB model withheld until the pick is frozen, and opens a weekly PR. Records are committed write-once under `data/nfl/claude-handicaps/` and published as `handicapV2.claude` with a "Claude" AI Picks tab. Grading is ATS at the frozen Tuesday line, BET + LEAN as plays, run free by the new `.github/workflows/nfl-claude-handicap-grading.yml`. No paid API calls. Storage, publication, grading output and schedule approved by the owner on 2026-12-10. |
| KS-018 | 2026-12-11 | Accepted | JKB game breakdowns (`scripts/import-nfl-jkb-breakdowns.ts`, `docs/features/nfl-jkb-breakdowns.md`): the owner's weekly independent handicapping report is imported from its JSON, validated against the site schedule, archived under `data/nfl/jkb-breakdowns/` and published per game under `public/data/nfl/<season>/jkb-breakdowns/`. It is shown first on the matchup "AI Picks" tab, renamed "JKB Picks" (hash `#aiPicks` unchanged), above the AI handicappers. Reports are published as supplied with their research date and a verify-line-and-injuries caveat; a refreshed edition replaces the published artifacts. Placement, labelling and weekly cadence approved by the owner on 2026-12-11. |
| KS-019 | 2026-12-11 | Accepted | Positioning and Pick of the Week (`docs/features/nfl-jkb-breakdowns.md`, `PRODUCT.md`): tagline "Advanced analytics so the average Joe knows ball." (`src/lib/brand.ts`) on the homepage hero (now the page `h1`; "Select a League" becomes `h2`), homepage title and description, social tags, Support and footer copy; logo and colors unchanged. The owner marks one game per weekly report as the JKB Pick of the Week; it is published to `public/data/nfl/<season>/jkb-pick-of-the-week.json`, shown on the homepage, `/nfl/pick-of-the-week` and the game's breakdown, and graded daily at the report's line. Newsletter signups will go to the owner's free Kit account through a server endpoint (Kit key kept server-side); the form is hidden until configured, and the endpoint waits for a free Vercel function slot (the Hobby plan allows 12 per deployment and the site already has 12). Approved by the owner on 2026-12-11. |
| KS-020 | 2026-12-22 | Accepted on merge | The default Rest-of-Season board uses in-season projections (`fantasy-ros-in-season-v1`, `docs/models/fantasy-ros-in-season.md`): season PPG blended with the August projection counted as 4 games, plus the existing opponent adjustment, over the weeks left through Week 17. The August PAR board is unchanged and moves to `?view=ros&board=preseason`. The owner asked for current rest-of-season rankings on 2026-12-22. |

## KS-001: authority hierarchy

Use this order when sources conflict:

1. Current explicit user instruction
2. Approved active plan
3. `docs/DECISIONS.md`
4. Relevant current model documentation
5. Relevant current feature documentation
6. Project, architecture, data, and brand documentation
7. Current implementation and tests
8. Completed plans, audits, migrations, memory, and PR history
9. Chat history

Higher authority does not make contradictory evidence disappear. Apply KS-003 whenever documentation and implementation disagree.

## KS-005: generated-artifact ownership

Retained as recorded. Generated artifacts are changed through their producers unless artifact-level editing is explicitly authorized, and unclear ownership must be investigated. `docs/ARCHITECTURE.md` describes the current source, cache, generated-artifact, and consumer layers; `docs/DATA_SOURCES.md` records the external providers each producer uses. This section adds no new rule.

## KS-007: methodology and presentation are distinct layers

A model's methodology (inputs, formula, weights, thresholds, fallback, calibration) and the presentation or comparison layer that renders it are separate concerns.

- Presentation, formatting, ranking-for-display, tiering, and market-comparison helpers must not silently recompute, re-derive, or redefine a model output. They consume the model's published values.
- When a comparison is shown (for example a projection beside a market line), the comparison is derived in the consumer layer after the model output already exists, and the model must not read the comparison input.
- A future `docs/models/` file owns the approved methodology contract for its model. Historical research, audits, migrations, code READMEs, and implementation code remain evidence and provenance, but once a current model document exists it is the authority for that model's formula, weights, fallback, and calibration.

## KS-008: predictive-output framing

The application may present forward-looking model outputs and model-versus-market comparisons. That alone does not license a stronger claim.

- A model output or a model-versus-market difference is not, by itself, an edge, a +EV or value claim, a best bet, a pick, a recommendation, or a calibrated win probability.
- Those claims require an explicitly documented calibration or validation gate for the specific model version, score version, and settled-history basis they rest on.
- Until such a gate is documented and satisfied, surfaces use descriptive language only (for example "projection", "model vs. market", "independent rating") and must not imply profitability or correctness.

## KS-009: independent versus market-informed ratings

Independent predictive ratings/models and market-informed composites must remain explicitly distinguishable in code, artifacts, and copy.

- Market information (odds, spreads, totals, moneylines, market-derived baselines) is never fed into a rating or model that is presented as independent of the market.
- A composite that blends market information is never relabelled or renamed as an independent model.
- Field and artifact names should make provenance unambiguous rather than reusing one bare name for both.

## KS-010: analytical heat direction

Analytical table heat represents *how favorable a value is relative to its
comparison population*, not the raw numeric direction of the metric.

- Gold and green mean favorable; red means unfavorable; neutral slate means
  genuinely mid-pack.
- `higherBetter` metrics use the favorable percentile directly; `lowerBetter`
  metrics invert through the shared direction helper. An inverse palette is
  never hand-rolled.
- Identity and context-only metrics receive no heat.
- Alternate semantic palettes (for example an MLB "hot / cold" red/blue view)
  are permitted only when explicitly labelled as that semantic and documented as
  an exception in `docs/TABLE_CONVENTIONS.md`.

`docs/TABLE_CONVENTIONS.md` owns the band thresholds and the source-of-truth
implementations (`src/lib/mlb/percentileColorScale.ts` and `WeeklyHeatTone`).

## KS-011: percentile computation conventions

Large comparison populations and fixed small pools may use different existing
percentile denominator conventions (divide-by-`n` for large populations;
`n − 1` endpoint behaviour for fixed small pools such as 32-team leagues or
roughly 30–60-row position boards). The selection is not per-caller taste — it
follows the rule in `docs/TABLE_CONVENTIONS.md`, and the direction argument is
always explicit at the call site.

## KS-012: light-first UI

The UI framework default is light-first. Dark mode is currently
incomplete/vestigial (no `:root`-level dark token block; only a PGA-scoped
override). New pages and components are designed for the light palette and are
not required to implement dark mode. Dark mode is reopened only as a dedicated,
explicitly approved project. The existing PGA-scoped dark treatment may remain.

## KS-013: K Projection V2.2 is the production Projected K

The displayed `Proj K` on `/mlb/strikeout-props` — and every value derived from
it (projection-vs-line edge, OVER/UNDER lean, board sorting, Best Value / Best
Bets cards and their reason text, `kAdjustment`, the canonical X K-candidate
pool, and the top-K pregame snapshot) — is the resolved output of
`projectStrikeoutsV2` (`src/lib/mlb/kProjectionV2.ts`), model version
`mlb-k-projection-v2-production`.

- `scripts/resolve-mlb-k-production-projection.mjs` →
  `scripts/lib/mlb-k-production-projection.mjs` (`mlb-k-production-projection-v1`)
  is the one place the production projection is chosen. It writes V2 into
  `pitchers[].projectedKs` whenever a V2 row matches through stable identity
  with `confidence ∈ {high, medium}` and `projectedStrikeouts > 0`; otherwise
  the stored legacy `IP × K9 / 9` projection is the deterministic per-row
  fallback, and when that is also unusable the row is `unavailable` (never `0`).
  The two are never blended.
- **Calibration gate (KS-008):** the 2023-2024 development / 2025 holdout
  historical backtest calibration study — pitcher-skill shrinkage α = **0.55**
  ([mlb-k-calibration-experiment-1.md](mlb-k-calibration-experiment-1.md)),
  opponent matchup multiplier = **0.75**
  ([mlb-k-calibration-experiment-2.md](mlb-k-calibration-experiment-2.md)),
  matchup clamp = **±0.035** (unchanged). Experiments 3 and 4
  ([mlb-k-calibration-experiment-3.md](mlb-k-calibration-experiment-3.md),
  [mlb-k-calibration-experiment-4.md](mlb-k-calibration-experiment-4.md)) tested
  contextual / pitcher-baseline workload alternatives and were rejected as
  negative results; the V2.2 workload logic is unchanged.
- This still does not license an edge, +EV, best-bet, or calibrated-probability
  claim (KS-008); the projection and any projection-vs-line gap remain
  descriptive.
- The older `workload-team-k-v3` workload/team-rate projection is a separate
  model and remains a shadow comparison feed only
  (`kWorkloadProjectionMode: "shadow"`); it is not promoted, and further broad
  workload calibration is not being pursued.
- Confidence eligibility for Best Value / Best Bets still keys on the
  `workload-team-k-v3` workload confidence grade, not `v2Confidence`. Aligning
  that gate is separate future methodology work (BL-MLB-002) and is not part of
  this decision.
- Full methodology contract: [models/mlb-k-score.md](models/mlb-k-score.md).

## Open questions

| ID | Date | Status | Question |
| --- | --- | --- | --- |
| OPEN-001 | 2026-08-21 | Open | Which configured deployment mechanism is authoritative for production? |

See `docs/ARCHITECTURE.md` for the observed evidence. Obtain current evidence or explicit direction before resolving the question.

## Adding decisions

Add an entry only when a repository-level choice has been explicitly approved or is already established by authoritative evidence. Keep entries concise, link detailed feature or model documentation instead of copying it, and mark replaced entries **Superseded** rather than deleting them.

## 2026-09-08 -- MLB K Projection V4 promoted to production authority

**Decision.** `hr-props-raw.json pitchers[].projectedKs` now resolves from K
Projection V4 (`mlb-k-projection-v4`). Fallback order is **V4 -> V2 -> legacy**.
V3 remains computed and published in `k-props-v2-shadow.json` for comparison and
rollback but is NO LONGER in the authority chain.

**Why V4.** V4 projects innings and strikeouts-per-inning separately and
multiplies them, and adjusts each by how an offence has treated opposing
STARTERS *relative to what those pitchers normally do*, rather than by raw
averages. Season is the anchor again (0.55/0.30/0.15 season/L10/L5) instead of
V3's 0.70 recent weighting.

**Why V2, not V3, is the fallback.** On the 933-start graded archive V3 carries a
+0.179 signed strikeout error and sits above the market line 64.4% of the time,
against V2's +0.041 and 55.3%. Falling back to the more biased of the two would
defeat the purpose of the change.

**Measured (n=933 graded starts; validation window 2026-08-18..2026-09-05, n=331).**

| model | K MAE | signed K | IP signed | % above line | directional |
|---|---|---|---|---|---|
| V2 | 1.783 | +0.041 | -0.096 | 55.3% | 51.86% |
| V3 | 1.767 | +0.179 | +0.025 | 64.4% | 52.04% |
| V4 | 1.779 | **-0.004** | **+0.004** | **50.2%** | 51.50% |

Validation window only: V4 signed K **-0.011**, % above line **48.9%**,
directional **51.96%** (best of the three out of sample).

**Known, deliberate trade-off.** V4's K/IP carries a single league calibration
constant (`kPerIpCalibration = 0.9727`) fit on the development window only
(2026-07-23..2026-08-17) and validated out of sample. Every pregame strikeout-rate
input in this repo sits about +0.022 K/IP above what starters actually realize --
including V2's own implied K/IP -- so V2's healthy-looking signed error was two
offsetting biases (rate too high, workload too low). V3 fixed the workload and
exposed the rate bias. V4 corrects it explicitly rather than by cancellation.
Re-derive with `node scripts/research/mlb-k-v4-backtest.mjs --calibrate`.

**Also landed.** `public/data/mlb/k-start-log.json`, a rolling league-wide
completed-start log appended daily from the details artifact (no API call, no git
history scan). V4 needs it for opposing-starter baselines; without it V4's
opponent factors degrade to neutral rather than failing.

## KS-015: daily NBA odds capture (standing approval)

Approved by the owner on 2026-12-09, valid until 2027-06-30 (`KS015` in `src/lib/nba/props/pipeline/dailyCapture.ts`). A new season, or any change to the figures below, needs a new decision.

- **What may be bought.** The Odds API event odds, `markets=player_points`, `regions=us`: 1 credit per game (the API bills per game and market, not per player). At most 6 games per Eastern game date, the earliest tipoffs that a scheduled run can reach; a game no run can reach (a matinee) or whose window closed gives its slot to the next game. Each game is captured once, 47 to 240 minutes before tipoff, by one of two afternoon runs (20:10 and 22:50 UTC). Each run makes one `/events` discovery first, which the provider documents as free.
- **Approvals.** The standing approval replaces `one-credit-approval.json` and `events-discovery-approval.json` for this job (those files still govern the manual scripts). Each request gets its own single-use approval derived from it: `nba-odds-ks015-c-<date>-<event>` (1 unit) for a game, `nba-odds-ks015-d-<timestamp>` (0 units) for a discovery, with the one-attempt claim as before.
- **Checks kept.** NBA 15/day and 206/month caps; the dynamic peer reserve; the account ceiling (limit minus the 50-credit safety reserve; like the probe, the KS-015 scopes may use it instead of the ordinary 50% nonessential cap); provider evidence under 24 hours old for every paid request; `x-requests-last` checked against the reservation; the breach lock. Usage evidence comes from the provider's `x-requests-*` headers. The free discovery is a usage check: it may run without fresh evidence (the account allows two such checks a month before any reading exists), and a charge above zero is settled as a breach that blocks later NBA requests.
- **State.** The quota ledger, claims, odds captures and Wikidata snapshot are kept between runs in the project's private Vercel Blob store under `nba/private/state/` (`scripts/lib/nba-blob-state.ts`). A run stops before any provider call if the state cannot be restored, and makes no further request if it cannot be saved. Nothing is committed to Git.
- **Publishing.** Each live run publishes the board with `scripts/nba-snapshot-publish.ts --write` (`JKB_NBA_HOSTED_PUBLISH_APPROVED=1` in the workflow). The public-display basis is unchanged (`docs/nba-hosted-props.md`); written ESPN permission is needed before ads or affiliate links run beside the NBA data.
- **Stopping it.** Set the repository variable `NBA_DAILY_ENABLED` to anything but `true`.
