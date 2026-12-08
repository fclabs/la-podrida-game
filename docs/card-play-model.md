# La Podrida — The Card-Play Model

> Status: shipped · Scope: how the AI chooses which card to play, how to run and read its evaluation, why it is built the way it is, and what it cannot do. The bidding side is in [`bid-model.md`](./bid-model.md); the project-wide guide is [`development.md`](./development.md) (§12 players and simulation, §22 bid pipeline).

## 1. What the AI does

Before this work, the AI's cards were chosen by a fixed rule ("play to the bid": win tricks while you have fewer than you bid, lose them once you have as many). The rule looks only at the cards in the AI's hand and on the table. It never counts what has been played, so it cannot tell that the ace it fears is already gone.

The AI now has a second card-play policy, **`plan-play-v1`**. It remembers every trick of the hand, works out which cards the other seats can still hold, and asks: "for each card I could play, how many tricks do I end up with if the rest of the hand plays out?" It answers by playing the rest of the hand out many times on imagined deals that are consistent with everything it has seen, and picks the card whose imagined hands score best.

Three things were added to make that possible, and each is useful on its own:

- the engine records every completed trick of the hand (`HandState.playedTricks`);
- AI strategies can receive a `PlayKnowledge` object with the history and the rule helpers they need (`ctx.knowledge`);
- a **card tracker** and **deal sampler** in `src/players/tracking/` turn the history into "which cards are unseen, who cannot hold which suit" and draw random deals that respect it.

In new `argentina-fidepo` games the AI seats play **`tree-bid-v3+plan-play-v1`**: the bid-value model `tree-bid-v3` from [`bid-model.md`](./bid-model.md) §8 (retrained on data played with `plan-play-v1`), then rollout card play. The other presets keep `random`.

### 1.1 Strategy names

A strategy name is either a plain name (`random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`, `tree-bid-v1-explore`, `tree-bid-v2`, `tree-bid-v2-explore`, `tree-bid-v3`, `tree-bid-v3-explore`, `tree-bid-v4`) or a **composite** `<bid>+<play>`: the part before the `+` chooses bids, the part after chooses cards.

| Part | Names | Notes |
|---|---|---|
| Bid part | any plain strategy name | A plain strategy used as a bid part also supplies the bid only; its own card play is ignored. |
| Play part | `to-bid-v1`, `plan-play-v1` | `to-bid-v1` is the old play-to-the-bid rule as a stand-alone policy. `plan-play-v1` is the rollout policy. |

Examples: `tree-bid-v3+plan-play-v1` (the shipped default for `argentina-fidepo`), `tree-bid-v1+to-bid-v1` (the baseline it is measured against), `random+plan-play-v1` (usable in any preset, since the random bid works with every deck). An unknown part, an empty part or more than one `+` makes the registry throw `UnknownStrategyError` with the full name. Composites are for `pnpm simulate` and `pnpm eval-plays`, and for seats stored in a game; `pnpm generate-data --strategies` still accepts plain names only.

A released strategy name never changes behaviour. A better card player is a new name (`plan-play-v2`), not an edit of `plan-play-v1`.

## 2. Try it

All commands run from the repository root and need only `pnpm install --frozen-lockfile`.

### 2.1 Play a batch of games with a strategy

```sh
pnpm simulate --games 5 --strategy tree-bid-v1+plan-play-v1
pnpm simulate --games 5 --strategy random+plan-play-v1 --preset spain-ludoteka
```

`--strategy` takes a plain or composite name and sets it on every seat. Without it every seat is `random`, as before. The first command prints:

```
preset: argentina-fidepo  players: 3  games: 5  hands/game: 35
average total per seat: 0: 264.2  1: 277.8  2: 293.0
made-bid rate: 48.8%
duration: 3.6 s
```

An unknown name prints one stderr line (`simulate: Unknown AI strategy "nope" (known: ...)`) and exits 1 with nothing on stdout. The other flags are in [`development.md`](./development.md) §12.4.

