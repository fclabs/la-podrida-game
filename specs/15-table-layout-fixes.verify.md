# Verification report — Spec 15 (table layout fixes)

Spec: `specs/15-table-layout-fixes.md` · Plan: `specs/15-table-layout-fixes-plan.md` · Commits `1eaff29`…`8b6e5aa` on `fedecasta-ai/logperch` (base `5269eea`)
Verdict: **FAILED** (3 manual VCs failed in a real browser; nothing waived)

## Regression and automated checks

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint` | PASSED |
| `pnpm build` | PASSED (exit 0) |
| `pnpm test` | PASSED — 149 files, 2425 passed, 30 skipped |
| `pnpm test:sim` | PASSED — 3605 passed |
| VC test files (engine, state, service, HTTP, UI): 7 files | PASSED — 89 tests |
| VC-1524 (only spec §7 files under `src`, `app/api`; no dependency or image change) | PASSED |
| Docs (`docs/development.md`, `design.md`, `deployment.md`): no references to spec, plan or artifacts; stale statements gone | PASSED |

## Manual VCs (real Chrome, Playwright from a scratch directory, production build `next start`; dev server for the 1280 / 768 runs)

Method: real games through the UI (3, 4 and 6 seats), bounding boxes measured every ~60 ms; only settled frames (no running animation) count for geometry; `prefers-reduced-motion: reduce` runs were used to capture the full six-card trick.

| VC | Result | Measured |
|---|---|---|
| VC-1504 overlap and scroll | **FAILED** at 1280 × 800 and 768 × 1024; PASSED at 375 × 667 for cards vs seats and trump | No horizontal scroll at any width. At ≥ 768 px the human's card enters the human's seat box by 3 px (62 × 3 px at 1280, 52 × 3 px at 768), with 6 seats and with 4 seats. At 375 × 667 no card touches a seat box or the trump card. |
| VC-1506 trump position | **FAILED** at 375 × 667; PASSED at ≥ 768 px | 1280 and 768: centre x 0.251 / 0.252, y 0.500. 375: x 0.149 (left of centre, as required) but y 0.558–0.632 with 3 and 4 seats and 0.68–0.734 with 6 seats; the spec needs 0.48–0.52. |
| VC-1521 motion | PASSED | Entry animations 280 ms (`transform`) and 350 ms (`transform`, `opacity`); none with reduced motion; the mark shows at once. |
| VC-1522 dimmed marks ≥ 3 : 1 | PASSED (French deck) | Lowest 4.35 light, 4.43 dark. The Spanish deck is not reachable from the UI; its ratio is covered by the unit test (3.10 at 0.65 in iteration 4, 0.7 shipped). |
| VC-1527 end to end | **FAILED** at 375 × 667 on one point; PASSED at 1280 × 800 | Every trick had one ring, moving to the new leader and gone when the trick cleared; every card sat in its own seat's spot; a reload mid-trick showed 1 ring and 2 dimmed cards out of 3. At 375 the trump card moved vertically (y 0.558 → 0.632) during the hand instead of staying put. |

Other observations (not failing a stated VC, listed for the decision):
- Cards of neighbouring seats overlap by slivers: 2–4 px at ≥ 768 px, 1–2 px (up to 67 px long) at 375 px with 6 seats.
- The `Va ganando` tag straddles the leader's bottom edge and overlaps a neighbouring card by 11–104 px² at ≥ 768 px, and the trump card by about 200 px² at 375 × 667 with 6 seats when the leader sits next to the trump.
- At 320 × 568 with 6 seats cards overlap each other by up to 803 px² and the tag overlaps the trump (outside the spec's viewports; the known narrow-phone limit).
- 375 × 667 with 6 seats: the page is 743 px tall (667 px viewport); spec 13's old figure was 826 px.
- Next.js dev-mode overlay badge blocks clicks at 375 px in `next dev`; it is absent in the production build.

## Coverage table (FR and BR)

| Requirement | VC(s) | Status |
|---|---|---|
| FR-1501 | VC-1501, VC-1502, VC-1527 | PASSED (jsdom); VC-1527 FAILED at 375 only for the trump position |
| FR-1502 | VC-1504 | **FAILED** (3 px at ≥ 768 px) |
| FR-1503 | VC-1503, VC-1505 | PASSED |
| FR-1504 | VC-1506, VC-1507 | VC-1507 PASSED; VC-1506 **FAILED** at 375 × 667 |
| FR-1505, FR-1506, FR-1507 | VC-1508, VC-1509 | PASSED |
| FR-1508 | VC-1510, VC-1527 | PASSED |
| FR-1509 | VC-1511 | PASSED |
| FR-1510 | VC-1514, VC-1515, VC-1516 | PASSED |
| FR-1511 | VC-1514, VC-1517, VC-1519 | PASSED |
| FR-1512 | VC-1512, VC-1518, VC-1520 | PASSED |
| FR-1513 | VC-1519, VC-1520, VC-1529 | PASSED |
| FR-1514 | VC-1513, VC-1529 | PASSED |
| BR-1501 | VC-1523 | PASSED |
| BR-1502 | VC-1516 | PASSED |
| BR-1503 | VC-1518, VC-1520 | PASSED |
| BR-1504 | VC-1524 | PASSED |
| BR-1505 | VC-1525 | PASSED |
| BR-1506 | VC-1526 | PASSED |
| BR-1507 | VC-1524 | PASSED |
| NFR-1501 | VC-1504, VC-1527 | **FAILED** (see VC-1504); no horizontal scroll PASSED |
| NFR-1502 | VC-1522 | PASSED |
| NFR-1503 | VC-1521 | PASSED |
| NFR-1504 | VC-1519 | PASSED |
| NFR-1505 | VC-1528 | PASSED |

Uncovered gaps: none (every FR and BR has a VC).
