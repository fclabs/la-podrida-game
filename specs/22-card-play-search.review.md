# Review ledger: 22-card-play-search.md

Original length: 150 lines.

| ID | Pass | Sev | Location | Finding | Status | Resolution |
|----|------|-----|----------|---------|--------|------------|
| R-001 | 1 | MUST | BR-2206/2207 | Seating test conflicts with two-release delivery | fixed | Test is one-way; seating is a separate PR in this spec; spec 20 assertion replaced |
| R-002 | 1 | MUST | NFR-2202 | No measurement, no consequence, conflicts with 500 ms target | decided | Operator: keep 500 ms; budget and seating must meet it; method defined |
| R-003 | 1 | SHOULD | BR-2204 | Budget list leaves most of 100 ms unused | decided | Operator: add 160k and 320k |
| R-004 | 1 | SHOULD | FR-2210/2213 | Head-to-head invalid flag combinations and gate line scope undefined | fixed | Rejections and gate line scope added |
| R-005 | 1 | SHOULD | FR-2212 | Worker failure undefined | fixed | Exit 1, no gate line |
| R-006 | 1 | SHOULD | NFR-2204 | test:sim coverage and pnpm test timeouts undefined | fixed | Only VC-2209 games; tests may inject or raise timeouts |
| R-007 | 1 | SHOULD | BR-2204 | Tuning command underspecified | fixed | Exact command given |
| R-008 | 1 | SHOULD | §7 | Optimized rollout loop not named | fixed | rolloutV2Fast cited |
| R-009 | 1 | SHOULD | NFR-2202 | Delete the move-time target | rejected | Operator kept the 500 ms target (R-002) |
| R-010 | 1 | COULD | VC-2216 | More testing than needed | deferred | |
| R-011 | 1 | COULD | §8 | No check of card-play-model.md update or seated end-to-end game | deferred | |
| R-012 | 1 | COULD | FR-2212 | "processes" vs existing worker_threads pattern | deferred | |
| R-013 | 2 | SHOULD | NFR-2202 | AI seats' strategy in the move-time measurement not named | deferred | Delta pass; not a blocker |
| R-014 | 2 | SHOULD | NFR-2202 | Human seat's bidding in the measurement not stated | deferred | Delta pass; not a blocker |
| R-015 | 2 | COULD | BR-2206 | Spec 20 assertion also pinned in seat-strategy.test.ts | deferred | |
| R-016 | 3 | MUST | NFR-2202 | Measurement not runnable: seed prefix impossible, human bidder and AI composite unstated (covers R-013, R-014) | fixed | Deterministic random bytes, injected AI composite, human composite named |
| R-017 | 4 | SHOULD | §7 | New GameService strategy dependency not listed in interfaces | deferred | For the plan |
| R-018 | 4 | SHOULD | NFR-2202 | Each measurement run needs an empty file-store directory | deferred | For the plan |
| R-019 | 4 | COULD | NFR-2202 | How the harness drives the human card play; range of i | deferred | |

Verdict: READY (4 passes: discovery, delta, readiness, delta). Final length: 150 lines.
| R-020 | plan | SHOULD | FR-2212 | "processes" vs planned worker threads (resolves R-012) | decided | Operator: say "workers"; wording-only edit, verdict stays READY |
