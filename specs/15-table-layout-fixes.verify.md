# Verification report — Spec 15 (table layout fixes)

Spec: `specs/15-table-layout-fixes.md` · Plan: `specs/15-table-layout-fixes-plan.md` · Commits `1eaff29`…`c7d9c7e` on `fedecasta-ai/logperch` (base `5269eea`)
Verdict: **PASSED** (second run; the first run FAILED three manual VCs, fixed by Iteration 6 and re-measured; nothing waived)

## Regression and automated checks (final code, `c7d9c7e`)

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint` | PASSED |
| `pnpm build` | PASSED (exit 0) |
| `pnpm test` | PASSED — 149 files, 2425 passed, 30 skipped |
| `pnpm test:sim` | PASSED — 3605 passed |
| Automated VC files (engine, state, service, HTTP, UI), 7 files | PASSED — 89 tests |
| VC-1524 (only spec §7 files under `src`, `app/api`; no dependency or image change) | PASSED |
| Docs (`docs/development.md`, `design.md`, `deployment.md`): no references to spec, plan or artifacts; stale statements gone | PASSED |

## Manual VCs (real Chrome via Playwright from a scratch directory, production build `next start`)

Method: real games through the UI with 3, 4 and 6 seats at 1280 × 800, 768 × 1024 and 375 × 667 (light and dark), plus reduced-motion runs that capture a full six-card trick; bounding boxes measured every ~60 ms, settled frames only. The 13-card case of NFR-1501 was driven over HTTP to the maximum hand and loaded in the browser.

| VC | Result | Measured |
|---|---|---|
| VC-1504 overlap and scroll | PASSED | No card, seat box, trump card or leader tag intersects another at 1280, 768 and 375, full trick of 4 and 6 cards; no horizontal scroll in any run. First run: human card 3 px inside own seat box; now clear. |
| VC-1506 trump position | PASSED | 1280: x 0.251, y 0.500. 768: x 0.252, y 0.500. 375 with 3, 4, 6 seats: x 0.149 (left of centre), y 0.500, constant. First run: y 0.558–0.734 at 375. |
| VC-1521 motion | PASSED | Entry animations 280 ms (`transform`) and 350 ms (`transform`, `opacity`); none with reduced motion; the mark shows at once. |
| VC-1522 dimmed marks ≥ 3 : 1 | PASSED (French deck) | Lowest 4.35 light, 4.43 dark. The Spanish deck is not reachable from the UI; covered by the unit test. |
| VC-1527 end to end | PASSED | Every trick: one ring, moving to the new leader and gone when the trick cleared; every card in its own seat's spot; trump constant; reload mid-trick showed 1 ring (3 plays: 1 ring, 2 dimmed at 375; 1 play: 1 ring at 1280). |
| NFR-1501, 13-card case | PASSED | 1280 × 800, 4 seats, 13-card hand: `scrollHeight` 800 = viewport 800 in the bidding state and with a card on the table. |

Observations (not failing a stated VC):
- Smaller hands at 1280 × 800 with 3–4 seats: the page was 827 px tall in two runs (27 px of scroll; it was 800–811 before Iteration 6). The 13-card case that the spec limits is unaffected (800).
- 375 × 667: the page is 724 px (3–4 seats) and 745–747 px (6 seats), so it scrolls; the hand region stays sticky. Spec 13's old figure for 6 seats was 826 px.
- 320 × 568 with 6 seats (below the spec's viewports; a known limit): cards overlap by up to 628 px² and the tag touches one card.
- The tag now sits inside its own card and covers the leader's centre suit mark (rank and suit corners stay visible).
- Phone layout: with 5 or 6 seats the second rival row starts in column 2, and with ≤ 4 seats the centre band has 60 px of extra height; both use `:has()` / `:nth-child(n of S)` (modern browsers only, in line with spec 09's evergreen-browser limit).
- `next dev` shows a Next.js overlay badge that blocks clicks at 375 px; the production build does not.
- Firefox and Safari were not checked (Chrome only), as in specs 09 and 13.

## Coverage table (FR and BR)

| Requirement | VC(s) | Status |
|---|---|---|
| FR-1501 | VC-1501, VC-1502, VC-1527 | PASSED |
| FR-1502 | VC-1504 | PASSED |
| FR-1503 | VC-1503, VC-1505 | PASSED |
| FR-1504 | VC-1506, VC-1507 | PASSED |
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
| NFR-1501 | VC-1504, VC-1527 | PASSED |
| NFR-1502 | VC-1522 | PASSED |
| NFR-1503 | VC-1521 | PASSED |
| NFR-1504 | VC-1519 | PASSED |
| NFR-1505 | VC-1528 | PASSED |

Uncovered gaps: none. Waived: none.
