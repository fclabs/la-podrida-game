# DECISIONS (append-only)

## D-001: Cross-suit strength when leading  (Iteration 1)
**Context**: §7.2 orders trump > led suit > other suits, but when leading there is no led suit, so the strongest/weakest of mixed suits is ambiguous.
**Decision**: Strength = tier (trump 2, led suit 1, other 0) × 100 + rank value; when leading the led tier is empty, so non-trump suits compare by rank value; ties go to the first legal move.
**Rejected**: Per-suit tie rules, or a suit order tiebreak (adds unspecified behavior).
**Consequences**: Leading in win mode plays the highest trump, else the highest rank of any suit; lose mode plays the lowest rank of any suit unless only trumps remain. Frozen by BR-1501.

## D-002: Bid detection and cardsDealt  (Iteration 1)
**Context**: The strategies must tell bid from play and know `cardsDealt` from a `PlayerView`.
**Decision**: Bid iff `moves[0].move.type === 'bid'`; `cardsDealt = view.yourHand.length` (the full hand at bid time); the unsupported-deck check runs on `yourHand` for every decision.
**Rejected**: Using `view.phase` (the moves already carry it); reading `handPlan[handIndex]`.
**Consequences**: Iteration 3's `bidFeatures` should also use hand length as `cards_dealt` for consistency.

## D-003: Game invariants in the 1,000-game test  (Iteration 1)
**Context**: Per-move `checkInvariants` made the 1,000-game test cost about 47 s.
**Decision**: The test runs the card-conservation ledger on every move (`tests/sim/ledger`) and `checkInvariants` on the final state; `applyMove` already rejects illegal moves.
**Rejected**: Per-move invariants (slower, no added coverage of conservation).
**Consequences**: Test takes about 40 s, inside the 120 s timeout.

## D-004: Version refusal reads only the two version fields  (Iteration 2)
**Context**: FR-1514 must refuse an older manifest before changing anything, but an older manifest lacks `params.record` and fails the strict Zod parse.
**Decision**: `staleVersionMessage` (manifest.ts) parses the JSON loosely, reads `schema_version`/`generator_version`, and `run` (in `openRun`, before the param comparison) and `validate` (first) print the FR-1514 line when either is lower than the build. It replaces spec 14's `validate` generator-version message for lower versions; a higher version still reaches the old checks.
**Rejected**: Making `record` optional in the manifest schema (hides stale manifests).
**Consequences**: The two spec-14 tests pinning the old messages were updated to the new line.

## D-005: Bids-mode recorder keeps `PendingDecisionRow` and omits hidden columns at runtime  (Iteration 2)
**Context**: `--record bids` rows have no `hidden_*` columns, but tests and `labels.ts` type rows with them.
**Decision**: The recorder skips play decisions and does not compute `hidden_*` in `bids` mode (one documented cast of the empty hidden part); `step` stays the index among all decisions. `validate` parses with `BidDecisionRowSchema` (strict, no hidden keys), so a wrong row fails check 3. `GameTables.decisions` keeps its type.
**Rejected**: A union row type (breaks every existing test that reads `hidden_hands`).
**Consequences**: Check 3 and the replay in `bids` mode count and compare bid moves only.
