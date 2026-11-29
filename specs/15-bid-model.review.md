# Review ledger — specs/15-bid-model.md

Spec lines: original 314 → after pass 1: 324.

| ID | Pass | Sev | Location | Finding | Status | Resolution |
|----|------|-----|----------|---------|--------|------------|
| R-001 | 1 | MUST | FR-1503/1552/1560/1561 | Eval baseline plays natural in ~50% of hands, tree always to-bid: eval confounded | decided | Operator: eval baseline forced to to-bid. New registered `baseline-v1-tobid` (FR-1506); eval arms use it |
| R-002 | 1 | MUST | FR-1555/1557, §7.1 | Non-french deck behavior undefined, fallback to undefined strategy, deck undetectable | decided | Operator: `argentina-fidepo` only gets `tree-bid-v1`; other presets keep `random`; non-french cards throw `UnsupportedDeckError` (FR-1555, FR-1557, BR-1510) |
| R-003 | 1 | SHOULD | §2 Out | Stale ref FR-1542 | fixed | Rewritten |
| R-004 | 1 | SHOULD | FR-1530/1532/1550/1553 | Extract/train/export I/O layout undefined | fixed | natural/ and bidplay/ dirs, null play_mode dropped, test-sample.parquet, fixture paths, BidInput |
| R-005 | 1 | SHOULD | FR-1500/1541/1551 | Rounding differs Python/JS | fixed | `roundHalfUp` everywhere, δ tie-break, missing calibration key = 0.0 |
| R-006 | 1 | SHOULD | §8 | VC gaps (FR-1552, 1542, 1540, BR-1501/1503/1505/1506/1509, NFR-1504) | fixed | VC-1558, 1565, 1566 |
| R-007 | 1 | SHOULD | §8 | No end-to-end acceptance check | fixed | VC-1563 |
| R-008 | 1 | SHOULD | FR-1561/1562 | No outcome when thresholds missed | fixed | FR-1564, VC-1564 |
| R-009 | 1 | SHOULD | NFR-1500/1501 | No pilot gate before full run | fixed | FR-1523, VC-1517 |
| R-010 | 1 | SHOULD | NFR-1502 | Extract memory/time/streaming unspecified | fixed | NFR-1502 extended |
| R-011 | 1 | SHOULD | §7.7/§9 | Python versions unpinned | fixed | NFR-1504 |
| R-012 | 1 | SHOULD | §9/FR-1541 | Calibration claim misleading | fixed | Reworded in §9 |
| R-013 | 1 | SHOULD | play_mode mix (BR-1503) | Simplify: drop natural/to-bid mix | rejected | Without to-bid seats, others' bids don't affect tricks, so bid-context features carry no signal (recorded in §9) |
| R-014 | 1 | SHOULD | FR-1540/§7.5 | Simplify: smaller grid, fewer features, drop calibration | wontfix | Owner-tunable starting points (§9); calibration kept |
| R-015 | 1 | SHOULD | `report`, FR-1516 | Secondary requirements | fixed | `report` command and FR-1516 removed; FR-1562 kept (Should) |
| R-016 | 1 | COULD | misc | Row counts 102–108, 600 KB rationale, arbitrary thresholds, data volume | fixed | §7.4, NFR-1503, §9 |
| R-017 | 2 | MUST | §7.8 | Output labels still `baseline-v1` vs FR-1560 `baseline-v1-tobid` | fixed | §7.8 renamed |
| R-018 | 2 | MUST | FR-1564/1505/1557/1561 | Registration gated on eval, eval needs registered model | fixed | `eval-bids --model <path>`; release procedure, no runtime metrics gate; VC-1564 rewritten |
| R-019 | 2 | MUST | VC-1566/BR-1506 | `.data` grep contradicts generator | fixed | Excludes `scripts/datagen/` |
| R-020 | 2 | SHOULD | D1–D6,D8 | Stale in-scope text, report.py, hash name, UnsupportedDeckError home, --smoke, tie-break, CI note | fixed | Applied (cheap) |
| R-021 | 2 | COULD | D7 | ID order cosmetic | deferred | — |
| R-022 | 3 | MUST | FR-1500, VC-1500/1501 | Jitter draw/mapping unspecified | fixed | `rng.int(0,99)` with cut points 70/85; VC stubs restated |
| R-023 | impl | MUST | FR-1523 | 1,000-game pilot = 1 shard on 1 worker; ×250 projection overstates time by the worker count (14.3 h projected vs ~2.2 h measured with 10 workers) | fixed | Pilot is now 10,000 games/count at default workers, projection ×25; thresholds unchanged (found during Iteration 8) |
