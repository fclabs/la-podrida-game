# DECISIONS (append-only)

## D-001: Appended trick copies its plays  (Iteration 1)
**Context**: FR-1700 requires `playedTricks` elements with the same shape as `lastTrick`, set in the same step.
**Decision**: `playedTricks` gets `{ winner, plays: structuredClone(plays) }`; `lastTrick` keeps the original `plays` array.
**Rejected**: Sharing one `plays` array (an aliasing hazard if a later step mutates either).
**Consequences**: Values are deeply equal; identity differs.

## D-002: Round-trip means same content  (Iteration 1)
**Context**: VC-1771 asks a pre-spec game to round-trip unchanged through load/save; `GameStateSchema.parse` re-orders keys (`lastTrick` before `toAct`).
**Decision**: The test compares parsed JSON content and asserts the field stays absent; it does not compare bytes.
**Rejected**: Byte comparison (fails on harmless key order).
**Consequences**: Later stores of a loaded legacy game may differ from the original text in key order only.
