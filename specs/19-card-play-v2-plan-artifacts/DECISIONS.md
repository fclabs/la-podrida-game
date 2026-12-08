# Decisions: card-play v2

## D-001: Suit tie order for R2 (rollout-v2)
- Context: spec 19 §7.1 says ties between non-trump master suits with equal hand counts go to "the suit that comes first in `knowledge.deck`'s suit order". `chooseRolloutV2Card` has no `knowledge`; it receives `deckCards` (the dealt deck) instead.
- Decision: ties go to the suit that appears first in `deckCards` (buildDeck order = `deck.suits` order). Equivalent to the spec for a deck built by `buildDeck`.
- Rejected: adding `deck.suits` order via the `deck` field only (identical result, but the plan fixed `deckCards`); random tie-break (breaks determinism, NFR-1904).
- Consequences: callers must pass `deckCards` in deck order; french-52 tie order is S, H, D, C.

## D-002: R1/R2 candidates are restricted to `legal`
- Context: when leading, every hand card is legal, but the function accepts an arbitrary `legal` list.
- Decision: masters and R1 candidates are drawn from `legal`; suit sizes are counted over the full `hand` (spec: "all cards, legal or not"). Strength ties go to the first card in `legal` order.
- Rejected: choosing masters from `hand` (could return an illegal card).
- Consequences: none for real leads (legal == hand).

## D-003: Weighting a null history, and the >= 100 plays fixture
- Context: `logWeight` needs `knowledge.playedTricks`, which can be `null` (legacy hand); a real 6-player french-52 hand has at most 8 tricks (~35-40 opponent plays), so VC-1904's "at least 100 observed plays" cannot come from a real hand.
- Decision: `logWeight` treats a `null` history as no completed tricks (the policy must return the `to-bid-v1` choice before calling it, per VC-1906). The VC-1904 fixture is synthetic (24 tricks x 6 seats cycling the deck, stub `legalPlays`) and a separate test runs real recorded decisions.
- Rejected: throwing on null (adds an error path the policy never reaches); capping VC-1904 at a real hand (cannot reach 100).
- Consequences: none for it. 3.

## D-004: Update the two PLAY_POLICY_NAMES pins when registering plan-play-v2
- Context: Iteration 3 must register `plan-play-v2` before any gate, but `tests/unit/players/to-bid-composition.test.ts:93` and `tests/unit/players/plan-play.test.ts:467` pinned `PLAY_POLICY_NAMES` to `['to-bid-v1','plan-play-v1']`, while the plan said to-bid-composition must pass unchanged. `registry.test.ts` did not pin it.
- Decision (approved by the user via the orchestrator): change only those two name-list assertions to `['to-bid-v1','plan-play-v1','plan-play-v2']`; add a v2 assertion to `registry.test.ts`. v1 golden files untouched. No datagen/eval test pinned the name list.
- Consequences: future new play policies update these pins too.

## D-005: v2 golden fixture self-creates and stores `rolloutWorkV2`
- Decision: `tests/fixtures/plan-play-v2-golden.json` is recorded with the provisional `ROLLOUT_WORK_V2 = 600`; the test fails if the stored constant differs from the source. Iteration 5 must regenerate it (`UPDATE_GOLDEN_V2=1`) after fixing the final constant, before the policy is released (BR-1901).

## D-006: FR-1753 line only for the default pair; ESS also in a plain v2 run
- Context: FR-1753 is a spec 17 criterion about `plan-play-v1` vs `to-bid-v1` (5-player made-bid +1.5 pp). It means nothing for other pairs.
- Decision: the `FR-1753` line is printed only for the default pair (`to-bid-v1` vs `plan-play-v1`); other pairs print only the gate line (`FR-1906`). `ess:` is printed whenever the candidate is `plan-play-v2` (gate run too, per FR-1908 "for the full candidate"), after the gate line; `n/a` for `--ablate weights`.
- Rejected: printing FR-1753 for every pair (wrong criterion); printing `ess:` only under `--ablate`.
- Consequences: the gate output's last line is `ess: …`, not the gate line.

## D-007: `logWeight` gets an optional rule parameter (approved amendment)
- Decision: `logWeight(deal, view, knowledge, eps, rule = chooseRolloutV2Card)`; default results bit-identical, `weights.test.ts` unchanged. The `rules` ablation passes a `to-bid-v1` rule. `scoreCandidatesWith` gained a trailing optional `options` argument; `createPlanPlayV2Policy` builds the policy.
- Consequences: ablated policies are never registered; `plan-play-v2` in `eval-plays` is always built through `createPlanPlayV2Policy` (same decisions as the registered object, verified by a test).

## D-008: Frozen constants and how they were measured (Iteration 5)
- Decision: `ROLLOUT_WORK_V2 = 600`, `EPS = 0.15`, `POOL_FACTOR = 4`, unchanged from the provisional values (no tuning, no tuning prefix used). Measured with `pnpm simulate --players 5 --games 1000 --strategy <name>`, median of 3, sequential runs on one machine, weighting included: `tree-bid-v1` 59.1 s, `tree-bid-v1+plan-play-v2` 336.2 s, ratio 5.69 (limit 6.0); `plan-play-v1` once: 322.2 s (5.45). 6-player decision time p95 1.32 ms (limit 5). Details: `evaluation/cost.md`, `evaluation/bench-decision-ms.txt`.
- Why not 700: at +0.4 ratio per +100 work (spec 17 measurements) v2 would be about 6.1. K_v2 >= K_v1 in every cell, so FR-1911 holds with no cells to list.
- Rejected: reducing `POOL_FACTOR` or dropping the weighting (not needed: the ratio fits).
- Consequences: the v2 golden is unchanged (the optimization is bit-identical, so decisions did not move); the gate run is the next step.

## D-009: Fast paths are exact; the legal-card logic is inlined with an engine fallback
- Context: `knowledge.legalPlays` rebuilds a `HandState` on every call (the hot spot), but `PlayKnowledge.rules` does not expose `mustBeatLedSuit`/`beatNotRequiredAfterTrumped`.
- Decision: the fast loop computes legal cards inline when the answer does not depend on those flags (empty trick; one led-suit card; none or all led-suit cards beating; void cases, which use exposed flags) and calls `knowledge.legalPlays` otherwise. `makeWeigher` and `makeRolloutFast` are bit-identical to `logWeightGeneric` / `rolloutReference` / `makeRolloutStraight(toBidRule)`; pinned by tests on 2,000 / 600 recorded states of both presets.
- Rejected: editing `ai-loop.ts` to expose the flags (out of scope); caching `legalPlays` results.
