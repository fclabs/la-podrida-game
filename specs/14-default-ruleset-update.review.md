# Review ledger — specs/14-default-ruleset-update.md

Original: 271 lines. After pass 1 fixes: see bottom.

| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-001 | 1 | SHOULD | §7.6 / FR-1460 | datagen `labels.ts`, `cards.ts`, `recorder.ts` throw on null trump; `hidden_stock_left` undefined for no-trump hand | fixed | Files listed in §2 and §7.6; added FR-1463 and VC-1473 |
| R-002 | 1 | SHOULD | §2 / VC-1450 / NFR-1403 | `tests/sim/ledger.ts` dereferences `trumpCard` | fixed | Added to §2 In; VC-1450 states ledger behavior on null trump |
| R-003 | 1 | SHOULD | §2 / VC-1490 | Engine and score perf tests assert 29 hands | fixed | Added to §2 In; VC-1490 requires updated asserts (35 hands, 1074 moves) |
| R-004 | 1 | SHOULD | FR-1462 / §7.6 | No rationale for `GENERATOR_VERSION` bump | fixed | Rationale added to FR-1462 |
| R-005 | 1 | SHOULD | FR-1452 / VC-1462 | `Sin triunfo` predicate ambiguous (game-over has dealt + null trump) | fixed | FR-1452 states predicate; VC-1462 adds game-over case |
| R-006 | 1 | SHOULD | VC-1472 | Fixture-based resume test is costly | fixed | VC-1472 uses an edited manifest literal; bump kept |
| R-007 | 1 | SHOULD | BR-1406 / VC-1413 | Tests a rule combination no preset ships | fixed | BR-1406 and VC-1413 deleted; FR-1410 already says every card is legal |
| R-008 | 1 | SHOULD | FR-1423 vs FR-1410 | Duplicated void-seat requirement | rejected | FR-1423 covers the null-trump path, FR-1410 the flag path; VC-1423 already tests both flag values |
| R-009 | 1 | SHOULD | §4.3 | Add VC for null trump + `mustTrumpWhenVoid = true` | rejected | VC-1423 already says "under both `mustTrumpWhenVoid` values" |
| R-010 | 1 | COULD | FR-1402 / VC-1402 | Implied by literal plans in FR-1401 | deferred | |
| R-011 | 1 | COULD | FR-1426 / VC-1426 | Stock-reveal clause covered by no-leak oracle | deferred | |
| R-012 | 1 | COULD | §2 | Mark datagen/docs as follow-on; decide merge order with spec 13 | deferred | |
| R-013 | 1 | COULD | FR-1445 | Justify 1200; test N = 4, 5, 6 | deferred | |
| R-014 | 1 | COULD | BR-1405 | Deploy-ordering note (older build cannot read null trump) | deferred | |
| R-015 | 1 | COULD | VC-1446 | "byte-identical" wording | deferred | |
| R-016 | 1 | COULD | §8 | End-to-end UI acceptance check | deferred | |
| R-017 | 2 | COULD | §5 / §8 | ID gaps BR-1406, VC-1413 not explained | deferred | Delta pass; no [MUST] |
| R-018 | 2 | COULD | VC-1450 | `tests/sim/ledger.ts` has no FR, only asserted via VC-1450 | deferred | Test code; acceptable |

Pass 2 (delta): 0 verified [MUST]. Next: readiness pass.

Pass 3 (readiness): 0 verified [MUST]. Verdict: READY. Final: 272 lines (original 271).

Post-implementation amendment (verify-spec findings, user decisions):
| R-019 | post | MUST | FR-1461 / VC-1471 | Real pre-spec dataset fails `validate` ("n_hands is 29, the hand plan has 35"); shipped test only simulated it | decided | Operator: refuse old datasets clearly. FR-1461 second sentence replaced by FR-1464 + VC-1474; VC-1471 reworded; datagen bullet and Assumptions updated |
| R-020 | post | MUST | NFR-1404 / VC-1492 | Baseline list stale (`@vercel/blob` is on `main`) | decided | Operator: correct the spec. NFR-1404 and VC-1492 now say "unchanged from `main`" |
