# CONTEXT: card-play v2 (`plan-play-v2`)

## Current state
After Iteration 6. Done: everything of Iteration 5 (artifact directory; `rollout-v2` seat rule; importance weights and resampling; registered `plan-play-v2`; ablation options; `eval-plays` pair/ablation flags and ESS; optimized loops; FROZEN `ROLLOUT_WORK_V2 = 600`, `EPS = 0.15`, `POOL_FACTOR = 4`) plus the gate. **GATE NOT MET** (FR-1906): `gate: not met (FR-1906; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]`, prefix `eval-plays`, 1,000 games per count, wall time 59m40s. `plan-play-v2` is registered but NOT seated: `src/service/game-service.ts` still seats `tree-bid-v3+plan-play-v1` (BR-1908), `src` and tests untouched in Iteration 6. `plan-play-v1`, `to-bid-v1` and their goldens untouched.

Gate numbers (v2 vs v1, made-bid diff / points diff 95% CI / v2 decision ms p50/p95): 3p -1.8 pp [-2.1,-1.5] / -6.4 [-7.5,-5.3] / 0.46/1.68; 4p -2.1 pp [-2.4,-1.8] / -5.7 [-6.5,-4.9] / 0.45/1.45; 5p -2.0 pp [-2.3,-1.7] / -4.2 [-4.8,-3.6] / 0.47/1.37; 6p -1.5 pp [-1.7,-1.2] / -2.5 [-2.9,-2.1] / 0.49/1.33. Mean ESS 13.8.
Ablations (prefix `ablate-plays`, 1,000 games, v2 variant vs v1, points diff): `weights` (no weighting) 3p +2.1 [+1.1,+3.0], 4p +0.9 [+0.1,+1.6], 5p +0.4 [-0.1,+0.9], 6p -0.1 [-0.4,+0.2]; `rules` (to-bid rule, still weighted) 3p -9.2, 4p -6.5, 5p -3.8, 6p -2.9 (ESS 14.0). Reading: the importance weighting is what hurts; rollout-v2 alone is neutral-to-slightly-better than v1. Any fix is a `plan-play-v3` decision (BR-1905), not made here.
Not started: docs (7), which would document a negative result: do not run it without operator confirmation. Evidence: `evaluation/README.md`, `eval-plays-gate.txt`, `ablate-rules.txt`, `ablate-weights.txt`, `cost.md`, `bench-decision-ms.txt`.