Rollout play is slower than the other strategies: five 3-player games take about 4 s with `tree-bid-v1+plan-play-v1` against about 0.5 s with `random`. A 1,000-game, 5-player run takes about 5.4 times as long as the same run with `tree-bid-v1` (see §4.3).

### 2.2 Measure a play policy: `pnpm eval-plays`

```sh
pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players 3..6] [--games <g>] [--seed-prefix <p>]
```

For each (preset, player count) it plays the same `g` seeded games twice, with every seat set to one composite and then the other, and prints a table. Defaults: both presets, 3 to 6 players, 1,000 games, seed prefix `eval-plays`. A quick check:

```sh
pnpm eval-plays --players 3 --games 20 --seed-prefix doc
```

```
preset: argentina-fidepo  players: 3  games: 20  baseline: tree-bid-v1+to-bid-v1
composite                 made-bid   pts/seat/game   made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95
tree-bid-v1+to-bid-v1     43.7 %     260.7           —                         —                         0.00 / 0.00
tree-bid-v1+plan-play-v1  48.8 %     278.5           +5.1 pp [+3.3, +6.9]      +17.8 [+11.4, +24.3]      0.46 / 2.24

preset: spain-ludoteka  players: 3  games: 20  baseline: random+to-bid-v1
composite                 made-bid   pts/seat/game   made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95
random+to-bid-v1          21.5 %     -165.4          —                         —                         0.00 / 0.00
random+plan-play-v1       23.5 %     -136.8          +2.0 pp [-0.3, +4.3]      +28.6 [+8.9, +48.3]       0.38 / 1.17

gate: not evaluated (partial run)
```

How to read it:

- **Composites compared.** `argentina-fidepo` compares `tree-bid-v1+plan-play-v1` with `tree-bid-v1+to-bid-v1`; `spain-ludoteka` (Spanish 40-card deck, where the bid tree does not apply) compares `random+plan-play-v1` with `random+to-bid-v1`. In both, only the card play differs, so the difference is the value of the card-play policy.
- **made-bid** is the share of seat-hands in which the seat took exactly the tricks it bid. **pts/seat/game** is the average final score per seat. Points are the objective; made-bid is the easier-to-read companion.
- **The `diff` columns are paired.** For every seeded game, the metric of the composite minus the metric of the baseline on the same deals; the table shows the mean of those differences and a 95 % interval (mean ± 1.96 × sample standard deviation / √games). The baseline row shows `—`. An interval that includes 0 means "not distinguishable from no change at this many games" (the Spain row above, with 20 games).
- **decision ms** is the p50 and p95 wall time of one `choose` call of the play policy, single-legal-move calls included, which is why p50 can read `0.00` for the baseline and for Spain. It is the only column that varies between runs.
- **The gate.** After the last table, `gate:` says `met` when, in every one of the four `argentina-fidepo` player counts, the lower end of the points interval is above 0 and the made-bid difference is not negative. It says `not met (... failing: 3p, ...)` with the failing counts otherwise, and `not evaluated (partial run)` when you did not run all four counts. Spain is reported and never affects the gate. A second line reports whether the 5-player made-bid improvement is at least +1.5 percentage points.
- **Output and exit codes.** Each cell's block is printed when it finishes. Invalid flags print one `eval-plays: ...` line to stderr and exit 1 with nothing on stdout. Two runs with the same flags print the same tables except the `decision ms` column; the timing column is last, so `sed -E 's/[0-9]+\.[0-9][0-9] \/ [0-9]+\.[0-9][0-9]$/T/'` masks it for diffing.
- **Time.** The defaults (8 cells x 1,000 games) take about 50 minutes on a 10-core laptop; one cell of 100 games takes 1 to 4 minutes. Cells run one after another.

## 3. How it works

### 3.1 Recording the hand: `HandState.playedTricks`

`HandState` gains an optional `playedTricks: { winner, plays }[]`, one element per completed trick in play order, with the same shape as `lastTrick`. The engine dealing a hand sets it to `[]`; completing a trick appends in the same step that sets `lastTrick` (the plays are copied, so the two do not alias). The last trick of a hand is appended to the old hand, which the next deal replaces in the same move, so no observer ever sees a finished hand's full history.

