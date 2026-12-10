# JKB Football Modeling Master Specification

The [NFL player availability foundation and Phase 2B yardage slice](../features/nfl-player-availability-foundation.md) adds a versioned, manually verified official fact capture to current-week yardage candidate selection. Verified OUT/inactive players are excluded, official QB starter announcements take precedence over depth charts, and conditional/unknown availability stays labeled. No yardage coefficient or usage allocation changes; historical projection archives are untouched. Fantasy, DFS, TD Scorer, Current OVR, totals, and spreads do not consume this capture.

The [NFL Fantasy Points Allowed by Position](../features/nfl-fantasy-points-allowed.md) contract owns the `nfl-fantasy-points-allowed-v2` artifact extension: combined WR allowed points are aggregated from raw WR player-week rows for every sample, while the current-season Wide/Slot snapshot remains separate. This adds a valid fallback column without changing fantasy scoring, projections, model edges, archives, or evaluation.

The offline [2026 Week 1 Spread + ATS Audit](../research/nfl-week1-spread-ats-audit-2026/REPORT.md)
selects the final valid immutable pre-kickoff production snapshot per game,
joins separately archived outcomes, and preserves closing/pick evidence gaps.
It is audit-only and changes no model, rating, HFA, blend, threshold, production
projection, archive or UI. Its versioned selection policy is documented in
[Evaluation Standards](EVALUATION_STANDARDS.md#offline-single-week-spread-audit).

The additive [NFL TD Scorer Preview V1](../features/nfl-touchdown-scorer-preview.md) defines `jkb-td-score-v1.0.0`, a transparent relative player rating over a fixed current-week candidate population. Its seven weighted components, full-population percentile normalization, position adjustments, 20-opportunity TD-conversion prior, compact PBP cache, missing-data contract, and non-probability product language are owned by that specification. It does not change any yardage, spread, total, fantasy, or DFS production model and does not create a sportsbook edge or prediction archive.

WU6C adds [NFL DFS Lineup Intelligence](../features/nfl-dfs-lineup-intelligence.md)
as an additive downstream consumer: versioned offensive optimizer eligibility
and a separate weighted DST matchup composite. Canonical fantasy projections
and all DFS rank/value populations remain unchanged. The linked contract owns
thresholds, source freshness, role/usage limitations, DST weights, missing-data
coverage, and future historical calibration. No optimizer, reviewer, model
formula, prediction archive or workflow changes are part of WU6C.

WU8 adds generated lineups on top of that layer: an exact, deterministic,
browser-local lineup optimizer plus nfl-dfs-lineup-objective-v1, the three
preset-lineup objectives. It is additive and downstream only. Canonical fantasy
projections, optimizer-eligibility policy, DFS rank/value populations, the DST
matchup composite and the DraftKings parser are all unchanged, and every
uploaded player remains visible on the board. The objective weights are
transparent product heuristics for selection, explicitly **not** calibrated DFS
expected-value coefficients; no lineup is asserted to be EV-optimal, and no
historical score-to-outcome calibration is claimed. The canonical NFL Classic
rules contract moves to nfl-classic-rules-v2, adding the verified $50,000
DraftKings salary cap with its source; the optimizer consumes the cap, roster
shape and minimum-distinct-games rule from that contract. No model formula,
prediction archive or workflow changes are part of WU8. The linked contract owns
weights, feature definitions, normalization, missing-data coverage,
tie-breaking, the double-counting audit and the future calibration plan.

The [DFS UI/stability pass](../features/nfl-dfs-ui-stability.md) changes only
in-page generation lifetime and presentation. It consumes existing positional
research edges and weekly ranks, with explicit defense-perspective display for
DST. No model output, formula, eligibility threshold, optimizer objective,
roster rule or salary-cap calculation changes.

Status: initial governing specification, reconstructed from repository state at `2b2b2b56d4d233816f3b2f5398bfe99505b5ee26` on 2026-09-02.

WU2B's [current DraftKings betting-splits feed](../features/nfl-betting-splits.md)
is a separate descriptive market research artifact. Its handle/bet percentages
are not a JKB model feature, prediction, calibration input, archived market
observation, or evaluated betting signal. It does not change the football
modeling or evaluation methods below. Its current-source coverage applies only
to selected-week games with kickoff after the source capture time; closed
markets are excluded, while canonical adjacent-week rows are diagnostic only.
WU3 adds scheduled live collection, fail-closed current-artifact publication,
and capture-time-based consumer freshness without creating a model input,
prediction archive, or historical market observation.
WU5 adds a matchup-detail view of the same current artifact, joined by canonical
`gameId`. Its Money Gap and Sharp Side labels remain descriptive display
heuristics and do not enter any JKB model, market comparison, or evaluation.

The [NFL preview engine Layer 2 Claude handicap](../features/nfl-preview-engine.md) is an AI handicap in the AI Picks v2 record format, not a JKB model: it never reads JKB model output before its pick is frozen, and its ATS grading (`claude-handicap-results.json`) is separate from the WU1-WU3 prediction archive and evaluation. It changes no model, feature, archive or evaluation method.

This document is the required entry point for work on JKB NFL spreads, totals, passing, rushing, receiving, prediction archives, market comparison, outcome resolution, features, evaluation, or model versions. Detailed contracts live in:

- [Prediction Archive Schema](PREDICTION_ARCHIVE_SCHEMA.md)
- [Model Versioning Guide](MODEL_VERSIONING_GUIDE.md)
- [Feature Registry](FEATURE_REGISTRY.md)
- [Evaluation Standards](EVALUATION_STANDARDS.md)
- [Evaluation Dataset Schema](EVALUATION_DATASET_SCHEMA.md)
- [Model Changelog](MODEL_CHANGELOG.md)

Earlier NFL reports remain evidence and provenance. When they describe an earlier phase, this specification and current code own current status.

## Purpose

JKB is building one football modeling platform for game spreads, game totals, passing yards, rushing yards, and receiving yards. The platform must preserve immutable production prediction history, the market state actually available for comparison, separately attached outcomes, and research-grade evaluation. A current browser artifact or reproducible backtest is not a substitute for an archived production prediction.

## Governing principles

### NFL Situational Trends Study v1 (research only)

The [NFL Situational Trends Study v1](../research/nfl-situational-trends-v1.md)
is a descriptive historical research layer over 12 predefined ATS/SU angles.
It owns versioned deterministic qualification rules, team-relative ATS grading,
95% Wilson uncertainty context, fixed FULL HISTORY (2011-2025) and RECENT FORM
(2021-2025) reporting, a non-optimized 2011-2018 / 2019-2025 stability split,
and a reusable team-game research artifact. All 12 approved common/classic
angles remain in the artifact regardless of measured ATS strength. It is not a JKB predictive model, does not promote a trend
into a feature, and does not alter power ratings, projected spreads, totals,
props, prediction archives, outcome resolution, or production performance
grading. Its nflverse market input is explicitly an unnamed, untimestamped
settled historical line and is never described as an independently verified
closing line. Any future use as a production model input requires a separately
approved versioned feature and temporal validation under this specification.

The [Phase 2 robustness layer](../research/nfl-situational-trends-phase2.md)
preserves those Phase 1 definitions and results. It studies only pre-bye,
West-to-East early, divisional underdogs, rest advantage/disadvantage, and the
pre-bye/post-bye comparison using fixed first-order splits. Current-season
quality context is calculated strictly from completed prior games; divisional
meeting order is same-season and chronological; rest structures are declared as
mutually exclusive bands or nested flags; and coarse travel distance does not
redefine the Phase 1 qualifier. Phase 2 remains descriptive research and does
not promote any subgroup into production behavior.

The [Phase 2B reference expansion](../research/nfl-situational-trends-phase2b.md)
is another additive descriptive layer over the same locked Phase 1 team-game
artifact. It adds exactly 12 predefined classic/common ATS and SU angle
families: home underdogs, road favorites, double-digit favorites and
underdogs, games after outright upset wins and favorite losses, games after
overtime/Monday night/Sunday night, second same-season divisional meetings,
and games after scoring or allowing 40+ points. Requested sibling variants use
only fixed football-relevant thresholds. Explicit nflverse overtime and
weekday/kickoff fields are joined by game ID from the exact Phase 1 source
snapshot; night thresholds and meeting chronology are deterministic. Phase 2B
uses the existing grading, fixed windows, uncertainty, evidence, and confidence
conventions, retains weak angles, and changes no Phase 1/2 artifact or
production behavior.

The [Phase 2C Early Season Study](../research/nfl-situational-trends-phase2c.md)
adds a predeclared Week 1 / Week 2 angle family restricted to those two weeks
of the same locked Phase 1 team-game artifact: 13 Week 1 families (home/road
favorite and underdog roles, divisional home role, fixed spread bands,
double-digit role, and prior-season playoff/winning-vs-losing record status)
and 18 Week 2 bounce-back families (0-1/1-0 starts, Week 1 ATS win/loss,
favorite-failed-to-cover, outright upset follow-ups, win/loss margin bands,
and current-role/opponent-record combinations). Prior-season playoff
participation and regular-season win-loss record are computed from the same
locked nflverse snapshot Phase 1 hashes; a team's own record is never
classified winning or losing when it is exactly .500. Week 1/2 sample sizes
are treated conservatively and a high raw ATS% never implies a noteworthy
label on its own. Phase 2C reuses the Phase 1 grading/market/spread-band
primitives and the Phase 2B variant builder and evidence classifier
unchanged, and changes no Phase 1/2/2B artifact or production behavior.

### Team Comparison projection lens

The additive `2026 Projection` comparison lens uses the canonical current Power Rating as model context and a separate, validated season-stat contract. No EPA/success/yardage/trench forecasts are inferred from ratings or copied from observed data. See [Projected Comparison contract and source inventory](../features/nfl-projected-comparison.md) for every catalogue metric's readiness, identity/rank/provenance rules, and the framework-only publication boundary. This does not change any football model formula or prediction archive.

The distinct `2026 Blended` lens composes that projected-stat contract with observed 2026 full-season values at runtime. Comparison policy `nfl-comparison-blend-v1` uses each team's final REG results count: projection weights 100/80/60/40/20/0 percent at 0/1/2/3/4/5+ games. This is a configurable initial comparison policy, not a backtested model conclusion. Required observed game IDs must exactly match that team's final 2026 results; missing required inputs fail closed. Raw values are blended before competition ranking over available teams. Current Power Rating is explicitly model-managed and bypasses this policy, retaining its existing six-game fade and canonical rank. Explicit `2026 Season` and `2025 Season` choices contain observed statistics only; existing Season/historical-blend and Last 5 policies are retained unchanged. See the linked comparison contract for precision, source-freshness limitations and future out-of-sample validation requirements.

WU6A.1 historical DFS context is a comparison-only data extension, documented in
[NFL DFS historical context](../features/nfl-dfs-history.md). It reuses the
trailing-average and historical-line authorities, adds a distinct individual
appearance cohort, and labels its source timing as event-time reconstruction.
It does not change model features, projections, prediction archives or scoring.

WU6A.2 adds static index/position delivery and DFS historical presentation only;
the same linked feature document owns its schemas, lazy loading and sample labels.

- Production predictions **MUST** have an unambiguous UTC prediction timestamp, model name and model version.
- Archived production predictions **MUST NOT** be retroactively overwritten. Corrections create a new snapshot or an explicit correction event linked to the original.
- Historical backtests **MUST** be labeled as backtests or historical replays and **MUST NOT** be represented as true production predictions.
- Every feature **MUST** use only information available by the prediction cutoff. Source publication time matters in addition to game time.
- Market observations used for comparison **MUST** be preserved with provider, sportsbook, line/price, and observation time.
- Market information used as a model input **MUST** be explicit in the model specification and feature snapshot. Passing currently uses game spread, total, implied team total, home/away, and dome status in its fitted feature vector. Rushing and receiving production formulas do not use their broader encoded feature sets.
- Outcomes **MUST** be attached separately from immutable prediction and market snapshots.
- Feature schemas, archive schemas, model behavior, and evaluation methodology **MUST** be versioned.
- Evaluation **MUST** declare train, validation, benchmark/holdout, population, exclusions, and market timestamp policy.
- A model **MUST NOT** be promoted solely because of a small-sample split, retrospective pattern, or betting win percentage.
- Missing values **MUST NOT** be silently converted to zero unless the source semantics establish a true zero.
- Team/player/game joins **MUST** use canonical IDs or an explicit tested alias/crosswalk. Unresolved production rows must fail or be visibly excluded.
- Future agents **MUST** update this document and the affected linked specification in the same PR when behavior, schemas, features, or evaluation rules change.
- Research **SHOULD** reuse the canonical identity layer, compact nflverse caches, temporal split utilities, market stores, validators, and feature builders.
- Production model code **SHOULD** be deterministic for fixed inputs and preserve input provenance or hashes.
- Production files **MUST NOT** be treated as archives merely because Git history may retain earlier versions.
- Closing lines **MUST NOT** be claimed unless the selection rule proves the observation is the final valid pre-kickoff observation for the stated book/consensus.

## System architecture

```text
raw/provider data
  -> normalized canonical data
  -> point-in-time feature generation
  -> versioned model projection
  -> immutable production prediction snapshot
  -> timestamped market snapshot(s)
  -> game occurs
  -> separately appended outcome resolution
  -> versioned evaluation dataset
  -> research diagnostics and hypotheses
  -> candidate model
  -> temporal validation and untouched holdout confirmation
  -> approved model version
  -> production
```

WU1 implements immutable production predictions for spread and player yardage. WU2 implements separate append-only outcome attachment. WU3 implements the deterministic evaluation materializer and diagnostic research dataset over those two stores. WU4A adds the team opportunity foundation. The NFL total model remains absent, so the full chain is not yet complete.

### Target player-projection architecture (WU4)

```text
Coach / offensive-system prior   — future, no reliable structured dataset in-repo yet
        -> Team Opportunity            — WU4A (implemented): expected plays, dropback rate, pass/rush attempts
        -> Role / share allocation     — WU4B (not implemented): allocate the team pool to offensive roles/players
        -> Matchup / game-flow effects — WU4C (not implemented)
        -> Player efficiency           — existing (rushing YPC / receiving YPT shrinkage; passing direct ridge)
        -> Final player projection
```

The WU4 audit (2026-09-02) established that current rushing/receiving player volume has no coherent team budget: each player's carries/targets are projected independently from that player's own historical per-game usage, implied team totals can be implausible, and depth-chart role does not affect projected opportunity. WU4A builds the finite team opportunity pool; it does not change any player model.

### WU4B receiving allocation implementation

WU4B consumes the WU4A pool for the receiving VOLUME leg only. Per team-game the finite **targetable pass pool** is `WU4A projected_pass_attempts` (dropbacks) reduced by a point-in-time (team -> training league) `attempts / dropbacks` ratio, shrunk toward the league mean with a 6-game prior and clamped to `[0.5, 1.0]`. (An explicit `E[sacks] + E[scrambles]` subtraction was tested against the calibrated ratio across both walk-forward folds and was downstream-identical on player target projections, so the simpler ratio is used; `scrambles = dropbacks - team_pass_attempts - sacks_suffered` from `stats_team_week`.) Each eligible RB/WR/TE's raw target share is the fitted `<position>:<depth-rank>` prior blended with the player's point-in-time prior `targets / team_pass_attempts` share by a games-count shrinkage (K = 2); raw shares are clipped `>= 0` and renormalised to sum to 1 within the team-game, so `sum(player projected targets) == targetable pool` exactly. `projected receiving yards = allocated targets x the exact v1 shrunk yards-per-target` -- the efficiency leg is unchanged. A team with no WU4A opportunity row leaves its receivers on the v1 per-player projection, disclosed via `allocationDiagnostics.allocationFallbackReason`. The share model is fitted deterministically from the committed research dataset `data/nfl/props/role-allocation-dataset-2022-2025.json` (2,142 / 2,174 REG team-games; 2023-2025 weekly-roster coverage, 2022 roster gap documented). Model version `nfl-receiving-share-x-efficiency-v2.0.0`; every prediction archived under v1 remains valid under v1.

**Rushing** WU4B (RB + WR-TE pool + share allocation, plus an S5A calibration for the demonstrated dominant-RB1 under-projection and rookie/no-history over-projection biases) is validated on the same folds but **not promoted**: whether a team-changed player's current sourced depth rank should outweigh their old-team usage share cannot be settled on historical folds, because pre-2026 depth rank is itself usage-derived. It awaits forward 2026 evidence. QB designed rushing stays on v1 because WU4A's rush pool excludes scrambles (~40-50% of a mobile QB's rush volume).

### WU1 production archive implementation

WU6B.1 adds [weekly fantasy projection capture](FANTASY_PROJECTION_ARCHIVE.md) under the same NFL archive root and shared persistence primitives. Its separate evidence schema retains unresolved and late observations; existing WU1 IDs and WU2/WU3 grading remain unchanged. It freezes published JKB Full PPR values without changing projection/scoring methodology or scheduling.

Forward production records use `jkb-football-prediction-v1` and partition under `data/nfl/predictions/<season>/<week>/<model-name>.jsonl`. Shared source and fitted-model manifests are content-addressed under the adjacent `manifests/` directories. `scripts/lib/nfl-production-prediction-archive.ts` is the only writer/validator; generators do not implement local append rules. Material-state SHA-256 identities make exact reruns idempotent and preserve changed same-game/player states. Archive persistence is fail-closed before live artifact replacement. See [Prediction Archive Schema](PREDICTION_ARCHIVE_SCHEMA.md) for the exact identity, manifest, market-cutoff, and storage contracts.

The two production workflows persist only regex-validated WU1 partition and manifest filenames alongside their existing live artifacts. They retain the shared generated-data concurrency lock and established commit/rebase/push retry behavior; an unexpected path under the archive root fails closed instead of being staged.

### WU2 outcome resolver implementation

`jkb-football-prediction-outcome-v1` events partition under `data/nfl/prediction-outcomes/<season>/<week>/<prediction-type>.jsonl`. `scripts/lib/nfl-prediction-outcome-resolver.ts` resolves immutable prediction IDs from canonical nflverse-derived game results and player-week data, with weekly-roster evidence limited to explicit inactive/not-applicable or ACT-with-no-stats zero semantics after the exact game's stats are published. Relevant source-state SHA-256 identities make exact reruns idempotent; corrections append a numbered revision linked to the prior outcome event. Every attempted unresolved prediction receives an explicit status. The manual command supports season, week, dry-run, and prediction-type filters. WU2.5 extends the daily schedules/results workflow to refresh the canonical 2026 player-week cache, resolve predictions, and strictly persist allowed outcome partitions after source refresh.

### WU3 evaluation materializer implementation

`jkb-football-evaluation-v1` rows partition under `data/nfl/prediction-evaluations/jkb-football-evaluation-v1/<family>/<season>.jsonl`, alongside a `resolution-status/<season>.jsonl` coverage ledger and a `summary/<season>.json` machine-readable artifact. `scripts/lib/nfl-evaluation-*.ts` join each immutable `mode: production` prediction to the latest valid resolved outcome revision (`max(outcome_revision)`, full chronology and superseded IDs preserved), flatten projection/actual/error/market/feature-snapshot state, derive prediction-time-only diagnostic cohorts and edge buckets, and compute sample-size-guarded metrics grouped by prediction type, model version, fitted-model hash, season, and cohort. Non-resolved predictions appear only in the ledger with an explicit status; each point-in-time snapshot is evaluated independently. Output is deterministic (canonical JSON, sorted rows, no generated timestamps): an exact rerun over unchanged inputs is byte-identical. The materializer reads only the WU1/WU2 stores and never writes to them. `npm run materialize:nfl-evaluation -- --season=<year> [--week] [--prediction-type] [--dry-run]` is the entry point. This is forward-production research infrastructure only; it is distinct from and additive to the Phase 11A historical / live-paper-trading research join, changes no model or record, and promotes nothing. See [Evaluation Dataset Schema](EVALUATION_DATASET_SCHEMA.md).

### WU4A team opportunity implementation

`nfl-team-opportunity-ridge-market-v1.0.0` produces two rows per game (home and away). It models two quantities and derives the rest by exact accounting:

```text
projected_team_plays      = ridge(prior team plays, opponent plays allowed, prior dropback rate, PROE,
                                  early-down neutral pass rate, opponent dropback rate allowed,
                                  spread, total, implied team total, home)          [clamped 40..82]
projected_dropback_rate   = ridge(same feature vector)                              [clamped 0.30..0.82]
projected_pass_attempts   = projected_team_plays * projected_dropback_rate
projected_rush_attempts   = projected_team_plays - projected_pass_attempts
```

"Plays" are nflfastR eligible rush+pass plays (`eligible_plays == pass_plays + rush_plays`; excludes kneels, spikes, two-point attempts, penalty-nullified plays). "Pass attempts" are dropbacks (`pass_plays`: attempts + sacks + scrambles). "Rush attempts" are designed rushes (`rush_plays`). By this accounting `pass + rush == plays` exactly, with no hidden sack/kneel/scramble residual. The generator asserts this coherence invariant per row and fails closed on any violation, on a non-32-team-agnostic missing team, on a duplicate team row, or on a malformed play-volume record.

Feature windows (`seasonPrior -> priorSeason` coalesce, `last3` diagnostic only) reuse `teamPlayVolume.ts` selectors; opponent-allowed windows are read off the opponent field of the same compact play-volume records. The ridge is refit at run time on 2022-2025 point-in-time team-game feature rows; WU1 archives a fitted-model hash. Market context is the historical settled nflverse line for history rows and the live `matchup-market.json` consensus feed for the current week.

Walk-forward validation (`scripts/analysis/nfl-team-opportunity-calibration/evaluate.ts`, folds train 2022->2023, train 2022-2023->2024, train 2022-2024->2025) established: team plays are only weakly predictable and no candidate beat the training league mean on single-game MAE/RMSE, so projected plays stay close to league-average by evidence, not assumption; the pass/rush split is predictable and the market-aware ridge beat the league-mean, prior-team, and history+opponent baselines on dropback-rate MAE, RMSE, and correlation in all three folds and produced the lowest derived pass-attempts MAE in every fold. No directional football relationship ("favorites run more", "high totals raise volume") is hard-coded; the ridge learns whatever sign the folds support.

The `team_opportunity` prediction type is a backwards-compatible extension of `jkb-football-prediction-v1` (see [Prediction Archive Schema](PREDICTION_ARCHIVE_SCHEMA.md)). It carries no `player_id`, uses a per-team `snapshot_key` so the two rows of one game do not collide, and requires a `fitted_model_hash`. Every other prediction type keeps its exact historical key shape and `prediction_id`s. Outcome resolution (WU2) and evaluation materialization (WU3) for `team_opportunity`, plus its scheduled-workflow integration end to end, were implemented operationally in WU4C.1 (2026-09-02) -- see [Prediction Archive Schema](PREDICTION_ARCHIVE_SCHEMA.md) and `data/nfl/research/wu4c1-operational-report.md`.

## Current model status

| Model | Current implementation | Primary output | Status |
| --- | --- | --- | --- |
| Spread | `scripts/generate-nfl-matchup-projections.mts` -> `src/lib/nfl/currentRating2026.ts` -> `src/lib/nfl/jkbPowerNumber2026.ts` | Home-team projected margin and formatted sportsbook-style spread in `public/data/nfl/matchup-projections.json` | Public/current production output plus forward append-only prediction and automatically persisted outcome archives; historical calibration exists |
| Team opportunity | `scripts/generate-nfl-team-opportunity.ts` -> `src/lib/nfl/props/teamOpportunity{Features,Model,Generator}.ts` | One row per team per game: `projected_team_plays`, `projected_dropback_rate`, `projected_pass_attempts`, `projected_rush_attempts` in `public/data/nfl/<season>/team-opportunity.json` | WU4A research/production-candidate, walk-forward validated; consumed by WU4B receiving v2 for the targetable-pass pool; forward append-only `team_opportunity` prediction archive with WU2 outcome resolution and WU3 evaluation materialization (WU4C.1); scheduled into `nfl-yardage-projections.yml` (generation, before current-week projections) and `nfl-schedules-results.yml` (outcome resolution + evaluation, WU4C.1) |
| Total | `src/lib/nfl/props/totals/**` (production pipeline) + `src/lib/nfl/research/total/**` (research, Phases A-Q) | Per-team scoring ridge (offense EPA/success, opponent-defense-allowed EPA/success, home; EWMA hl=6/hl=4), summed for `projectedGameTotal` | **Production-candidate pipeline built (Phase Q-AA); NOT wired into any UI or matchup page.** Model version `jkb-nfl-total-ridge-v1.0.0`, trained on 2022-2024, bit-identical research/production parity verified (`totalsResearchParity.test.ts`). See "JKB total" section below for full performance and limitations. |
| Passing | `scripts/generate-nfl-current-week-yardage-projections.ts` and `currentWeekYardageModel.ts` | Direct ridge projected passing yards plus interval/status/features in `public/data/nfl/<season>/yardage-projections.json` | Scheduled production-candidate plus forward append-only prediction/fitted-state/outcome archives with automatic postgame persistence; known calibration/role risk |
| Rushing | Same current-week pipeline | Projected carries x shrunk YPC = projected rushing yards | Scheduled production-candidate plus forward append-only prediction/fitted-state/outcome archives with automatic postgame persistence |
| Receiving | Same current-week pipeline; volume leg = `src/lib/nfl/props/roleAllocation/receivingProduction.ts` | `nfl-receiving-share-x-efficiency-v2.0.0` (WU4B): projected targets = finite targetable-pass pool x projected player target share (allocated per team-game so player targets sum to the pool exactly); projected yards = allocated targets x the **unchanged** v1 shrunk yards/target. Targetable pool = WU4A projected dropbacks x calibrated attempts/dropbacks ratio. Falls back to v1 per-player for a team with no WU4A opportunity row. | Promoted 2026 Week 1: non-inferior pooled MAE vs v1, materially better team accounting (player targets never exceed the team's plausible pass volume), additive `allocationDiagnostics`. v1 stays valid for every prediction archived under it. |

## Current-state audit

### JKB spread

The authoritative public spread is generated exactly in `scripts/generate-nfl-matchup-projections.mts`. It loads the 2026 schedule, the `nfl-power-v0.3.1` preseason board, the curated `nfl-power-v0.4-beta` preseason projection, and current Team Performance Analytics. Before producing any public output or immutable prediction, it verifies the performance artifact's exact game/team keys against current canonical final results, its coverage digest and team samples, and the compact cache's manifest/content hash. A missing or stale input fails the run before archive writes. A zero-game preseason state is valid. The performance artifact records source retrieval time separately from the canonical game-data cutoff; neither is a prediction timestamp. `buildCurrentRatingBoard` produces the canonical Current OVR. `buildPowerNumberBoard` then applies:

```text
leagueAverageOVR = mean(Current OVR across 32 teams)
teamPowerNumber = (Current OVR - leagueAverageOVR) * 0.24
projectedHomeMargin = homePowerNumber - awayPowerNumber + (neutral ? 0 : 2.0)
```

The exact output is the unrounded `projectedHomeMargin`; `formattedJkbSpread` is the rounded display form. Model identity is `jkb-power-number-v1.2.0` (v1.0.0 until 2026-09-24, v1.1.0 until the raw-point-differential change; the transform is unchanged, its Current OVR input moved to `nfl-current-ovr-v1.1.0` and then `nfl-current-ovr-v1.2.0`), artifact schema `nfl-matchup-projections-v2` with common `_meta` schema `nfl-v0.1`.

Current OVR is preseason `nfl-power-v0.4-beta rating2026` blended with live performance rating by each team's completed games: preseason/performance weights are 100/0, 80/20, 60/40, 40/60, 25/75, 10/90, then 0/100 at six or more games. Preseason v0.4 starts with v0.3.1, then includes documented guide calibration, partial luck review, and curated personnel, coach, and returning-injury adjustments. Live performance (`nfl-current-ovr-v1.2.0`) is 40% offense, 20% defense, and 40% RAW point differential per game (v1.0.0-v1.1.0 used a wrong-signed opponent-adjusted point differential; see `docs/models/nfl-power-rating.md`); offense/defense each average leave-one-out opponent-adjusted EPA/play, traditional success rate, and explosive rate. Only the full-season performance composite feeds Current OVR; L4/L8 metrics are display/diagnostic data.

Schedule context is limited to neutral-site status and the team-specific blend ramp. SOS does not directly enter Current OVR. Home field is fixed at 2.0, zero for neutral games. Current in-season injuries do not enter; only the curated preseason returning-injury adjustment can affect the anchor. Market data never enters spread generation. `src/lib/nfl/projectionData.ts` compares the completed projection with a market line downstream.

There is no training fit in the live Power Number module. The 0.24 conversion and 2.0 HFA were selected from the walk-forward Current-OVR calibration in `scripts/analysis/nfl-current-ovr-spread-calibration/`: reconstructable seasons 2023-2025, out-of-sample tests for 2024 and 2025, 544 pooled games. At HFA 1.5 the reported pooled OVR result was MAE 10.26, RMSE 13.15, correlation 0.396, winner accuracy 65.56%; the approved production HFA is 2.0, whose grid result was MAE 10.26, RMSE 13.14, correlation 0.396, winner accuracy 65.01%. The market benchmark was stronger (MAE 9.67; model ATS accuracy 50.46% on 539 non-push games). The older `nfl-spread-v0.1.0` (45% adjusted offense EPA, 35% inverted adjusted defense EPA, 20% adjusted point differential, K=2 prior, fitted beta, 2-point HFA) is retired to research under `scripts/analysis/nfl-spread-v0.1.0-legacy/`.

Formula-level historical calibration enforces prior-game cutoffs. Before WU1, the public production path was not fully point-in-time auditable: it read mutable aggregate artifacts, carried no feature/input hashes, applied no target-kickoff cutoff itself, and overwrote one season-wide file. WU1 does not rewrite that live artifact, but now adds pre-kickoff archive validation, hashed source/feature provenance, timestamp-valid market references, and immutable forward snapshots. Runs predating WU1 remain unreconstructable as true production forecasts.

### JKB total

No NFL projected-total producer, model module, model version, artifact field, or evaluation was found in production. UI copy mentioning projected totals does not establish a model; `weeklyDashboard.test.ts` explicitly verifies no `projectedTotal` property. This remains true for production; a research build now exists (below) and is explicitly not production.

Reusable inputs are nflverse final scores/results; offensive and defensive EPA, success rate, explosive rate, pass/rush splits, points per drive; team play volume, dropback rate, early-down neutral pass rate and PROE; home/road, neutral site, dome/stadium coordinates; market total observations; and player-level usage. Missing or not production-ready inputs include a defined point-in-time scoring target/features pipeline, explicit pace such as seconds/play, historical weather cache, reliable travel/rest derivations, an approved total formula/version, total-specific walk-forward evaluation and calibration, immutable prediction snapshots, and outcome attachment. Current market totals are context/benchmark data, not a JKB total.

#### JKB total research build (2026-09-03, `src/lib/nfl/research/total/**`)

A market-free research build, not promoted and not integrated anywhere, exists to generate empirical evidence for a future Phase C approval:

- **Scoring environment** (`scoringEnvironment.ts`): point-in-time league-average points/team/game from `public/data/nfl/<season>/results.json` (2020-2025 corpus), three variants (`priorSeasonOnly`, `seasonToDateWithPriorFallback`, `rollingWindow`), all strictly-prior by (season, week) cutoff. `priorSeasonOnly` had the lowest Fold-1 team-point MAE of the three and was selected for the dataset below; the comparison is in `scripts/analysis/nfl-total-model-research/out/report.json`'s `environmentModeComparison`.
- **Team scoring features** (`teamScoringFeatures.ts`): strictly-prior offense EPA/play, traditional success rate, and explosive-play rate, plus the mirrored opponent-defense-allowed window (read off the opponent's own offensive row in the team's past games, the same pattern `teamPlayVolume.ts` uses for play volume). Season-prior -> immediately-prior-season coalesce, matching WU4A. Source: a new research-only compact PBP aggregate (`data/nfl/research/nfl-total-model/scoring_support_team_game_<season>.csv`, 2021-2025, built by `scripts/analysis/nfl-total-model-research/fetch-scoring-support-cache.mjs`) because the production `epa-team-game` cache carries no success/explosive columns and the production `performance-team-game` cache has zero committed files.
- **Dataset** (`dataset.ts`): two rows per REG game, 2022-2025 (2,174 rows; season counts 542/544/544/544, matching the known 2022 cancelled-game gap), each carrying its point-in-time scoring environment, offense window, opponent-defense-allowed window, and a `pregameSafe` flag.
- **Baseline 0** (environment only), **Baseline 1** (one-parameter OLS heuristic on a standardized offense-minus-defense composite), and a **market-free ridge** (`scoringEnvironment, offenseEPA/Success/Explosive, opponentDefenseEPA/Success/Explosive-Allowed, home` -> team points, reusing `src/lib/nfl/props/ridge.ts`'s closed-form solver) were walk-forward evaluated: train 2022 -> validate 2023; train 2022-2023 -> validate 2024; train 2022-2024 -> 2025 retrospective benchmark (2026 untouched). The ridge improved game-total MAE over Baseline 0/1 in the fold-2 and retrospective evaluations; results, per-fold coefficients, coefficient stability, and Phase H residual-feature findings (pass/rush EPA matchup, dropback rate, pace, giveaways, sacks-allowed -- none promoted) are in `scripts/analysis/nfl-total-model-research/out/report.json`, not restated here to avoid drifting out of sync with the artifact.
- Explicitly NOT done in the research phase: no Vegas input anywhere in the core model, no third-down/trench/weather/injury/red-zone features. Any further model change requires a new research phase and version bump.

#### JKB total production-candidate pipeline (2026-09-04, `src/lib/nfl/props/totals/**`)

Following the Phase Q consolidation's PASS verdict, a production-pattern (not research-namespace) pipeline was built, locked to the frozen research specification with no retuning:

- **Model**: `jkb-nfl-total-ridge-v1.0.0` -- 5-feature ridge (`offenseEpaPerPlay, offenseSuccessRate, opponentDefenseEpaAllowed, opponentDefenseSuccessAllowed, homeIndicator`), λ=1, EWMA offense half-life 6 / defense half-life 4, refit deterministically at generation time on **2022-2024** (WU4A's refit-at-run-time convention, not a frozen normal-equation snapshot -- see `totalsModel.ts`). No `scoringEnvironment`, no explosive rate, no coefficient constraints.
- **Shadow calibration candidate (not production)**: `jkb-nfl-total-calibration-shadow-k08-2026` applies `priorSeasonLeagueMean + 0.8 x (rawJkbTotal - priorSeasonLeagueMean)` to the unchanged v1.0.0 total, archived separately for prospective validation from Week 3 of 2026 (k frozen; league mean from the completed prior season only; market recorded for evaluation, never as an input; not exposed publicly). See `docs/models/nfl-total-calibration-shadow.md`. Production v1.0.0 is unchanged.
- **Feature pipeline** (`totalsFeatures.ts`) reuses the research program's own `computeEwmaWindow`/`buildScoringSupportIndex` verbatim -- verified bit-identical to research output for real 2023/2024/2025 games in `totalsResearchParity.test.ts`.
- **Archive**: `team_total` is a new `jkb-football-prediction-v1` prediction type, additive to `scripts/lib/nfl-production-prediction-archive.ts`, mirroring WU4A's `team_opportunity` exactly (two rows/game, no `player_id`, `team`-keyed entity, requires `fitted_model_hash`).
- **Vegas comparison**: `totalsMarketComparison.ts` is a separate downstream module (never imported by the projection modules); `totalDifference = projectedGameTotal - vegasTotal`, labeled "JKB Difference" / "Over Lean" / "Under Lean" -- never "edge" or "+EV". Tested that removing Vegas data entirely never changes `projectedGameTotal`.
- **Performance and limitations (do not overstate)**: pooled historical game-total MAE 10.37 vs Baseline1's 10.56 (~2% better), correlation 0.206 vs 0.119; beat or matched Baseline1 in every fold, strongest evidence from multi-season training (bootstrap: Fold1 essentially a statistical tie with Baseline1, 47.2% win rate; Retrospective statistically robust, 99.8%). The model under-projects some extreme high-scoring games and is a specific MAE loss vs Baseline1 in mid-total games. **Vegas is not, and must never become, a model input.**
- **Not yet done (2026-09-04 status prior to the operational-pipeline phase below)**: no UI/matchup-page wiring (explicitly deferred); outcome resolver (WU2) and evaluation materializer (WU3) extension for `team_total` was investigated but not implemented this phase given the size/risk of those shared files -- documented as the next integration step, not completed; the production feature pipeline currently reads the Phase A-Q research-only compact scoring-support cache (`data/nfl/research/nfl-total-model/`), which has no scheduled refresh workflow -- a real, disclosed gap before this can generate predictions for new live weeks.

#### JKB total operational pipeline (2026-09-04, scoring-support cache + WU2/WU3 extension)

Closes the three gaps disclosed above. No model math, feature, EWMA window, coefficient, training corpus, or model version changed.

- **Production scoring-support cache** (`data/nfl/nflverse/scoring-support-team-game/`, refreshed by `npm run nfl:scoring-support-cache` / `scripts/refresh-nfl-scoring-support-cache.mjs`): a maintained nflverse-cache-pattern artifact (manifest.json + `verifyCacheEntry` byte/hash/row verification, same convention as `play-volume-team-game` and every other nflverse cache) that mirrors the Phase A-Q research cache's semantics EXACTLY -- both now read from one shared aggregation engine, `scripts/lib/nfl-scoring-support-core.mjs` (eligible-play filter, traditional success-rate thresholds, explosive-play thresholds, team-alias normalization all defined once). `src/lib/nfl/props/totals/scoringSupportProductionParity.test.ts` proves the committed production CSVs are byte-identical to the committed research CSVs for every season in the corpus (2021-2025), and that EWMA feature vectors built from either cache are identical for real games. The production generator (`scripts/generate-nfl-totals.ts`, `npm run nfl:totals`) reads ONLY this production cache -- it never invokes `scripts/analysis/nfl-total-model-research/fetch-scoring-support-cache.mjs` at runtime.
- **Live refresh + prediction generation**: added as two new steps to the existing `nfl-yardage-projections.yml` scheduled workflow (9:30 AM ET daily, Sep-Feb), immediately after the WU4A team-opportunity step -- refresh the current season's scoring-support cache, then generate the week's `team_total` predictions. Both are fail-closed (no `continue-on-error`), matching every other step in that job. **The total-generation step is currently run with `--dry-run`** (computes and logs predictions but archives nothing) and the workflow's commit step does not yet stage any `team_total` archive path -- this is a deliberate, disclosed choice to land the pipeline inert before the first real production archive write; flipping it on is a one-line follow-up (drop `--dry-run`, add the `nfl-total-ridge` partition + scoring-support cache paths to the commit allowlist, both already coded for a manual/local run).
- **Archive allowlist**: `scripts/lib/nfl-prediction-archive-allowlist.mjs` extended additively -- predictions now accept `nfl-total-ridge.jsonl` partitions, outcomes and evaluations now accept `team_total`. Every existing allowed pattern is unchanged; new tests assert both acceptance and rejection (wrong extension, wrong season, wrong prediction-type name).
- **Outcome resolver** (`scripts/lib/nfl-prediction-outcome-resolver.ts`): additive `team_total` branch. Resolves purely from `games.json` + `results.json` (like `spread`, never gated on player-week stats or play-volume) -- one archived row's actual is that team's final score (`team_points`), the opponent's score, and the game total (`game_total`, carried on both sibling rows so the evaluation layer can pair them without re-reading results.json). `points_error = projected_team_points - actual team_points`, the same sign convention as every other family. Does not alter spread/passing/rushing/receiving/team_opportunity resolution.
- **Evaluation materializer**: additive `team_total` support across `nfl-evaluation-dataset.ts` (row type + validation), `nfl-evaluation-rows.ts` (row builder, cohorts: week band, home/away, division game, model version, history status, projected-total bucket -- no market/volume fields, since the total model has no Vegas input), and `nfl-evaluation-metrics.ts` (TEAM SCORE block reuses the shared MAE/RMSE/correlation/bias core; a new GAME TOTAL component pairs the two sibling team rows of a `game_id` and compares their summed projection against the game's actual total -- unpaired games are excluded and counted, never silently dropped). Vegas is never read anywhere in this evaluation layer.
- **Forward-evaluation safety**: unchanged from every other prediction family -- predictions are content-addressed and archived before any outcome exists; `finalizePredictionSnapshot`'s `prediction_id` is a hash of the material projection/feature/model state, so a rerun with the same inputs is a no-op append-dedupe, never a silent overwrite; `model_version`/`fitted_model_hash` are frozen into each archived row at generation time; outcome resolution is a strictly separate append-only event stream (`outcome_revision`, never mutated in place). No new code path was added here -- `team_total` inherits these guarantees from the existing WU1/WU2 machinery verbatim.

### Passing

The live universe resolves one ACT QB per team. ESPN-origin nflverse depth-chart rank 1 is primary; ambiguity/unavailability falls back to prior rolling attempts, then deterministic roster identity. The row records role provenance and uncertainty. Historical targets select the primary QB by most attempts (player-ID tie-break) and retain multi-QB/injury/benching outcomes.

Production version `nfl-passing-direct-ridge-alpha10-production-2022-2025-v1` fits a deterministic alpha-10 ridge at run time on 2022-2025 historical feature rows. It predicts yards directly; attempts x YPA is not the production identity. Its 16 inputs are own team plays/pass attempts, QB attempts, QB YPA/completion rate, opponent attempts/dropback rate/pass EPA allowed, own dropback rate/early-down neutral pass rate/PROE, game spread/total/implied team total, home indicator, and dome indicator. Window coalescing is current-season prior games -> prior season -> training mean. Windows available in feature snapshots include season-prior, last three, and prior season, though the production encoder coalesces season-prior before prior-season and does not encode last-three as a separate column.

Development used rolling folds train 2022 -> validate 2023 and train 2022-2023 -> validate 2024. The 2025 season, already inspected in an earlier phase, is a frozen retrospective benchmark rather than a pristine holdout. Direct ridge dev MAE was 55.81; 2025 MAE 55.81, RMSE 70.42, bias +12.53, R2 0.102. Multi-QB and no-history rows are the largest known risks. Production intervals use residuals from train 2022-2023/validate 2024. No current injury status enters the model.

### Rushing

The live universe includes QB/RB/WR/TE candidates via depth-chart evidence, strictly prior historical volume, or a disclosed roster-scarcity fallback. The corrected historical universe includes eligible zero-carry outcomes; ACT-with-no-stats rows can be true zeros, while inactive rows are absent.

Production version `nfl-rushing-carries-x-shrunk-ypc-production-2022-2025-v1` is exactly:

```text
projected carries = coalesced prior carries/game or training fallback
projected YPC = prior YPC shrunk toward training league mean with four-game prior strength
projected rushing yards = projected carries * projected YPC
```

The final production formula uses player carries/game and YPC. Broader research/diagnostic features exist: carry share, team rush attempts/dropback rate/PROE, opponent rush attempts and rush EPA allowed, market spread/total/implied total, home/dome, QB indicator, and committee concentration. They are not inputs to Baseline C's final multiplication. No OL/trench metric or explicit game-script model enters the production formula. Corrected dev MAE was 12.48 and 2025 MAE 11.84; zero-carry rows materially lower aggregate MAE, so zero/non-zero decomposition is mandatory. The same development folds, retrospective 2025 benchmark, and interval split as passing apply.

### Receiving

The live/historical universe covers RB/WR/TE; QB is excluded. Depth-chart, historical-volume, and roster-scarcity evidence parallel rushing. Eligible zero-target rows are retained, including explicitly qualified ACT/no-stats inferred zeros.

Production version `nfl-receiving-targets-x-shrunk-ypt-production-2022-2025-v1` is:

```text
projected targets = coalesced prior targets/game or training fallback
projected YPT = prior yards/target shrunk toward training league mean with four-game prior strength
projected receiving yards = projected targets * projected YPT
```

The tested three-way targets x catch rate x yards/reception model lost to the two-way formula. Broader research features include target share, catch rate, YPR, aDOT, team pass attempts/dropback rate/PROE, target concentration, opponent targets and pass EPA allowed, market context, dome, and position. Air-yards share is defined but remains null; routes and route participation are unavailable. Dev MAE was 16.64 and 2025 MAE 16.39 for the selected decomposition. Position-specific ridge research helped modestly, but the production decomposition uses pooled training constants. The same folds and benchmark caveat apply.

## Data and feature inventory

| Source | Coverage/cadence | Pregame timing and risk | Current consumers |
| --- | --- | --- | --- |
| `public/data/nfl/teams.json` | 32-team curated canonical table; manual | Stable identity/environment; dome is a team-home proxy, not game-day roof state | All NFL joins; player models use game `isDome` derived from schedule/team data |
| nflverse `nfldata` schedule/results (`data/.../schedules/games.csv`, `public/data/nfl/<season>/{games,results}.json`) | Historical seasons plus current 2026; scheduled daily workflow | Schedule is pregame; scores/results are postgame and must be cutoff-filtered | Spread schedule, outcomes, game joins, market joins |
| nflverse PBP EPA compact cache | EPA 2020-2025; historical refresh/manifests | Postgame team-game data; safe only through strictly prior completed games | v0.3.1, spread research, live performance, all player opponent EPA features |
| nflverse PBP play-volume compact cache | 2022-2025 | Postgame; strict prior-kickoff windows required | Passing/rushing/receiving team environment |
| nflverse player-week stats | Historical 2022-2025 plus scheduled in-season 2026 refresh | Outcome source; target-week values are leakage if used as features | Player outcomes, usage, efficiency, final player stats |
| nflverse weekly rosters | 2023-2026 (no 2022 historical roster) | Week-level status; publication/revision timing is not archived per prediction | Historical zero inference; live ACT candidate universe |
| nflverse/ESPN depth charts | 2025-2026 latest snapshots | Pregame role evidence, but only latest snapshot per season; 48-hour staleness gate | Live QB/RB/WR/TE eligibility and role provenance |
| nflverse injuries | 2023-2025 cache; current public matchup snapshot may be stale | Useful pregame only with observed-at archive; currently not model input | Display/join infrastructure only |
| nflverse snap counts | 2023-2025 | Target-game snaps are postgame leakage | Diagnostics only; not current yardage inputs |
| Team Performance Analytics | Current 2026 aggregate plus backtest tooling | Contains completed outcomes; current aggregate is still mutable, but now records exact team-game coverage, coverage/cache hashes, source retrieval time, and canonical game-data cutoff. Generation and spread publication fail if current final result team-games are absent or extra in the performance input. Per-prediction cutoff remains in the immutable WU1 archive. | Current OVR and public spread |
| Historical game market context | 2022-2025 settled nflverse spread/total | Pregame market in broad sense, but provider and exact timestamp are absent; can leak closing information into an early-week simulation | Passing fitted inputs; encoded but non-load-bearing for rushing/receiving formula |
| Game betting-line store | 2026 append-oriented JSONL by game/book/provider | Has captured/provider update times and spread/total/prices; first-observed is not opening, and no explicit closing designation exists | Market product; not joined to model archive |
| Player yardage market archive | Began 2026-08-26; change-only JSONL by player/market/book | Timestamped pregame observations; final pre-kickoff can be derived, not yet persisted as a closing label | Yardage market UI/history and Phase 11A join attempt |
| ESPN trench/RBSDM success artifacts | Current matchup snapshots | No arbitrary historical pregame archive; source/schema fragility | Matchup display/research; not final yardage formulas or spread |
| Weather/surface/travel/rest/routes | PBP exposes historical roof/temp/wind/surface but no normalized committed feature cache; no routes; travel/rest not modeled | Missing point-in-time feature contracts | None of the five current production outputs |

Canonical player IDs are `gsis:<id>` through `src/lib/nfl/identity/identity.ts`. Canonical site team abbreviations are lowercase. Explicit aliases include JAC/JAX -> jax, LA/LAR -> lar, WAS/WSH -> wsh, and AZ/ARI -> ari. Risks remain because other helpers use ESPN-style `lar/wsh` while raw nflverse commonly uses `LA/WAS`; the yardage-history pipeline separately documents an `LAR`/`WSH` versus `LA`/`WAS` rank join defect that required a local alias. The historical/fantasy `stats-player-week` and outcome `player-week-stats` cache namespaces remain distinct consumers of the same nflverse `stats_player` release; WU2.5 reuses one downloader and makes `player-week-stats` authoritative for outcome resolution.

## Research philosophy

An **observation** describes measured behavior. A **hypothesis** states a pre-specified possible improvement and why it should generalize. A **backtest** estimates historical behavior with time-correct inputs. **Validation** selects among hypotheses on declared development folds. **Holdout confirmation** evaluates the already-frozen choice on data never used for selection. **Production promotion** is an explicit decision after statistical, data, operational, identity, archive, and monitoring gates pass.

Correlation and subgroup patterns do not establish causation. A split can arise from noise, population mix, market timing, or multiple comparisons. Findings must carry sample size, uncertainty, out-of-time stability, and a plausible mechanism before they justify a candidate; they still do not become production behavior without versioned approval.

## Point-in-time integrity

“Known at prediction time” means the value was observable from an approved source at or before the snapshot's `prediction_timestamp`, after accounting for provider publication/revision time. A game ending before the target game is not sufficient if the source had not published the result. Weekly snapshots must use one declared slate cutoff before the first included kickoff; game-level snapshots may use their own kickoff cutoff. Backfilled historical data, final rosters, closing markets, corrected stat feeds, and target-game participation are not valid early-week features merely because their event timestamps precede a later repository run.

A reproducible point-in-time row needs the prediction timestamp, cutoff policy, source observations or immutable references/hashes, feature-schema version, model version, and code/pipeline version. Current historical player feature builders have strong N-1 isolation tests, but current live input snapshots and the public spread artifact do not preserve enough state to reconstruct every past production decision.

## Gap analysis and roadmap

### Phase A — Modeling governance/specification

This documentation establishes current ownership, feature/evaluation rules, versioning, and the archive design. Review must verify that it correctly supersedes older phase-status prose without rewriting historical reports.

### Phase B — JKB Spread production readiness

Retain the current formula. Add immutable per-run snapshots with input hashes/features, model/pipeline versions and cutoff; define a safe Current OVR point-in-time materialization; archive the exact downstream market comparison; add automatic outcome resolution and ongoing model-vs-market monitoring. Resolve the incomplete v0.4 luck coverage/status before treating its anchor as final.

### Phase C — JKB Total

Reuse schedules/results, team performance metrics, play volume/PROE, home/dome, market archive, identity, temporal tooling, and archive schema. Build only after approving a target definition, point-in-time scoring feature dataset, weather/pace policy, temporal evaluation, and versioned model specification. No total formula is approved here.

### Phase D — Passing/Rushing/Receiving production readiness

All three need immutable prediction snapshots, serialized or hash-addressed fitted model state, current injury/availability integration, reliable historical/live role snapshots, automatic outcomes, and live monitoring. Passing additionally needs bias/drift and multi-QB/no-history treatment. Rushing needs workload/committee validation and zero/non-zero reporting; receiving needs role/route limitations and position behavior monitored. Player-market coverage must mature before betting evaluation.

### Phase E — Unified prediction archive

Today there are overwrite-in-place spread and yardage projection artifacts, Git commit history, an append-oriented game-line store, and an append-only player-prop line archive. There is no unified immutable prediction store. Implement the linked schema with append-only snapshot IDs and source/feature hashes.

### Phase F — Outcome resolver

Final team scores and player stats exist, and historical outcome builders exist. No scheduled resolver attaches them to archived production predictions. Build an idempotent append-only resolver that never mutates the prediction payload.

### Phase G — Evaluation/diagnostics

Reuse spread calibration/backtests, player temporal folds, metrics, feature ablations, intervals, and research joins. Add evaluation against archived production snapshots, valid market timestamps/prices, closing designation, cohort definitions, and live drift/coverage monitoring.

WU3 delivers the core of this phase: a deterministic materializer over the WU1/WU2 stores producing `jkb-football-evaluation-v1` row datasets, a resolution-status coverage ledger, and a machine-readable summary, reusing the Phase 11A metric primitives and market/bucket helpers. Still outstanding in Phase G: proven closing-line designation, live drift/coverage monitoring on a running cadence, and a larger forward production sample. See [Evaluation Dataset Schema](EVALUATION_DATASET_SCHEMA.md).

### Phase H — Research/candidate framework

Add hypothesis registration, frozen dataset/feature manifests, candidate versions, repeatable temporal folds, untouched future holdouts, comparison reports, promotion gates, and an approval/changelog record. Candidate experiments must never overwrite production artifacts.

## Audit answers

1. The current spread is generated by `scripts/generate-nfl-matchup-projections.mts` using `currentRating2026.ts` and `jkbPowerNumber2026.ts`.
2. It is determined by the two teams' Current OVR values, league-average centering (which cancels in the matchup difference), coefficient 0.24, and fixed 2.0/0 neutral HFA. Current OVR itself blends v0.4 preseason and completed-game performance.
3. Its formula is market-independent and the calibration is walk-forward, but the live artifact is not fully point-in-time provable or reconstructable because inputs/snapshots are mutable and not hashed/archived per prediction.
4. Current-OVR calibration covers 2023-2025 reconstruction and 2024-2025 out-of-sample evaluation; legacy spread backtests cover 2022-2025.
5. It lacks immutable prediction/feature snapshots, automated outcomes, versioned live evaluation, and a fully finalized preseason anchor/point-in-time input contract.
6. No NFL JKB total exists.
7. Reusable total inputs include scores, EPA, success/explosives, points/drive, play volume/pass tendency, schedule/home/dome, and timestamped market totals.
8. Missing items include an approved target/feature pipeline and formula, explicit pace/weather/rest/travel policy, temporal total evaluation, archive, and resolver.
9. Passing, rushing, and receiving are scheduled current-week production candidates with historical research and public artifacts, but are not fully production-ready under the archive/outcome/monitoring gates.
10. Passing yardage is direct ridge; rushing is carries x shrunk YPC; receiving is targets x shrunk YPT.
11. Historical research rows can be rebuilt with N-1 features, but exact historical production knowledge generally cannot be reconstructed.
12. Prediction snapshots are not stored in a dedicated append-only archive; current files are overwritten, with Git history only incidental.
13. Game and player-prop market snapshots are stored in separate append-oriented archives; they are not atomically linked to predictions.
14. Closing lines are not explicitly stored as closing-designated records. A final pre-kickoff player-prop observation can be selected retrospectively where coverage exists.
15. Outcomes are not automatically attached to production predictions.
16. Current prediction artifacts store model versions, but no unified archived prediction/version linkage exists; fitted player coefficients are recomputed rather than serialized.
17. Highest leakage risks are historical settled market lines without exact timestamps, mutable aggregate live inputs without as-of hashes, target-week roster/injury revision timing, using target-game snaps/participation, and retrospective production reconstruction from corrected data.
18. Yes: LA/LAR, WAS/WSH, AZ/ARI and JAC/JAX require aliases; player provider names require strict roster resolution; duplicate player-week cache namespaces and missing 2022 rosters threaten consistency.
19. Reuse canonical identity, schedules/results, compact EPA/play-volume caches, feature builders, temporal validation, ridge/metrics/interval helpers, current market stores, validators, atomic writers, and workflow allowlists.
20. The first three post-review work units are listed below.

## First three post-review work units

1. Implement the append-only unified prediction snapshot writer/validator for the existing spread and yardage outputs, without changing any model calculation.
2. Implement an idempotent outcome resolver that appends team/player actuals to snapshot IDs and proves prediction immutability.
3. Build an evaluation materializer joining snapshots, timestamp-valid market observations, and outcomes, with existing metrics plus decomposition/zero-volume cohorts.