## File map
- `src/players/policies/to-bid.ts`: `cardStrength`, `chooseToBidCard`, `toBidPolicy` (v1, frozen).
- `src/players/policies/plan-play.ts`: `ROLLOUT_WORK = 600`, `rolloutBudget`, `scoreCandidatesWith`, `scoreCandidates`, `planPlayPolicy` (v1, frozen). Rollout: each candidate on K shared deals, all seats follow the rule.
- `src/players/policies/rollout-v2.ts` (it. 1, extended it. 5): `RolloutV2Context`, `isMaster`, `chooseRolloutV2Card` (unchanged, the pure reference rule) plus the fast equivalent on card indices: `buildFastTables`, `fastIndexOf`, `FastChooser` (class: `legalInto`, `choose`, modes `'v2'|'to-bid'`; legal cards inline, `knowledge.legalPlays` only for a follower with both beating and non-beating led-suit cards).
- `tests/unit/players/rollout-v2.test.ts` (new, it. 1).
- `src/players/tracking/weights.ts` (it. 2, it. 5): `EPS`, `POOL_FACTOR`, `logWeight` (default rule goes through the fast weigher; custom rule through `logWeightGeneric`), `makeWeigher(view, knowledge, eps, rule?)` (per-decision prepared, `rule` undefined | `'to-bid'` | function), `logWeightGeneric` (the straightforward original), `resample`; re-exported from `tracking/index.ts`. Test: `tests/unit/players/weights.test.ts`.
- `src/players/policies/plan-play-v2.ts` (new, it. 3): see "Public interfaces". Registered in `PLAY_POLICIES` (`PLAY_POLICY_NAMES` = `['to-bid-v1','plan-play-v1','plan-play-v2']`).
- `tests/unit/support/reference-rollout.ts` (it. 3): `rolloutReference(view, knowledge, deals, candidateCards) -> number[]`, the independent oracle (rebuilds the played-id set per choice; the deciding seat's first card is the candidate). Tests: `tests/unit/players/plan-play-v2.test.ts`.
- v2 goldens (it. 3): `tests/unit/players/plan-play-v2-golden.test.ts`, `tests/unit/support/plan-play-v2-golden.ts` (`recordGoldenV2`, `replayGoldenV2`; reuses `knowledgeFor`/`GoldenDecision` from the v1 support file), fixture `tests/fixtures/plan-play-v2-golden.json` (50 decisions, stores `rolloutWorkV2`; regenerate with `UPDATE_GOLDEN_V2=1 pnpm vitest run tests/unit/players/plan-play-v2-golden.test.ts`, also auto-created when missing). Any change to `ROLLOUT_WORK_V2` (Iteration 5) or to the policy requires regenerating it (plan-play-v2 is not released yet).
- `src/players/tracking/{track,sample,index}.ts`: `track(view, knowledge)` -> `Tracker.sample(rng): Deal` (`{hands: Map<seat, Card[]>, stock, relaxed}`).
- `src/players/registry.ts`: `PLAY_POLICIES` Map, `PLAY_POLICY_NAMES`, `getPlayPolicy`, composite `<bid>+<play>`.
- `scripts/eval-plays.ts` (+ `tests/unit/scripts/eval-plays.test.ts`; it. 4 added `--baseline/--candidate/--ablate`, `PairOptions`, `essLine`); `src/service/game-service.ts` seats `tree-bid-v3+plan-play-v1` for `argentina-fidepo` (~line 190), pinned by `tests/unit/service/seat-strategy.test.ts`; registry names pinned by `tests/unit/players/registry.test.ts`; v1 goldens in `tests/unit/players/plan-play-golden.test.ts` and `tests/unit/support/plan-play-golden.ts`.

## Public interfaces
```ts
// src/players/policies/rollout-v2.ts
export interface RolloutV2Context {
  readonly legal: readonly Card[];      // legal cards, legal-move order, non-empty
  readonly hand: readonly Card[];       // the seat's full hand
  readonly trickPlays: readonly TrickPlay[];
  readonly trumpSuit: string | null;
  readonly deck: DeckDefinition;
  readonly bid: number;
  readonly tricksWon: number;
  readonly playedIds: ReadonlySet<string>; // cardId of every card played so far incl. current trick
  readonly deckCards: readonly Card[];     // buildDeck(deck, players), deck order
}
export function isMaster(card: Card, hand: readonly Card[], playedIds: ReadonlySet<string>,
  deckCards: readonly Card[], deck: DeckDefinition): boolean;
export function chooseRolloutV2Card(ctx: RolloutV2Context): Card;
```
- Callers build `playedIds` (real history + rollout plays so far) and `deckCards` (`buildDeck(deck, players)`); the function reads nothing else (BR-1904). It does not know the stock/face-up trump: those count as unplayed (conservative).
- Tie order for R2 suits with equal hand counts: first in `deckCards` suit order (D-001); strength ties: first in `legal`.
```ts
// src/players/tracking/weights.ts (also exported from src/players/tracking)
export const EPS = 0.15;        // opponent-model noise
export const POOL_FACTOR = 4;   // M = POOL_FACTOR * K proposals
export function logWeight(deal: Deal, view: PlayerView, knowledge: PlayKnowledge, eps: number,
  rule?: (ctx: RolloutV2Context /* from rollout-v2 */) => Card /* default chooseRolloutV2Card (it. 4) */): number;
export function resample(proposals: readonly Deal[], logWeights: readonly number[], k: number, rng: Rng): { deals: Deal[]; ess: number };
```
- `logWeight` (spec 19 §7.2): sum of `ln((1-eps)[card==c*] + eps/|legal|)` over every opponent play in `knowledge.playedTricks` then `view.currentTrick` (current trick index = `playedTricks.length`; plays of `view.you` skipped). It NEEDS `knowledge.playedTricks` (null is treated as no completed tricks, so the caller must handle null history first), `view.currentTrick`, `view.seats[].bid` (null -> 0). `Deal.hands` is each opponent's CURRENT full hand; the hand at an earlier play is rebuilt by adding back that seat's cards from that trick on. Reads no rng; returns 0 when there are no observed opponent plays.
- `resample`: weights `exp(logw - max)` normalized; exactly ONE `rng.int(0, 2**30 - 1)` call (u = int / 2**30); point i = (u+i)/k; first proposal (generation order) with cumulative weight >= point, clamped to the last index; returns the k deals in point order (same object references, duplicates allowed) and `ess = (sum w)^2 / sum w^2` on the normalized pool (1..proposals.length), to be printed by the policy/eval later. Caller: draw `M = POOL_FACTOR*K` with `tracker.sample`, `logWeight` each, `resample(pool, lw, K, rng)`.
```ts
// src/players/policies/plan-play-v2.ts
export const ROLLOUT_WORK_V2 = 600;                    // frozen (it. 5)
export function rolloutBudgetV2(legal: number, remaining: number): number;
export interface CandidateScores { scores: { move: LegalMove; mean: number }[]; samples: Deal[] }
export interface RolloutV2Context { me; players; bids; tricksSoFar; deckCards; playedIds: ReadonlySet<string> }
export type RolloutV2Fn = (view, knowledge, deals, candidates: readonly Card[], ctx: RolloutV2Context) => number[]; // means per candidate
export const rolloutV2Straight: RolloutV2Fn;           // the straightforward loop
export type SeatRule = (ctx: /* rollout-v2 RolloutV2Context */) => Card;
export function makeRolloutStraight(rule: SeatRule): RolloutV2Fn;  // rolloutV2Straight = makeRolloutStraight(chooseRolloutV2Card)
export interface PlanPlayV2Options { rules?: 'v2' | 'to-bid'; weights?: boolean; onEss?: (ess: number) => void }
export function scoreCandidatesWith(view, moves, rng, knowledge, rollout: RolloutV2Fn,
  options?: { rule?: SeatRule; weights?: boolean; onEss?: (ess: number) => void }): CandidateScores;
export function createPlanPlayV2Policy(options?: PlanPlayV2Options): PlayPolicy; // name 'plan-play-v2', NOT registered
export function scoreCandidates(view, moves, rng, knowledge): CandidateScores; // = scoreCandidatesWith(..., rolloutV2Fast)
export function makeRolloutFast(mode: 'v2' | 'to-bid'): RolloutV2Fn;   // it. 5: optimized loop, mode = built-in seat rule
export const rolloutV2Fast: RolloutV2Fn;                // makeRolloutFast('v2'), what the policy uses
export const toBidRule: SeatRule;                       // exported oracle rule for the to-bid mode
export const planPlayV2Policy: PlayPolicy;             // name 'plan-play-v2', the registered full policy
```
- Flow in `scoreCandidatesWith`: K from budget; `track`; M = POOL_FACTOR*K `tracker.sample`; `logWeight` each; one `resample` int; build `RolloutV2Context` (bids, tricksSoFar from `view.seats`, `deckCards`, `playedIds` of history + current trick); call `rollout(...)`. The registered policy passes `rolloutV2Fast` (it. 5), pinned to `rolloutReference` on 2,000 states; `rolloutV2Straight` stays as the straightforward loop. The weights come from `makeWeigher(view, knowledge, EPS, rule)` (bit-identical to `logWeight`).
- `createPlanPlayV2Policy` (it. 4): `rules: 'to-bid'` swaps the rule in rollouts (`makeRolloutFast('to-bid')`, equal to `makeRolloutStraight(toBidRule)`) AND in the weigher (`'to-bid'`); `weights: false` draws exactly K `tracker.sample` calls (no pool, no `logWeight`, no `resample`, no resampling int, no `onEss`); `onEss(ess)` is called once per weighted decision with the `ess` `resample` returns (not called for a single legal move, null history, or `weights: false`). No options = identical decisions to `planPlayV2Policy`. The seat rule is a mode (`'v2'|'to-bid'`) of the fast loop; `makeRolloutStraight(rule)` stays injectable for any rule.
- `eval-plays` CLI grammar (it. 4): `pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players 3..6] [--games g] [--seed-prefix p] [--bid <strategy>] [--baseline <play policy>] [--candidate <play policy>] [--ablate rules|weights]`. Defaults: baseline `to-bid-v1`, candidate `plan-play-v1` (output then identical to spec 17). Both names checked with `getPlayPolicy` -> `eval-plays: unknown play policy <name>`; `--ablate` must be `rules|weights` and the candidate must be `plan-play-v2` -> `eval-plays: --ablate must be rules or weights and needs --candidate plan-play-v2` (stderr, exit 1, before any game). Composites `<bid>+<baseline>` / `<bid>+<candidate>`; Spain uses `random` as the bid part.
- Gate lines (it. 4), each with ` [bid: <name>]` appended when `--bid` is not `tree-bid-v1`: default pair `gate: met (FR-1751)` / `gate: not met (FR-1751; failing: 3p, …)` plus the `FR-1753 …` line (default pair only; D-006); any other pair `gate: met (FR-1906)` / `gate: not met (FR-1906; failing: …)`; `gate: not evaluated (partial run)` when not all of 3,4,5,6 ran for argentina-fidepo; with `--ablate` only `gate: not evaluated (ablation)`. Criterion: every count has points-diff lower end > 0 and made-bid point estimate >= 0.
- ESS line (it. 4): whenever the candidate is `plan-play-v2` (gate run or `--ablate`) the last output line is `ess: <mean to 1 decimal>` (mean over every weighted decision of the candidate, all cells and presets, collected through `onEss` by building the candidate with `createPlanPlayV2Policy`), `ess: n/a` for `--ablate weights` (and when no weighted decision happened). With ablation the cell header line gets a trailing `  ablate: <rules|weights>`. The ablated candidate keeps the composite label `<bid>+plan-play-v2`. The gate line precedes the ess line; the gate line is NOT the last line for a `plan-play-v2` candidate.
- Commands (it. 6 runs them; prefixes must all differ): gate (default prefix `eval-plays`, use for nothing else): `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2 --games 1000`; tuning: same with `--seed-prefix tune-plays`; ablations: `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2 --ablate rules|weights --seed-prefix ablate-plays --games 1000` (or 300).
- Also: `PlayKnowledge` (`src/domain/types.ts`): `playedTricks | null`, `deck`, `trumpSuit`, `rules`, `legalPlays(cards, trickPlays)`, `trickWinner(plays)`, `points(bid, tricks)`. `Rng` = `int(min,max)` inclusive + `shuffle`. `buildDeck`, `cardId` in `src/domain/{decks,cards}.ts`.

## Conventions & invariants
- Never edit frozen specs, `to-bid.ts`, `plan-play.ts`, v1 goldens. No new npm `dependencies`. Node 24, pnpm 10 (local node is v26, only a warning).
- Card ids: rank token + suit letter (`AD`, `10S`). French-52 suits S,H,D,C.
- Prettier is enforced by `pnpm lint`; run `npx prettier --write <files>`.
- Tests: vitest under `tests/unit/**`, `@/` alias to repo root.

## Commands
`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:sim`, `pnpm simulate --players 5 --games 1000 --strategy <name>`, `pnpm eval-plays …` (`DEFAULT_BID = 'tree-bid-v1'`, `DEFAULT_SEED_PREFIX = 'eval-plays'`, player counts 3..6; verdict lines `gate: met (FR-1751)` / `gate: not met (FR-1751; failing: …)` / `gate: not evaluated (partial run)` with ` [bid: <name>]` suffix for non-default bid), `pnpm bench-moves`. Focused: `pnpm vitest run tests/unit/players/rollout-v2.test.ts`.

## Known gaps
- Constants are frozen; changing `ROLLOUT_WORK_V2`, `EPS` or `POOL_FACTOR` is `plan-play-v3` after the gate (BR-1905) and breaks the tests that pin 600 (`plan-play-v2.test.ts`: `ROLLOUT_WORK_V2 === ROLLOUT_WORK` precondition for the `rules: 'to-bid', weights: false` == `plan-play-v1` equivalence, and K_v2 >= K_v1) and the golden.
- The ESS line only covers the candidate arm. The simulate cost is dominated by the tracker's sampling (4K proposals per decision; `sample.ts`/`rng.ts` untouched here): a cheaper sampler is the next lever if more rollout work is ever wanted.
- Gate already run (Iteration 6, not met); do not rerun it for a different result. Command was: `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2 --games 1000` (default prefix `eval-plays`, players 3,4,5,6). Measured: the 6-player cell, both arms (both are rollout policies), 1,000 games: 508 s; 3-5 players are cheaper, so the four counts take at most about 4 x 508 s = 34 min (est. 25-35 min), far under the 8 h of NFR-1903 (omitting `--preset` also runs spain-ludoteka, about double). Ablations (`--ablate rules|weights --seed-prefix ablate-plays`, 300-1,000 games) cost about the same per cell.
- Evidence files: `evaluation/cost.md`, `evaluation/bench-decision-ms.txt`.
