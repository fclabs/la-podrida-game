# Review ledger: 18-bid-model-v4

Original 154 lines (after the OQ-1801/A-1801 fold-in); pass 1 result 156 lines.

| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-001 | 1 | MUST | FR-1804, VC-1807 | Size cap on the pair vs per-head selection undefined | decided | Operator: joint grid search, lowest summed validation score among pairs ≤ 2 MB; no fit → exit 1 |
| R-002 | 1 | MUST | FR-1808 | Unit of sd/g and made-bid rule undefined | fixed | Per-game paired difference defined; made-bid point estimate ≥ 0 (as spec 17 FR-1751) |
| R-003 | 1 | SHOULD | FR-1804 | "early stopping on validation" conflicts with sklearn HGB and the v2/v3 recipe | fixed | `early_stopping=False`, max_iter chosen on game-level split |
| R-004 | 1 | SHOULD | FR-1804/NFR-1804 | Reproducibility depends on sklearn pin and threads | fixed | Pin cited, OMP_NUM_THREADS=1 |
| R-005 | 1 | SHOULD | FR-1804/§7.3 | `model.json` vs `q4-model.json` | fixed | `q4-model.json` |
| R-006 | 1 | SHOULD | FR-1804 | No-fit failure only in a VC | fixed | In FR-1804 and VC-1807 |
| R-007 | 1 | SHOULD | FR-1808/VC-1818 | Play-policy mismatch behaviour only in a VC | fixed | Moved into FR-1808 |
| R-008 | 1 | SHOULD | FR-1807 | Load error reused UnsupportedDeckError | fixed | `BidQ4ModelError` |
| R-009 | 1 | SHOULD | FR-1801/VC-1801 | Offset distribution, tie rule, rng mapping | fixed | Aligned with `explore-q-bid.ts` |
| R-010 | 1 | SHOULD | FR-1806 | Export check had no data source; M compared on raw score | fixed | `--features` test split, raw log-odds |
| R-011 | 1 | SHOULD | FR-1810/VC-1817 | Gate-not-met branch had no VC | fixed | Added to VC-1817 |
| R-012 | 1 | SHOULD | FR-1811, BR-1806, whole spec | No VC / no end-to-end check | fixed | VC-1823 |
| R-013 | 1 | SHOULD | NFR-1801 | Latency method loose | fixed | `pnpm bench-moves`, v3 reference |
| R-014 | 1 | SHOULD | NFR-1803 | No check for training budget | fixed | "recorded, not gated" |
| R-015 | 1 | SHOULD | A-1801, header | "spec 19 cancelled" contradicts repo | rejected | Verified: `evaluation/eval-plays-gate.txt` says `gate: not met`; spec 19 marked CANCELLED |
| R-016 | 1 | SHOULD | FR-1804 grid, FR-1805, FR-1809, §7.2, NFR-1802 | Simplicity: smaller grid, report-only offline gate, drop variants/features/dir cap | wontfix | Kept; FR-1805 "strictly lower" confirmed by operator (OQ-1801); rest not blockers |
| R-017 | 1 | SHOULD | FR-1808 | Effect size / power not stated | deferred | Not a blocker; paired eval is the arbiter |
| R-018 | 1 | SHOULD | Purpose, FR-1801.., rationale | Rationale for heads/features thin | deferred | Not a blocker |
| R-019 | 1 | COULD | various | n_ak_suits no-trump, clamp(M), spec 3 in Parents, off-policy MSE note, Python v2/v3 untouched, §9 wording | deferred | |
| R-020 | 2 | SHOULD | FR-1805, VC-1809 | Old filename `model.json` left after rename | fixed | Renamed to `q4-model.json` (mechanical) |
| R-021 | 2 | SHOULD | FR-1804 vs NFR-1802 | Cap measured on q4-model.json, limit on bid-q-v4.json | deferred | Delta pass, not a blocker |
| R-022 | 2 | SHOULD | §7.3 q4-export | `--features` flag missing from command line | deferred | |
| R-023 | 2 | SHOULD | §7.1, VC-1806 | `BidQ4ModelError` not named there | deferred | |
| R-024 | 2 | SHOULD | FR-1808 | Mismatch rule: plain-name candidate, baseline case, precedence vs partial run | deferred | |
| R-025 | 2 | COULD | VC-1823, VC-1822, FR-1810, selection score scale | cosmetic / clarifications | deferred | |
| R-020 | 2 | SHOULD | FR-1805, VC-1809 | Old filename `model.json` left after rename | fixed | Renamed to `q4-model.json` (mechanical) |
| R-021 | 2 | SHOULD | FR-1804 vs NFR-1802 | Cap measured on q4-model.json, limit on bid-q-v4.json | deferred | Delta pass, not a blocker |
| R-022 | 2 | SHOULD | §7.3 q4-export | `--features` flag missing from command line | deferred | |
| R-023 | 2 | SHOULD | §7.1, VC-1806 | `BidQ4ModelError` not named there | deferred | |
| R-024 | 2 | SHOULD | FR-1808 | Mismatch rule: plain-name candidate, baseline case, precedence vs partial run | deferred | |
| R-025 | 2 | COULD | VC-1823, VC-1822, FR-1810, selection score scale | cosmetic / clarifications | deferred | |

**Verdict: READY** (readiness pass: 0 MUST). Passes: 1 discovery (3 reviewers), 1 delta, 1 readiness. MUST trend 2 → 0 → 0.
