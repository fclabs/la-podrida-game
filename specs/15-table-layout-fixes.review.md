# Review ledger — Spec 15 (table layout fixes)

Spec: `specs/15-table-layout-fixes.md` · original 143 lines

| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-001 | 1 | MUST | §7 Touches, FR-1513 | Strict `PlayerViewSchema` in `app/api/_lib/schemas.ts` not listed; would reject `currentTrickLeader` | fixed | Verified in code. Added to §7 with `.nullable().optional()`; FR-1513 and VC-1519 updated |
| R-002 | 1 | MUST | FR-1503, FR-1507 | "Existing" accessible name `<player> jugó <card>` does not exist; real is `COPY.playAria` = `<player>: <card>` | fixed | Verified (`copy.ts:35`). FR-1503/1507, VC-1508 now use the real format plus `, va ganando` |
| R-003 | 1 | MUST | FR-1505 vs NFR-1502 | `--highlight` (#ffe9a8 / #4a3d12) cannot reach 3:1 against card face / felt | decided | Verified in `globals.css`. Operator: new `--leader` token. FR-1505, NFR-1502, §7, VC-1522 updated |
| R-004 | 1 | SHOULD | FR-1504 vs NFR-1501 | 25 % trump may be infeasible at 375 px with 6 seats | decided | Operator: no-overlap wins below 768 px (left of centre); exact 25 % ±2 % at ≥ 768 px. FR-1504, Scope, VC-1506 updated |
| R-005 | 1 | SHOULD | BR-1503, §7 | Rollback hazard: stored `leader` would be rejected by old strict schema | decided | Operator: do not persist. BR-1503, FR-1512/1513, §7, A-4, A-5, VC-1520 |
| R-006 | 1 | SHOULD | §7, FR-1510 | `leader` collides with `GameState.currentTrick.leader` (opener) | fixed | Glossary paragraph in §7 |
| R-007 | 1 | SHOULD | A-1 | Phone height growth unbounded | fixed | A-1 states growth is accepted, no ceiling |
| R-008 | 1 | SHOULD | FR-1506, NFR-1502 | Dimmed cards have no contrast floor | fixed | Floor ≥ 3:1 for dimmed marks in NFR-1502; A-3 raises opacity if unmet. Dimming kept (operator chose it in discovery); reviewer suggestion to drop it not taken |
| R-009 | 1 | SHOULD | §8 | jsdom cannot check layout/animation/contrast; tiers unstated | fixed | Tier tags on every VC, tier paragraph; real-browser automation stays out (specs 09/13) |
| R-010 | 1 | SHOULD | FR-1503 | Which element carries `Baza actual` once placeholder dropped | fixed | Hidden heading stays, `role="img"` placeholder removed; VC-1503 |
| R-011 | 1 | SHOULD | §8 | No VC for BR-1501/1504/1505/1506/1507; no end-to-end VC | fixed | VC-1523–VC-1527 added |
| R-012 | 1 | SHOULD | BR-1503 | View field optionality had no rationale | fixed | Rationale: client/server skew during deploy |
| R-013 | 1 | COULD | §2 "docs" | Undefined "docs" bullet | fixed | Named `docs/development.md` §17 |
| R-014 | 1 | COULD | VC-1516, NFR-1504 | Redundant property test / size NFR | deferred | Kept; harmless |
| R-015 | 1 | COULD | §7, §8 | Seat-range bounds and mixed-events VC | deferred | Glossary states range `0 … seats − 1`; mixed case not added |
| R-016 | 1 | COULD | FR-1514/A-4 | Say why two fields exist | deferred | A-4 now gives the reason |
| R-017 | 2 | MUST | FR-1513, A-4, A-5 | Retry / race-winner 200 returns stored (stripped) events; "each card-played carries leader" unsatisfiable | decided | Verified (`game-service.ts` 252, 375). Operator: accept missing mark during animation, sync from view when queue empties. FR-1513, FR-1514, A-4, A-5, VC-1529 |
| R-018 | 2 | MUST | VC-1524 | Source scan "only §7 files differ" fails once the spec's own tests exist | fixed | Scoped to `src/**` and `app/api/**`; tests, specs, docs excluded |
| R-019 | 2 | SHOULD | VC-1507, VC-1528 | No tier tag; "same position" only checkable manually | deferred | Delta pass; not a blocker |
| R-020 | 2 | COULD | FR-1506, VC-1508 | `opacity 0.6` pinned but A-3 allows raising | deferred | Delta pass; not a blocker |
| R-021 | 3 | COULD | FR-1514 | New queue-empties sentence sits under a "without animating" Given | deferred | Delta pass; clear enough |
| R-022 | 3 | COULD | VC-1529 | Could state view has ≥ 1 play | deferred | Implied by FR-1514 |
| R-023 | impl | decision | FR-1502, A-1 | Iteration 3: phone drop spots sit in a centre band, not next to each seat box | decided | Operator accepted; FR-1502 and A-1 amended. 6-seat 375 × 667 case unconfirmed, left to verify stage (VC-1504, VC-1506) |
| R-024 | impl | decision | VC-1507 | `Sin triunfo` label (spec 14) stays on no-trump hands; VC-1507 said "no trump slot" | decided | Operator: keep label; VC-1507 amended |
| R-025 | impl | MUST | NFR-1502, FR-1505, VC-1522 | One ring colour cannot be ≥ 3:1 against both the light felt (#2e7d4f, L 0.158) and the card face (#fffdf8, L 0.98); missed in review passes | decided | Operator: two-tone ring. `--leader` (gold, vs felt) + `--leader-edge` (dark, vs card face). FR-1505, NFR-1502, §7 tokens, VC-1522 and plan Iteration 4 amended |
| R-026 | verify | decision | FR-1506, VC-1508, A-3 | Dimming shipped at 0.7 (A-3-permitted raise: 0.6 gave 2.87:1 on the Spanish deck); spec text said 0.6 | decided | Operator: update spec to 0.7 |
| R-027 | verify | MUST | FR-1502, FR-1504, VC-1504, VC-1506, VC-1527 | Real-browser run: human card 3 px inside human seat box at ≥ 768 px; phone trump y 0.56–0.73 (needs 0.48–0.52) and shifts; tag overlaps trump at 375 × 667 / 6 seats | decided | Operator: fix with Iteration 6 (plan amended); spec unchanged; report in `15-table-layout-fixes.verify.md` |