**Games stored before this change have no field.** The engine leaves it absent for the rest of such a hand (a record that starts mid-hand would be incomplete and misleading), and the next hand, dealt by the engine, starts recording again. Absent history is why a policy must always be able to fall back (§3.5). The field is never copied into player views, so API responses are unchanged.

### 3.2 The knowledge channel: `PlayKnowledge`

A strategy sees only the player's view, which does not contain the history of the hand and does not carry the rule helpers a simulation needs. Instead of giving strategies the game state (the purity rule of the `players` layer forbids it, and it would expose hidden hands), `runAiLoop` builds a `PlayKnowledge` for every AI decision and `createAiPlayer` passes it as the fourth argument of `AIStrategy.choose(view, moves, rng, knowledge?)`. Human seats get none. Existing strategies ignore it.

`PlayKnowledge` holds:

| Field | Meaning |
|---|---|
| `playedTricks` | A copy of the hand's completed tricks, or `null` for a hand stored without the record. |
| `deck`, `trumpSuit` | The deck definition and the trump suit of the hand (`null` for no trump). |
| `rules` | `mustFollowSuit`, `mustTrumpWhenVoid`, `mustOvertrump`, `whenCannotOvertrump`. |
| `legalPlays(cards, trickPlays)` | Which of `cards` may be played on a trick with `trickPlays`. |
| `trickWinner(plays)` | The seat that wins a completed trick. |
| `points(bid, tricks)` | The score of a hand with that bid and number of tricks, under the preset's scoring. |

**Why the engine functions are injected.** The layer rule says `src/players` imports only `src/domain`. A rollout needs the exact legality, trick-winning and scoring rules, and re-implementing them in `players` would create a second copy that can drift from the engine. So the service layer, which may import the engine and the score engine, wraps them as plain functions and hands them over. `legalPlays` is built over a one-seat synthetic hand made from its arguments, so the closure never holds anyone's real hand. A test confirms that every card in the serialised knowledge comes from the played tricks, so no hand is in it.

### 3.3 The tracker and the sampler (`src/players/tracking/`)

`track(view, knowledge)` reconstructs what the deciding seat can know:

