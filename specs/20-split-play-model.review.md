# Review ledger: specs/20-split-play-model.md

Original: 156 lines. After pass 1: see below.

| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-001 | 1 | SHOULD | §1, §2 | Ablation `single-play-v1` is surface with no stated consequence | decided | Operator chose the per-regime breakdown and single-model ablation at discovery; §1 now says it is evidence only and never changes seating |
| R-002 | 1 | SHOULD | §1 | Success outcome ambiguous (iterate vs stop on failed gate) | fixed | §1 states two outcomes; Out adds "no tuning iterations after a failed gate" |
| R-003 | 1 | SHOULD | FR-2020 | 1-in-4 trump sampling unjustified | fixed | Rationale added (training time, volume; no-trump rows scarce) |
| R-004 | 1 | SHOULD | FR-2022 | MSE-vs-state-only export refusal is only a sanity bound | wontfix | Kept as a cheap guard; A-4 already says it is not a strength measure |
| R-005 | 1 | COULD | FR-2002 | New `--record plays` mode vs filtering | fixed | Rationale added (volume, no oracle columns) |
| R-006 | 1 | COULD | FR-2040 | Per-regime lines not part of gate | wontfix | Operator asked for the per-regime breakdown |
| R-007 | 1 | SHOULD | FR-2002 | Cites spec 15 §7.3 for columns | fixed | Cites `DecisionRowSchema`; `validate` prints record mode |
| R-008 | 1 | SHOULD | FR-2032, FR-2040 | Citations to spec 17 FR-1710 / FR-1750 do not match | fixed | Cited the capsule and `scripts/eval-plays.ts`, fallback stated inline |
| R-009 | 1 | SHOULD | §7.1 | Master / led suit undefined when leading | fixed | Lead-case definition added |
| R-010 | 1 | SHOULD | FR-2020 | "cards_dealt = 1 (single legal move)" mislabelled | fixed | Drops rows with exactly one legal move |
| R-011 | 1 | COULD | BR-2002 | Regime source differs in training and runtime | fixed | Equivalence stated |
| R-012 | 1 | SHOULD | FR-2010, §7.3 | No producer for the feature parity fixture | fixed | `play-export` writes `tests/fixtures/play-features.json` |
| R-013 | 1 | SHOULD | §8 | BR-2001..2006 lack VCs; no end-to-end VC | fixed | VC-2022..2027 added |
| R-014 | 1 | SHOULD | VC-2001 | Fragile 5–10 % band | fixed | Stub-rng check plus L ≥ 3 band |
| R-015 | 1 | COULD | VC-2003 | Source of made-bid rate | fixed | "the rate `validate` prints" |
| R-016 | 1 | SHOULD | NFR-2002 | New model sizes vs spec 18 5 MB bundle cap | decided | Operator: total cap 10 MB, each play model ≤ 1.5 MB |
| R-017 | 1 | SHOULD | FR-2021 | Trainer, format, grid unspecified | fixed | `HistGradientBoostingRegressor`, grid, bid-q-model.ts layout, float32 rule |
| R-018 | 1 | SHOULD | NFR-2005, VC-2020 | Byte-identical full re-run infeasible | fixed | Narrowed to small recipe on the same machine |
| R-019 | 1 | SHOULD | NFR-2001 vs FR-2041 | p95 not in the gate | fixed | Condition of seating in FR-2043 |
| R-020 | 1 | COULD | constants | Exploration %, 10k games, 24 h, 4-count gate unjustified | fixed | Rationale in NFR-2004 and A-5 |

Verified MUST per pass: pass 1 = 0.

## Pass 2 (delta)
| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-021 | 2 | MUST | VC-2018, VC-2026, FR-2044 | Seating VCs contradict FR-2043; VC-2026 cites a non-existent check | fixed | FR-2044 names `gate.txt`; VC-2018/2026 test file + p95 |
| R-022 | 2 | MUST | FR-2021, §7.1 | State-only baseline ambiguous after lead-case definition | fixed | Baseline = State group only, same cell; candidate-level state items moved out |
| R-023 | 2 | MUST | VC-2006, §7.4 | Contradicts single-legal-move drop | fixed | VC and row-count expectation rewritten |
| R-024 | 2 | MUST | VC-2027, FR-2022 | Smoke run cannot satisfy export refusals; model location undefined | fixed | `--smoke` flag, `createSplitPlayPolicy(models)`, eval-plays smoke prints partial-run line |
| R-025 | 2 | SHOULD | VC order | VC-2021 out of order | fixed | Moved |
| R-026 | 2 | SHOULD | VC-2023 | spanish-40 conflict with FR-2034 | fixed | french-52 presets only |
| R-027 | 2 | SHOULD | FR-2021 | early_stopping, tie-break | fixed | Pinned |
| R-028 | 2 | SHOULD | VC-2001 | rng copy semantics | fixed | Clarified |
| R-029 | 2 | SHOULD | §7.1 | Hand group stale | fixed | Updated |
| R-030 | 2 | COULD | misc | fixture name, VC-2025 sampling, NFR wording | deferred | Not blocking |

Verified MUST per pass: pass 1 = 0, pass 2 = 4 (all introduced by pass-1 edits).

## Pass 3 (delta on pass-2 fixes)
| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-031 | 3 | SHOULD | §7.3, FR-2021/2022 | `--smoke` flag not defined in CLI listing; smoke export could overwrite committed fixtures | deferred | Delta pass; not a blocker |
| R-032 | 3 | SHOULD | VC-2027 | eval-plays leg needs shipped models (no model-dir option) | deferred | Delta pass |
| R-033 | 3 | SHOULD | §7.1 | "These last three" parenthetical does not name the right features | deferred | Delta pass |
| R-034 | 3 | SHOULD | VC-2001 | rng-copy point differs between the two checks | deferred | Delta pass |
| R-035 | 3 | SHOULD | FR-2044, VC-2018/2026 | Format of the 6-player p95 line in gate.txt undefined | deferred | Delta pass |
| R-036 | 3 | COULD | misc | Redundant sentences, `[bid: …]` tag note, french-52 preset names | deferred | Not blocking |

Verified MUST per pass: pass 1 = 0, pass 2 = 4, pass 3 = 0.

## Pass 4 (readiness)
Verdict: READY. No verified MUST. Implementer could build without a question.
Verified MUST per pass: pass 1 = 0, pass 2 = 4, pass 3 = 0, pass 4 (readiness) = 0.
Spec size: 156 lines original, 167 final (+7%).
