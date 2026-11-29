# Review ledger — specs/13-ui-visual-redesign.md

Original: 264 lines. Final: 279 lines (+6%). Verdict: READY after 4 passes (discovery, delta, delta, readiness). Verified MUST per pass: 1, 1, 0, 0.

| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-001 | 1 | MUST | FR-1322 / FR-1343 | `Continuar partida` both primary and secondary | fixed | Moved to the secondary list in FR-1322 |
| R-002 | 1 | SHOULD | §1 / BR-1300 | "purely presentational" understates new UI features | fixed | Reworded §1 and BR-1300 |
| R-003 | 1 | SHOULD | FR-1320 / BR-1301 | Forbidden-bid copy asserts a reason the UI "never knows" | fixed | Dealer-only reason copy; `No disponible: n` otherwise; BR-1301 amended |
| R-004 | 1 | SHOULD | §2 / A2 | spanish-40 restyle unreachable via UI | wontfix | Operator chose "polish French deck only" with matching restyle of Spanish text faces |
| R-005 | 1 | SHOULD | §4.6 | Defer manual theme toggle | decided | Operator chose system default plus manual toggle |
| R-006 | 1 | SHOULD | FR-1302/1308 | Simplify to a single layout | decided | Operator chose the oval on desktop, grid on phone |
| R-007 | 1 | SHOULD | §4.7 | Animations need geometry and a hold for departing cards | decided | Operator chose entry motion only; FR-1361 now "pile clears, no motion" |
| R-008 | 1 | SHOULD | §6.2 | Custom dialog component | fixed | BR-1309: native `<dialog>` + `showModal()` |
| R-009 | 1 | COULD | FR-1351 / NFR-1304/1305 | One font, drop budgets | wontfix | Operator chose Playfair Display + Inter; budgets kept, made measurable |
| R-010 | 1 | SHOULD | NFR-1305 | Bundle measurement unspecified | fixed | Sum of gzip of `.next/static/chunks/**/*.js`, same command on both commits |
| R-011 | 1 | SHOULD | NFR-1304 | Font budget ambiguous | fixed | Weights/styles fixed; measured on `.next/static/media/*.woff2` |
| R-012 | 1 | SHOULD | NFR-1300/1301/1303 | Manual checks have no method / worst-case fixture | fixed | Console one-liners and how to reach worst cases |
| R-013 | 1 | SHOULD | NFR-1307 / VC-1345 | Browser matrix not verified | fixed | VC-1345 states NFR-1307 is claimed only for browsers checked |
| R-014 | 1 | COULD | NFR-1302 | Automated contrast check | fixed | VC-1350 |
| R-015 | 1 | SHOULD | FR-1355 / A5 | Pre-paint mechanism and hydration unspecified | fixed | Inline script + `suppressHydrationWarning` + toggle first render; VC-1351/1352 |
| R-016 | 1 | SHOULD | FR-1351 / A4 / BR-1304 | google vs local font, variables, CI network | fixed | `next/font/google` primary, `/local` fallback, CSS variable names |
| R-017 | 1 | SHOULD | FR-1360–1364 | Animation technique and queue interaction | fixed | See R-007; CSS keyframe from seat direction, no measuring |
| R-018 | 1 | SHOULD | FR-1302/1308 | CSS-only responsive, DOM identical | fixed | BR-1308 and VC-1348 |
| R-019 | 1 | SHOULD | FR-1302 / FR-1307 / VC-1300 | Where the human bar and bid bar live (felt vs hand region) | fixed | FR-1300 no longer lists bid bar; bar at felt bottom edge; VC-1300/1302 updated |
| R-020 | 1 | SHOULD | §6.2 seatSlots | Slot mapping for n=2..6 unspecified | fixed | Slot lists in FR-1302; VC-1303 |
| R-021 | 1 | SHOULD | FR-1365 / FR-1303 / FR-1360 | Acting ring vs `Turno` badge; human card origin | fixed | FR-1365 defined; human enters from below; VC-1347 |
| R-022 | 1 | SHOULD | FR-1320 / FR-1321 | All-illegal / no-bid-moves case | fixed | FR-1321: bar only when ≥ 1 legal bid; VC-1319 |
| R-023 | 1 | SHOULD | FR-1305, FR-1365, BR-1306 | No VC | fixed | VC-1346, VC-1347, VC-1348 |
| R-024 | 1 | SHOULD | FR-1301/1307/1334/1353 | VCs partly cover clauses | fixed | VC-1352, VC-1353, VC-1354 |
| R-025 | 1 | SHOULD | FR-1333 / tokens | No automated token check | fixed | VC-1349 |
| R-026 | 1 | COULD | VC-1311 | Spanish name `10 de oros` wrong (rank S = Sota) | fixed | Now `Sota de oros` |
| R-027 | 1 | COULD | §4 | Almost all priorities are M | deferred | Not a blocker |
| R-028 | 1 | COULD | FR-1303 | Avatar palette and rotation formula could be simpler | deferred | Plan decides |
| R-029 | 1 | COULD | VC-1344 | Automated end-to-end happy path | deferred | Spec 09 harness covers flow; visual stays manual |
| R-030 | 1 | COULD | §10 | Rationale for tri-state theme, localStorage vs cookie | deferred | Operator choices recorded in conversation |
| R-031 | 2 | MUST | BR-1309 vs VC-1307/VC-1328 | Native `<dialog>` Escape/focus return asserted in jsdom, no VC for BR-1309 | fixed | BR-1309: component restores focus on `close`; VC-1307/1328 assert showModal/close/focus; new VC-1355 (markup), VC-1356 (manual Escape/trap/focus) |
| R-032 | 2 | SHOULD | VC-1344 | NFR-1301 scoped only to 1280x800 4 seats x 13 cards | deferred | Delta pass; not a blocker |
| R-033 | 2 | SHOULD | FR-1351 vs A4 | FR-1351 mandates google; A4 allows local fallback | deferred | Delta pass; BR-1304 already allows both |
| R-034 | 2 | SHOULD | FR-1360 | Entry direction undefined for the <768 px rival grid | deferred | Delta pass; plan decides |
| R-035 | 2 | COULD | VC-1352 | Wording "with the slot's page loaded" | deferred | Delta pass |

Renumbered 2026-11-28: file renamed 11→13 and IDs moved from the 1100 range to 1300 (spec 11 `11-deploy-and-launch` already uses 11xx). No wording changed; verdict READY stands. All IDs in this ledger now use the 13xx numbers.

## Delta pass, 2026-11-28: face-card centre amendment (FR-1311, VC-1312, VC-1315)

Change: user request, face cards show no centre letter; one centred suit mark, rank only in corner indices. Verdict: READY (verified MUST: 0). Spec is 279 lines.

| ID | Pass | Sev | Location | Finding (one line) | Status | Resolution |
|----|------|-----|----------|--------------------|--------|------------|
| R-036 | 3 | SHOULD | FR-1311 / VC-1312 | "centre of the face" region not named (corner indices also hold suit marks) | deferred | Delta pass; implementation uses a dedicated centre element |
| R-037 | 3 | SHOULD | VC-1315 | Manual centring check names J/Q/K only, not S/C/R | deferred | Delta pass; manual check will cover S/C/R too |
| R-038 | 3 | COULD | VC-1315 | Breakpoints and bounding box for the 1 px tolerance implicit | deferred | Delta pass |
| R-039 | 3 | COULD | VC-1312 | "same centre structure as a number card" slightly circular | deferred | Delta pass |