- **`unseen`**: every deck card that is not in the seat's own hand, on the table, in a completed trick, or the dealer's face-up trump card.
- **`known`**: cards a seat is known to hold (only the dealer's trump card, which the whole table saw dealt to the dealer).
- **`hidden`** and **`stock`**: how many unseen cards each other seat still holds, and how many are left in the undealt stock.
- **`voids`**: for each other seat, suits it cannot hold. A seat that played off the led suit when the rules force following suit is void in the led suit. A seat that did not play trump when it had to (void and the rules require trumping) holds no trump.

`sample(rng)` draws a deal consistent with all of this: each other seat's known cards first, then cards drawn from `unseen` that satisfy its void constraints, the rest to the stock. It makes up to 50 constrained attempts; if all fail it returns an unconstrained deal marked `relaxed`. Measured over 2,000 recorded mid-hand views x 50 samples, the relaxed fallback happened 1 time in 100,000 (0.001 %). With rules that do not force following suit, no void is inferred, because an off-suit play then proves nothing.

### 3.4 Rollouts: `plan-play-v1`

`plan-play-v1` is Monte-Carlo planning ("rollouts"):

1. With one legal card, play it. No sampling, no random numbers.
2. Otherwise draw **K** deals with the sampler. The same K deals are used for every candidate card, so candidates are compared on identical imagined worlds.
3. For each candidate card and each deal: play the card, then play the rest of the hand out. Every seat, including the deciding one, plays the **`to-bid-v1` rule** toward its public bid. Seats follow in table order, the trick winner leads the next trick, and the rollout ends when the deciding seat's hand is empty.
4. Score the deciding seat's final tricks with `knowledge.points(bid, tricks)` (tricks already won count). The candidate's value is the mean over the K deals.
5. Play the first card with the strictly highest mean.

The `to-bid-v1` rule is used for the imagined play of every seat because bids are public and it is cheap and deterministic: while a seat has fewer tricks than its bid it plays the weakest card that still beats the trick (or leads its strongest), once it has enough it plays the strongest card that does not win (or leads its weakest). Card strength is trump over led suit over anything else, then rank within the deck, so the rule works for any deck.

**K and the work budget.** For L legal cards and R cards left in all hands, `K = clamp(floor(ROLLOUT_WORK / (L x R)), 8, 128)`: the cost of a decision is roughly K x L x R card steps, so ROLLOUT_WORK is a constant amount of work and K shrinks as the hand gets bigger or the choice wider. Fixing the work, not K, keeps the decision time flat across player counts.

**Determinism.** Given the same view, moves, knowledge and rng, the policy returns the same card. All random numbers are read inside `tracker.sample`; nothing in the policy or the tracker uses the clock or `Math.random`, so games stay replayable from the seed and the logged moves. The timing column of `pnpm eval-plays` is measured by the script, not by the policy. Ties go to the first move in the order given.

### 3.5 Fallback

`plan-play-v1` falls back to `to-bid-v1` when `knowledge.playedTricks` is `null`, which is the hand of a game stored before `playedTricks` existed. The rest of that hand is played with the old rule; the next hand records and plans normally. A composite called for a playing decision without any `knowledge` throws: `runAiLoop` always supplies it, so that can only be a wiring mistake and failing loudly is preferable to quietly changing the strategy's meaning.

### 3.6 Why `ROLLOUT_WORK` is 600 and frozen

`ROLLOUT_WORK` was chosen by measurement and is fixed in the code as 600. Decision time was never the limit: at 4,000 the p95 decision was about 2 ms, far inside the 10 ms goal. The limit is the simulator. `pnpm simulate --players 5 --games 1000 --strategy tree-bid-v1+plan-play-v1` must take at most 6 times as long as the same run with `tree-bid-v1`, because the simulation suite and the evaluation play thousands of AI-only games. Measured ratios: about 19x at 4,000, 6.8x at 1,000, 4.5x even with K pinned to its floor of 8. At 700 the 1,000-game ratio was 5.76; at 600 it is **5.36** (320.8 s against 59.8 s), the highest round value that keeps a margin for machine noise.

What this implies:

- **K sits near its floor of 8 for most mid-hand decisions.** The policy is a cheap planner, not a deep one; the evaluation in §4 is of that policy.
- **More work per decision is not a free upgrade.** Raising `ROLLOUT_WORK` changes the policy's moves and breaks the 6x simulate-cost limit (and the recorded golden decisions, which a test pins at 600). It would be a different, slower policy.
- **A stronger player is a new strategy.** The right next steps are a cheaper rollout (so the same time buys more samples), a better per-seat model than `to-bid-v1`, or an explicit relaxation of the simulate cost limit. Any of them ships as `plan-play-v2`; `plan-play-v1` and its recorded behaviour stay as they are.

## 4. Results

The evaluation is self-play: all seats play the same composite, and the two composites are compared on identical seeded deals (1,000 games per cell). It ran with the shipped `ROLLOUT_WORK`, defaults of `pnpm eval-plays`, in 50 minutes.

### 4.1 `argentina-fidepo` (baseline `tree-bid-v1+to-bid-v1`, new `tree-bid-v1+plan-play-v1`; first gate evaluation, historical)

This is the first gate evaluation, measured with the `tree-bid-v1` bid. The seated composite is now `tree-bid-v3+plan-play-v1`, which passed the same gate with its own evidence (§4.4).

| Players | made-bid, baseline → new | made-bid difference | points difference (95 % CI) | decision ms p50 / p95 |
|---|---|---|---|---|
| 3 | 42.5 → 48.6 % | +6.1 pp | +21.2 [+20.1, +22.3] | 0.46 / 2.23 |
| 4 | 54.8 → 59.3 % | +4.5 pp | +12.1 [+11.3, +13.0] | 0.47 / 1.75 |
| 5 | 63.5 → 66.7 % | +3.2 pp | +6.8 [+6.2, +7.5] | 0.46 / 1.35 |
| 6 | 69.9 → 72.1 % | +2.2 pp | +3.8 [+3.4, +4.3] | 0.47 / 1.13 |

The gate is **met**: the lower end of every points interval is above 0 and every made-bid difference is positive. The improvement is largest with few players and shrinks as players are added.

### 4.2 `spain-ludoteka` (baseline `random+to-bid-v1`, new `random+plan-play-v1`; report only)

| Players | made-bid difference | points difference (95 % CI) | decision ms p50 / p95 |
|---|---|---|---|
| 3 | +1.9 pp | +32.0 [+29.8, +34.3] | 0.38 / 1.17 |
| 4 | +1.2 pp | +17.0 [+15.5, +18.5] | 0.39 / 1.08 |
| 5 | +1.2 pp | +11.1 [+10.0, +12.1] | 0.00 / 1.00 |
| 6 | +1.4 pp | +7.9 [+7.2, +8.6] | 0.00 / 0.79 |

Spain is not seated with the new policy (§5); the table shows the policy is not specific to the French deck.

### 4.3 Cost

- **Decision time.** p95 stays between 0.79 and 2.23 ms in every cell, p95 in the 6-player cells is 1.13 ms (Argentina) and 0.79 ms (Spain). A move request plays at most `players - 1` AI decisions before a human acts, so this is a few milliseconds.
- **Simulation.** 1,000 five-player games: 59.8 s with `tree-bid-v1`, 320.8 s with `tree-bid-v1+plan-play-v1` (ratio 5.36).
- **Test time.** `pnpm test:sim` also plays the composites (§6) and takes about 10 minutes on a 10-core laptop; the default `pnpm eval-plays` takes about 50 minutes.

Numbers come from one 10-core laptop running Node 26 and shift with the machine.

### 4.4 The seated composite (`tree-bid-v3+plan-play-v1`)

`tree-bid-v2+plan-play-v1` failed the gate (3 players worse, 4 players flat; evidence in `specs/17-card-play-model-plan-artifacts/evaluation/eval-plays-argentina-tree-bid-v2.txt`), because the v2 model was trained on data played with the baseline card play. `tree-bid-v3` is the same model retrained on data played with `plan-play-v1` ([`bid-model.md`](./bid-model.md) §8). `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3` (1,000 paired games per player count, file `specs/17-card-play-model-plan-artifacts/evaluation/eval-plays-argentina-tree-bid-v3.txt`):

| Players | made-bid difference | points difference (lower CI bound) |
|---|---|---|
| 3 | +5.6 pp | +19.6 (+18.4) |
| 4 | +5.0 pp | +13.5 (+12.6) |
| 5 | +3.7 pp | +7.8 (+7.2) |
| 6 | +2.4 pp | +4.1 (+3.7) |

The 6-player decision time is p50 0.47 ms, p95 1.14 ms. The gate is met.

## 5. Where it is used

`GameService.createGame` seats the AI players of **`argentina-fidepo`** with `tree-bid-v3+plan-play-v1`. `spain-ludoteka`, `gamerules` and `mexico-bazas` keep `random`: the bid tree supports only the French 52-card deck, and only `argentina-fidepo` was evaluated for seating. A game that is already stored keeps the strategy names in its seats: a stored `tree-bid-v1`, `tree-bid-v2` or `random` game still loads and plays exactly as before.

### 5.1 Release order

`HandStateSchema` is a strict object, so a build that does not know `playedTricks` cannot read a stored game that has it. The change therefore ships in two releases:

1. **First release:** the engine writes `playedTricks`, and nothing is seated differently. If this release is rolled back, games that completed a trick since the deploy become unreadable until a build that knows the field is live again; see [`deployment.md`](./deployment.md) §4.
2. **A later release:** the seating of `tree-bid-v3+plan-play-v1`. Rolling back from it to the first release is safe (the first release already reads `playedTricks`, and stored games keep their strategy names).

Do not release both together: rolling back from a build that seats the new strategy to one that predates the field would make stored games unreadable.

## 6. Tests

| What | Where |
|---|---|
| Engine records `playedTricks`, legacy hands stay absent, strict schema | `tests/unit/engine/played-tricks.test.ts` |
| `PlayKnowledge` reaches AI seats only, no hidden hand in it | `tests/unit/service/ai-loop-knowledge.test.ts` |
| Composite names, `to-bid-v1`, fallbacks | `tests/unit/players/to-bid-composition.test.ts` |
| Tracker and sampler (voids, known cards, determinism, relaxed rate) | `tests/unit/players/tracking.test.ts` |
| `plan-play-v1` (budget, determinism, ties, injected rule, a toy position where the old rule misses its bid and rollouts make it) | `tests/unit/players/plan-play.test.ts` |
| 50 recorded decisions replayed at the shipped `ROLLOUT_WORK` | `tests/unit/players/plan-play-golden.test.ts` and `tests/fixtures/plan-play-golden.json` |
| `pnpm eval-plays` interval, arguments, determinism, gate verdict | `tests/unit/scripts/eval-plays.test.ts` |
| Seating per preset; a stored `tree-bid-v1` game still plays | `tests/unit/service/seat-strategy.test.ts` |
| Whole games with the composites, every preset and player count | `pnpm test:sim` (`random+plan-play-v1` everywhere, `tree-bid-v1+plan-play-v1` for the French-deck presets) |

The golden file changes only when the policy intentionally changes; regenerate it with `recordGolden` in `tests/unit/support/plan-play-golden.ts`, and treat that as a new strategy name, not an edit.

## 7. Limitations

- **The opponent model is `to-bid-v1`.** In imagination every other seat plays "win up to the bid, then lose", whatever it actually does. Against seats that play differently (human players, `random`), the estimates are biased. The policy plans well against opponents like itself.
- **Only suit and trump voids are inferred.** The tracker uses what each seat did not follow. It does not model bids, high-card inference ("he led the king, so he has the queen"), signals or the style of a particular opponent.
- **The evaluation is self-play, not play against people.** The improvement is measured with all seats on the same strategy. It says the card play is better in that setting; it does not measure win rate against humans.
- **A cheap planner.** K is near its floor for most decisions (§3.6). Early in large hands, where the choice is widest, the estimate is noisiest.
- **French and Spanish decks only as tested.** Rollout play works with any deck the engine supports; it is seated only for `argentina-fidepo`.
- **Old games fall back.** For a hand stored before `playedTricks`, `plan-play-v1` plays like `to-bid-v1` until the next hand (§3.5).

## 8. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `simulate: Unknown AI strategy "x" (known: ...)` | The name is not a plain strategy or a `<bid>+<play>` composite of known parts. Plain names: `random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`, `tree-bid-v1-explore`, `tree-bid-v2`, `tree-bid-v2-explore`, `tree-bid-v3`, `tree-bid-v3-explore`, `tree-bid-v4`; play parts: `to-bid-v1`, `plan-play-v1`. |
| `pnpm generate-data` rejects a composite name | `--strategies` accepts plain names and `<bid strategy>+<play policy>` composites (one `+`, both parts registered). Check the spelling. |
| `needs PlayKnowledge for a playing decision` | A composite strategy was called outside `runAiLoop` without the fourth `choose` argument. Pass the `PlayKnowledge` or call the loop. |
| `pnpm simulate` or `pnpm test:sim` got much slower | Rollout play does real work. Use `--games` / `SIM_SEEDS` to shrink the run, and do not raise `ROLLOUT_WORK` (§3.6). |
| A stored game does not load after a rollback | The build you rolled back to predates `playedTricks`. Deploy a build that knows the field (§5.1; [`deployment.md`](./deployment.md) §4). |
| The golden test fails after a change in `plan-play.ts` | The policy's behaviour changed. Revert, or ship the change as `plan-play-v2` with a new golden file; never regenerate silently. |
| `eval-plays` says `gate: not evaluated (partial run)` | You limited `--preset` or `--players`. The gate is evaluated only when all four `argentina-fidepo` player counts ran. |
| Two `eval-plays` runs differ | Only the `decision ms` column should; if the tables differ, the seed prefix or game count differs. |
