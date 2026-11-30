# Review ledger — specs/17-card-play-model.md

| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-001 | 1 | MUST | FR-1720/1723, §7.3 | Dealer's known trump card missing from tracker/sampler/rollout hands | fixed | Added `known` per seat; sample hands = known + drawn |
| R-002 | 1 | MUST | FR-1730..1736 | Cross-suit card order and tie-breaks undefined | fixed | `tracked-play-v1` dropped; `to-bid-v1` defines strength = tier×100 + rankIndex |
| R-003 | 1 | MUST | VC-1730/1731/1741 | Impossible/indeterminate/truncated VC examples | fixed | Rewrote VC-1730, VC-1741; tracked-play VCs removed |
| R-004 | 1 | MUST | NFR-1702 | measure-bundle.mjs measures client chunks, not the server route | fixed | Replaced with "dependencies unchanged" |
| R-005 | 1 | MUST | FR-1712 / datagen | Composite names vs `generate-data --strategies` | decided | Operator: plain-only; stated in Out, FR-1712, VC-1712 |
| R-006 | 1 | MUST | FR-1700 / strict schema | Rollback of persisted `playedTricks` unreadable by old build | fixed | BR-1707, release ordering in FR-1752, VC-1773 |
| R-007 | 1 | SHOULD | §1/FR-1740/FR-1751 | Objective (points) vs gate (made-bid) | decided | Operator: points objective, gate on points CI + made-bid non-regression |
| R-008 | 1 | SHOULD | FR-1751 | 8-cell gate fragile; CI method undefined | decided | Operator: gate argentina only; Spain report-only; CI method stated in FR-1750 |
| R-009 | 1 | SHOULD | tracked-play-v1 | Second hand-tuned rule engine; subsumed by rollouts | decided | Operator: dropped; FR-1743 tie rule removed |
| R-010 | 1 | SHOULD | FR-1721 | `noTrump` inference wrong under `any-card` overtrump fallback | fixed | Added exception + `rules.mustOvertrump/whenCannotOvertrump`, VC-1721 |
| R-011 | 1 | SHOULD | FR-1701/1702 | `rules` missing in FR; adapter must forward knowledge | fixed | FR-1701, FR-1702, VC-1704 |
| R-012 | 1 | SHOULD | FR-1723 | "attempt"/fallback undefined | fixed | Defined attempt, fallback with `hidden` counts kept |
| R-013 | 1 | SHOULD | VC-1742 | "K draws" unsatisfiable | fixed | Reads all inside `sample` |
| R-014 | 1 | SHOULD | FR-1750/NFR-1700/NFR-1703 | Metric/unit/CI and timing wording; eval time derivation | fixed | FR-1750 defines per-game paired CI; NFR rewording |
| R-015 | 1 | SHOULD | BR-1701/1704/1705 | No VCs | fixed | VC-1745, VC-1746, VC-1772 |
| R-016 | 1 | SHOULD | FR-1713 | Preset unnamed (baseline-v1-tobid is french-only) | fixed | Names `argentina-fidepo` |
| R-017 | 1 | SHOULD | FR-1752 | Two end states ambiguous | fixed | "spec complete either way" |
| R-018 | 1 | COULD | NFR-1701 | How simulate selects composite | fixed | FR-1755 `--strategy` |
| R-019 | 1 | COULD | Composite grammar / third copy of to-bid rule | Simpler `compose()` helper | deferred | Composition by name kept (operator-chosen) |
| R-020 | 1 | COULD | FR-1753 | Second threshold without rationale | deferred | Kept as Should |
| R-021 | 2 | SHOULD | VC-1746 | Rollout-policy injection point/one-deal fixture unspecified | deferred | Delta pass; plan-level detail |
| R-022 | 2 | SHOULD | FR-1723 | Stock capacity not stated | deferred | Delta pass |
| R-023 | 2 | SHOULD | FR-1750/VC-1750 | sd is sample (n−1) or population? | deferred | Delta pass |
| R-024 | 2 | COULD | FR-1730 | "no suit is led when leading" | deferred | |
| R-025 | 2 | COULD | FR-1745 | scoreCandidates undefined for single move / null history | deferred | |
| R-026 | 2 | COULD | FR-1755/VC-1755 | "seats carry" unobservable; empty --strategy | deferred | |
| R-027 | 2 | COULD | VC-1745 | Perturbation should be at game-state level | deferred | |
