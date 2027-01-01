# La Podrida — The Card-Play Model

> Status: shipped · Scope: how the AI chooses which card to play, how to run and read its evaluation, why it is built the way it is, and what it cannot do. The bidding side is in [`bid-model.md`](./bid-model.md); the project-wide guide is [`development.md`](./development.md) (§12 players and simulation, §22 bid pipeline, §23 card-play model pipeline). The learned card-play policy that was built and not seated, `split-play-v1`, is in §9.

## 1. What the AI does

Before this work, the AI's cards were chosen by a fixed rule ("play to the bid": win tricks while you have fewer than you bid, lose them once you have as many). The rule looks only at the cards in the AI's hand and on the table. It never counts what has been played, so it cannot tell that the ace it fears is already gone.

Two later card-play policies plan ahead instead. Both remember every trick of the hand, work out which cards the other seats can still hold, and ask: "for each card I could play, how many points do I end up with if the rest of the hand plays out?" They answer by playing the rest of the hand out many times on imagined deals that are consistent with everything the seat has seen, and pick the card whose imagined hands score best:

- **`plan-play-v1`**, the first of them, works on a small budget (close to 8 imagined deals in most mid-hand decisions) and imagines every seat playing the simple rule above.
- **`plan-play-v3`**, the one seated today, is the same search with a much larger budget (at least 32 and up to 2,048 deals) and a better rule, `rollout-v2`, for the imagined seats (§3.7). It takes about 50 ms per decision at p95 instead of about 2 ms, and it beats `plan-play-v1` head-to-head at every player count (§4.5).

Three things were added to make planning possible, and each is useful on its own:

- the engine records every completed trick of the hand (`HandState.playedTricks`);
- AI strategies can receive a `PlayKnowledge` object with the history and the rule helpers they need (`ctx.knowledge`);
- a **card tracker** and **deal sampler** in `src/players/tracking/` turn the history into "which cards are unseen, who cannot hold which suit" and draw random deals that respect it.

In new `argentina-fidepo` games the AI seats play **`tree-bid-v5-hybrid+plan-play-v3`**: the bid-value models of [`bid-model.md`](./bid-model.md) §10, then `plan-play-v3` for the cards. The other presets keep `random`.

The other play policies stay registered and are not seated: `plan-play-v2` (a variant that weighted the imagined deals, which made it worse) and the learned `split-play-v1` and `single-play-v1`, which choose a card without searching and did not beat `plan-play-v1` (§9).

### 1.1 Strategy names

A strategy name is either a plain name (`random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`, `tree-bid-v1-explore`, `tree-bid-v2`, `tree-bid-v2-explore`, `tree-bid-v3`, `tree-bid-v3-explore`, `tree-bid-v4`, `tree-bid-v5`, `tree-bid-v5-hybrid`) or a **composite** `<bid>+<play>`: the part before the `+` chooses bids, the part after chooses cards.

| Part | Names | Notes |
|---|---|---|
| Bid part | any plain strategy name | A plain strategy used as a bid part also supplies the bid only; its own card play is ignored. |
| Play part | `to-bid-v1`, `plan-play-v1`, `plan-play-v2`, `plan-play-v3`, `plan-play-v1-explore`, `split-play-v1`, `single-play-v1` | `to-bid-v1` is the old play-to-the-bid rule as a stand-alone policy. `plan-play-v1` is the first rollout policy. `plan-play-v2` is a variant of it, registered and not seated. `plan-play-v3` is the deeper search (seated). `plan-play-v1-explore` plays a random legal card 10 % of the time and `plan-play-v1` otherwise; it exists only to generate training data and is never seated (§9.2). `split-play-v1` and `single-play-v1` are the learned policies of §9, registered and not seated. |

Examples: `tree-bid-v5-hybrid+plan-play-v3` (the shipped default for `argentina-fidepo`), `tree-bid-v3+split-play-v1` (the learned policy, not seated), `tree-bid-v1+to-bid-v1` (the baseline it is measured against), `random+plan-play-v1` (usable in any preset, since the random bid works with every deck). An unknown part, an empty part or more than one `+` makes the registry throw `UnknownStrategyError` with the full name. Composites are for `pnpm simulate` and `pnpm eval-plays`, and for seats stored in a game; `pnpm generate-data --strategies` still accepts plain names only.

A released strategy name never changes behaviour. A better card player is a new name (as `plan-play-v3` is), not an edit of an older policy.

## 2. Try it

All commands run from the repository root and need only `pnpm install --frozen-lockfile`.

### 2.1 Play a batch of games with a strategy

```sh
pnpm simulate --games 5 --strategy tree-bid-v1+plan-play-v1
pnpm simulate --games 5 --strategy random+plan-play-v1 --preset spain-ludoteka
pnpm simulate --games 1 --players 5 --strategy tree-bid-v5-hybrid+plan-play-v3   # the seated composite
```

`--strategy` takes a plain or composite name and sets it on every seat. Without it every seat is `random`, as before. The first command prints:

```
preset: argentina-fidepo  players: 3  games: 5  hands/game: 35
average total per seat: 0: 264.2  1: 277.8  2: 293.0
made-bid rate: 48.8%
duration: 3.7 s
```

An unknown name prints one stderr line (`simulate: Unknown AI strategy "nope" (known: ...)`) and exits 1 with nothing on stdout. The other flags are in [`development.md`](./development.md) §12.4.

Rollout play is slower than the other strategies: five 3-player games take about 4 s with `tree-bid-v1+plan-play-v1` against about 0.5 s with `random`. A 1,000-game, 5-player run takes about 5.4 times as long as the same run with `tree-bid-v1` (see §4.3).

`plan-play-v3` is far slower again: one 5-player game with every seat on it takes about 12 s (about 0.3 s with `plan-play-v1`). Keep `--games` small; it is meant for play against a person, not for bulk simulation.

### 2.2 Measure a play policy: `pnpm eval-plays`

```sh
pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players 3..6] [--games <g>] [--seed-prefix <p>]
                [--bid <strategy>] [--baseline <play policy>] [--candidate <play policy>]
                [--mode whole-table|head-to-head] [--workers <w>] [--ablate rules|weights]
```

The default mode, `whole-table`, is described here; `head-to-head` is in §2.3. For each (preset, player count) it plays the same `g` seeded games twice, with every seat set to one composite and then the other, and prints a table. `--workers <w>` spreads the games over `w` threads (default 1); only the timing column changes. Defaults: both presets, 3 to 6 players, 1,000 games, seed prefix `eval-plays`. A quick check:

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
FR-1753 (5 players made-bid diff >= +1.5 pp): not evaluated
```

How to read it:

- **Composites compared.** `argentina-fidepo` compares `tree-bid-v1+plan-play-v1` with `tree-bid-v1+to-bid-v1`; `spain-ludoteka` (Spanish 40-card deck, where the bid tree does not apply) compares `random+plan-play-v1` with `random+to-bid-v1`. In both, only the card play differs, so the difference is the value of the card-play policy.
- **made-bid** is the share of seat-hands in which the seat took exactly the tricks it bid. **pts/seat/game** is the average final score per seat. Points are the objective; made-bid is the easier-to-read companion.
- **The `diff` columns are paired.** For every seeded game, the metric of the composite minus the metric of the baseline on the same deals; the table shows the mean of those differences and a 95 % interval (mean ± 1.96 × sample standard deviation / √games). The baseline row shows `—`. An interval that includes 0 means "not distinguishable from no change at this many games" (the Spain row above, with 20 games).
- **decision ms** is the p50 and p95 wall time of one `choose` call of the play policy, single-legal-move calls included, which is why p50 can read `0.00` for the baseline and for Spain. It is the only column that varies between runs.
- **The gate.** After the last table, `gate:` says `met` when, in every one of the four `argentina-fidepo` player counts, the lower end of the points interval is above 0 and the made-bid difference is not negative. It says `not met (... failing: 3p, ...)` with the failing counts otherwise, and `not evaluated (partial run)` when you did not run all four counts. Spain is reported and never affects the gate. For the default pair of policies a second line reports whether the 5-player made-bid improvement is at least +1.5 percentage points.
- **Output and exit codes.** Each cell's block is printed when it finishes. Invalid flags print one `eval-plays: ...` line to stderr and exit 1 with nothing on stdout. Two runs with the same flags print the same tables except the `decision ms` column; the timing column is last, so `sed -E 's/[0-9]+\.[0-9][0-9] \/ [0-9]+\.[0-9][0-9]$/T/'` masks it for diffing.
- **Time.** The defaults (8 cells x 1,000 games) take about 50 minutes on a 10-core laptop; one cell of 100 games takes 1 to 4 minutes. Cells run one after another.

### 2.3 Compare two policies head-to-head

```sh
pnpm eval-plays --mode head-to-head --preset argentina-fidepo --bid tree-bid-v5-hybrid \
  --baseline plan-play-v1 --candidate plan-play-v3 --players 3 --games 8 --seed-prefix doc --workers 4
```

```
preset: argentina-fidepo  players: 3  games: 8  mode: head-to-head  baseline: tree-bid-v5-hybrid+plan-play-v1
composite                       made-bid   pts/game        made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95
tree-bid-v5-hybrid+plan-play-v1 51.1 %     284.0           —                         —                         0.62 / 2.87
tree-bid-v5-hybrid+plan-play-v3 58.9 %     314.0           +7.9 pp [+3.2, +12.6]     +30.0 [+12.7, +47.3]      29.49 / 57.74

gate: not evaluated (partial run) [bid: tree-bid-v5-hybrid]
```

(About 20 s; the timing column varies.) The question here is what one seat gains by switching policy while the rest of the table stays as it was.

- **Method.** Game `i` with `N` players is played twice on the same deals. In the baseline arm every seat uses `<bid>+<baseline>`. In the candidate arm seat `i mod N` uses `<bid>+<candidate>` and the others stay on the baseline. Only that seat is reported, in both arms, so the reported seat rotates over the table from game to game.
- **Columns.** `made-bid` and `pts/game` are the reported seat's. The differences are candidate minus baseline, paired by game, with 95 % intervals. `decision ms` is that seat's time over decisions with at least two legal cards.
- **Gate line.** It is printed only for the pair above with the bid `tree-bid-v5-hybrid`. It says `met` when all four player counts ran with at least 1,000 games each and, at every count, the lower end of the points interval is above 0 and the made-bid difference is not negative; `not met` names the failing counts; a smaller run says `not evaluated (partial run)`.
- **Requirements.** `--preset argentina-fidepo` is mandatory and `--ablate` is rejected. There are no per-regime lines in this mode; a `plan-play-v2` candidate still gets the `ess:` line (mean effective sample size of its weighted deals).
- **Time.** Use `--workers` for long runs: 1,000 games per count with `plan-play-v3` and `--workers 8` took 45 minutes on a 10-core laptop. Decision times measured with more than one worker include contention between threads; use `--workers 1` when the time is what you measure.

A full gate run is the command above without `--players`, with `--games 1000 --workers 8` and a seed prefix of its own. Replace the 1,000 with 5 (about 30 s) to check that it runs.

### 2.4 Measure the time of a human move

```sh
pnpm tsx scripts/measure-move-time.ts [--games <1..1000, default 20>]
```

It plays 6-player `argentina-fidepo` games in process through `GameService` with the file store (in a temporary directory, removed afterwards), with the five AI seats on `tree-bid-v5-hybrid+plan-play-v3` and a simulated human. It times each human move, AI replies and (on the last move) the statistics write included, and prints `games`, `samples`, `p50 ms`, `p95 ms`, `max ms`, the policy's budget and the Node version to stdout; each game's final scores go to stderr. Game `i` is the same on every run. The default run takes a little over 3 minutes on the reference machine. Run it alone on an idle machine. It does not check a limit: compare `p95 ms` with the 500 ms goal yourself ([`architecture.md`](./architecture.md) §1.2). Exit 0 means measured, 1 failed, 2 a bad flag.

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

`plan-play-v1` and `plan-play-v3` fall back to `to-bid-v1` when `knowledge.playedTricks` is `null`, which is the hand of a game stored before `playedTricks` existed. The rest of that hand is played with the old rule; the next hand records and plans normally. A composite called for a playing decision without any `knowledge` throws: `runAiLoop` always supplies it, so that can only be a wiring mistake and failing loudly is preferable to quietly changing the strategy's meaning.

### 3.6 Why `ROLLOUT_WORK` is 600 and frozen

`ROLLOUT_WORK` was chosen by measurement and is fixed in the code as 600. Decision time was never the limit: at 4,000 the p95 decision was about 2 ms, far inside the 10 ms goal. The limit is the simulator. `pnpm simulate --players 5 --games 1000 --strategy tree-bid-v1+plan-play-v1` must take at most 6 times as long as the same run with `tree-bid-v1`, because the simulation suite and the evaluation play thousands of AI-only games. Measured ratios: about 19x at 4,000, 6.8x at 1,000, 4.5x even with K pinned to its floor of 8. At 700 the 1,000-game ratio was 5.76; at 600 it is **5.36** (320.8 s against 59.8 s), the highest round value that keeps a margin for machine noise.

What this implies:

- **K sits near its floor of 8 for most mid-hand decisions.** The policy is a cheap planner, not a deep one; the evaluation in §4 is of that policy.
- **More work per decision is not a free upgrade.** Raising `ROLLOUT_WORK` changes the policy's moves and breaks the 6x simulate-cost limit (and the recorded golden decisions, which a test pins at 600). It would be a different, slower policy.
- **A stronger player is a new strategy.** `plan-play-v3` (§3.7) is one: it takes the larger budget and leaves the 6x simulate-cost limit behind. `plan-play-v1` and its recorded behaviour stay as they are.

### 3.7 `plan-play-v3`: the deeper search

`plan-play-v3` follows the steps of §3.4 with two changes. The rest is the same: the same sampler, the same K unweighted deals for every candidate card, the same scoring, ties and fallback (§3.5), no clock and no `Math.random`.

**The imagined seats play `rollout-v2`.** It is `to-bid-v1` with two changes for a seat that leads while it still needs some, but not all, of the remaining tricks: it leads a "master" outside trumps (a card whose higher cards of the same suit have all been played or are in its own hand), from the suit it holds most cards of; failing that, its strongest non-trump card, keeping trumps back (its weakest trump if it holds nothing else).

**The budget is much larger.** `K = clamp(floor(ROLLOUT_WORK_V3 / (L x R)), 32, 2048)` with `ROLLOUT_WORK_V3 = 320_000`, against 600 and a clamp of 8 to 128 for `plan-play-v1`.

The value was chosen by time, not by strength: it is the largest of 10,000, 20,000, 40,000, 80,000, 160,000 and 320,000 that keeps a decision within 100 ms at p95 at every player count, and a human move within 500 ms at p95 in a 6-player game (§4.6). Larger values were not tried. It is frozen: another value changes which cards are played, so it would be a new policy name.

Why this policy and not the earlier attempts: weighting the imagined deals (`plan-play-v2`) made play worse, and a learned model with no look-ahead (`split-play-v1`, §9) was worse than the search at every player count. More look-ahead on the plain search is what paid off.

## 4. Results

§4.5 and §4.6 are about the seated policy, `plan-play-v3`. §4.1 to §4.4 measure the older `plan-play-v1`, which is the baseline it was compared with.

The evaluation is self-play: all seats play the same composite, and the two composites are compared on identical seeded deals (1,000 games per cell). It ran with the shipped `ROLLOUT_WORK`, defaults of `pnpm eval-plays`, in 50 minutes.

### 4.1 `argentina-fidepo` (baseline `tree-bid-v1+to-bid-v1`, new `tree-bid-v1+plan-play-v1`; first gate evaluation, historical)

This is the first gate evaluation, measured with the `tree-bid-v1` bid. The composite with the `tree-bid-v3` bid passed the same gate with its own evidence (§4.4).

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

- **Decision time.** p95 stays between 0.79 and 2.23 ms in every cell, p95 in the 6-player cells is 1.13 ms (Argentina) and 0.79 ms (Spain). A move request plays a few AI card decisions before the human acts again, so with `plan-play-v1` this is a few milliseconds.
- **Simulation.** 1,000 five-player games: 59.8 s with `tree-bid-v1`, 320.8 s with `tree-bid-v1+plan-play-v1` (ratio 5.36).
- **Test time.** `pnpm test:sim` also plays the composites (§6) and takes about 10 minutes on a 10-core laptop; the default `pnpm eval-plays` takes about 50 minutes.

Numbers come from one 10-core laptop running Node 26 and shift with the machine.

### 4.4 `plan-play-v1` with the `tree-bid-v3` bid

`tree-bid-v2+plan-play-v1` failed the gate (3 players worse, 4 players flat; evidence in `specs/17-card-play-model-plan-artifacts/evaluation/eval-plays-argentina-tree-bid-v2.txt`), because the v2 model was trained on data played with the baseline card play. `tree-bid-v3` is the same model retrained on data played with `plan-play-v1` ([`bid-model.md`](./bid-model.md) §8). `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3` (1,000 paired games per player count, file `specs/17-card-play-model-plan-artifacts/evaluation/eval-plays-argentina-tree-bid-v3.txt`):

| Players | made-bid difference | points difference (lower CI bound) |
|---|---|---|
| 3 | +5.6 pp | +19.6 (+18.4) |
| 4 | +5.0 pp | +13.5 (+12.6) |
| 5 | +3.7 pp | +7.8 (+7.2) |
| 6 | +2.4 pp | +4.1 (+3.7) |

The 6-player decision time is p50 0.47 ms, p95 1.14 ms. The gate is met.

### 4.5 `plan-play-v3` against `plan-play-v1`, head-to-head

The evaluation of §2.3 with 1,000 games per player count, both sides bidding with `tree-bid-v5-hybrid`, seed prefix `gate-h2h-v3`, run once. `plan-play-v3` minus `plan-play-v1` for the one seat that switches (95 % intervals):

| Players | made-bid, v1 → v3 | made-bid difference | points per game, v1 → v3 | points difference |
|---|---|---|---|---|
| 3 | 51.5 → 57.8 % | +6.4 pp [+5.8, +6.9] | 287.6 → 310.9 | +23.4 [+21.4, +25.3] |
| 4 | 61.0 → 65.7 % | +4.8 pp [+4.2, +5.3] | 213.6 → 226.3 | +12.8 [+11.2, +14.3] |
| 5 | 67.8 → 71.8 % | +4.0 pp [+3.5, +4.5] | 166.5 → 174.7 | +8.2 [+7.1, +9.2] |
| 6 | 73.0 → 75.6 % | +2.6 pp [+2.1, +3.1] | 137.3 → 141.5 | +4.2 [+3.4, +5.0] |

```
gate: met (FR-2213) [bid: tree-bid-v5-hybrid]
```

The gate is **met** at every count. As with earlier policies the gain is largest at small tables.

### 4.6 Time cost of `plan-play-v3`

Measured on the reference machine (10-core Apple M1 Max, 64 GB, Node 24), one process and one worker at a time.

| Players | decision p50 / p95 (limit for p95: 100 ms) |
|---|---|
| 3 | 26.6 / 50.9 ms |
| 4 | 27.0 / 49.3 ms |
| 5 | 28.5 / 51.2 ms |
| 6 | 30.4 / 54.3 ms |

These are decisions with at least two legal cards, from 100 games per count. A human move in a 6-player game, all AI replies up to the human's next turn included (20 games, 1,940 moves, file store): **p50 78.8 ms, p95 249.6 ms** (limit 500 ms), **maximum 622.5 ms**. The limit is on p95, so a few moves do exceed half a second.

## 5. Where it is used

`GameService.createGame` seats the AI players of **`argentina-fidepo`** with `tree-bid-v5-hybrid+plan-play-v3`. A test fails if `plan-play-v3` is seated without the recorded `gate: met` of §4.5. `split-play-v1` and `single-play-v1` are registered and shipped but seated nowhere: the evaluation that decides seating was not met (§9.6), and a test keeps the seated strategy tied to that evidence. `plan-play-v1-explore` is never seated. `spain-ludoteka`, `gamerules` and `mexico-bazas` keep `random`: the bid models support only the French 52-card deck, and only `argentina-fidepo` was evaluated for seating. A game that is already stored keeps the strategy names in its seats: a stored `tree-bid-v1`, `tree-bid-v5-hybrid+plan-play-v1` or `random` game still loads and plays exactly as before.

For measurements and tests, `GameService` takes an optional `aiStrategy` dependency that replaces the composite of the `argentina-fidepo` AI seats. The app does not set it, and it has no effect on the other presets.

### 5.1 Release order

`HandStateSchema` is a strict object, so a build that does not know `playedTricks` cannot read a stored game that has it. The change therefore ships in two releases:

1. **First release:** the engine writes `playedTricks`, and nothing is seated differently. If this release is rolled back, games that completed a trick since the deploy become unreadable until a build that knows the field is live again; see [`deployment.md`](./deployment.md) §4.
2. **A later release:** the seating of a rollout policy (at the time, `tree-bid-v3+plan-play-v1`). Rolling back from it to the first release is safe (the first release already reads `playedTricks`, and stored games keep their strategy names).

Do not release both together: rolling back from a build that seats the new strategy to one that predates the field would make stored games unreadable.

The same pattern applies to every new policy name, because a build cannot play a stored game that names a policy it does not know: `plan-play-v3` was registered in one release and seated in the next ([`deployment.md`](./deployment.md) §5).

## 6. Tests

| What | Where |
|---|---|
| Engine records `playedTricks`, legacy hands stay absent, strict schema | `tests/unit/engine/played-tricks.test.ts` |
| `PlayKnowledge` reaches AI seats only, no hidden hand in it | `tests/unit/service/ai-loop-knowledge.test.ts` |
| Composite names, `to-bid-v1`, fallbacks | `tests/unit/players/to-bid-composition.test.ts` |
| Tracker and sampler (voids, known cards, determinism, relaxed rate) | `tests/unit/players/tracking.test.ts` |
| `plan-play-v1` (budget, determinism, ties, injected rule, a toy position where the old rule misses its bid and rollouts make it) | `tests/unit/players/plan-play.test.ts` |
| `plan-play-v3` (reference rollout, budget, ties, fallback, registry, no new stored fields) | `tests/unit/players/plan-play-v3.test.ts` |
| 50 recorded `plan-play-v3` decisions replayed twice | `tests/unit/players/plan-play-v3-golden.test.ts` and `tests/fixtures/plan-play-v3-golden.json` |
| Seating `plan-play-v3` requires the recorded gate | `tests/unit/service/seating-gate-v3.test.ts` |
| Default and injected `aiStrategy` | `tests/unit/service/ai-strategy-override.test.ts` |
| 50 recorded decisions replayed at the shipped `ROLLOUT_WORK` | `tests/unit/players/plan-play-golden.test.ts` and `tests/fixtures/plan-play-golden.json` |
| `pnpm eval-plays` interval, arguments, determinism, both modes, workers, gate verdicts | `tests/unit/scripts/eval-plays.test.ts` |
| Seating per preset; a stored `tree-bid-v1` game still plays | `tests/unit/service/seat-strategy.test.ts` |
| Whole games with the composites, every preset and player count | `pnpm test:sim` (`random+plan-play-v1` everywhere, `tree-bid-v1+plan-play-v1` for the French-deck presets; `random+plan-play-v3` in one 3-player and one 6-player game) |

A golden file changes only when the policy intentionally changes, which after release means a new strategy name, not an edit. The `plan-play-v1` one is regenerated with `recordGolden` in `tests/unit/support/plan-play-golden.ts`; the header of the `plan-play-v3` golden test gives its commands.

Tests that play whole `argentina-fidepo` games without testing the strategy inject a cheaper one (`FAST_AI_STRATEGY` in `tests/unit/service/support/service-fixtures.ts`): with `plan-play-v3` such a game takes seconds, more than the default test timeout.

## 7. Limitations

- **The opponent model is a fixed rule.** In imagination every other seat plays `rollout-v2` (`to-bid-v1` for `plan-play-v1`): "win up to the bid, then lose", whatever it actually does. Against seats that play differently (human players, `random`), the estimates are biased. The policy plans well against opponents like itself.
- **Only suit and trump voids are inferred.** The tracker uses what each seat did not follow. It does not model bids, high-card inference ("he led the king, so he has the queen"), signals or the style of a particular opponent.
- **The evaluations are AI against AI.** `plan-play-v3` beats `plan-play-v1` at a table of `plan-play-v1` seats. That does not measure its win rate against humans.
- **The bids were learned from `plan-play-v1` play.** `tree-bid-v5-hybrid` learned what a bid earns when the cards are played by `plan-play-v1`, so it may undervalue what `plan-play-v3` can make. The gate measured the card play with those bids; no bid model has been retrained on `plan-play-v3` play.
- **Decisions block the server.** A card decision runs synchronously in the Node process (about 50 ms at p95, §4.6). While it runs the process serves nothing else, so concurrent games wait for each other. This is acceptable for a small number of games at once.
- **Times were measured only on the reference machine.** A slower server thinks proportionally longer; the policy does the same work and plays the same cards, because the budget is work, not time.
- **Sampled, not exhaustive.** `plan-play-v3` imagines at least 32 and at most 2,048 deals. Early in large hands, where the choice is widest, the estimate is noisiest.
- **French and Spanish decks only as tested.** Rollout play works with any deck the engine supports; it is seated only for `argentina-fidepo`.
- **Old games fall back.** For a hand stored before `playedTricks`, the rollout policies play like `to-bid-v1` until the next hand (§3.5). Stored games that name `plan-play-v1` keep playing it.
- **The learned policies have their own limits** (§9.7).

## 8. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `simulate: Unknown AI strategy "x" (known: ...)` | The name is not a plain strategy or a `<bid>+<play>` composite of known parts. Plain names: `random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`, `tree-bid-v1-explore`, `tree-bid-v2`, `tree-bid-v2-explore`, `tree-bid-v3`, `tree-bid-v3-explore`, `tree-bid-v4`, `tree-bid-v5`, `tree-bid-v5-hybrid`; play parts: `to-bid-v1`, `plan-play-v1`, `plan-play-v2`, `plan-play-v3`, `plan-play-v1-explore`, `split-play-v1`, `single-play-v1`. |
| `pnpm generate-data` rejects a composite name | `--strategies` accepts plain names and `<bid strategy>+<play policy>` composites (one `+`, both parts registered). Check the spelling. |
| `needs PlayKnowledge for a playing decision` | A composite strategy was called outside `runAiLoop` without the fourth `choose` argument. Pass the `PlayKnowledge` or call the loop. |
| `pnpm simulate` or `pnpm test:sim` got much slower | Rollout play does real work, `plan-play-v3` most of all (§2.1). Use `--games` / `SIM_SEEDS` to shrink the run, and do not change `ROLLOUT_WORK` or `ROLLOUT_WORK_V3` (§3.6, §3.7). |
| Moves feel slow on a server | `plan-play-v3` does a fixed amount of work per decision, so a slower CPU, or several games moving at once, takes longer (§4.6, §7). Measure with `pnpm bench-moves` against the deployment, or `scripts/measure-move-time.ts` on the machine (§2.4). |
| A test that plays a whole default game times out | It is playing `plan-play-v3`. Inject a cheaper `aiStrategy`, unless the seated strategy is what it tests (§6). |
| A test says `plan-play-v3 seated but gate.txt lacks "gate: met"` | The seating no longer matches the recorded evaluation. Seat only what passed (§4.5). |
| `eval-plays: --mode head-to-head needs --preset argentina-fidepo` or `does not accept --ablate` | Head-to-head has those requirements (§2.3). |
| `eval-plays` prints no `gate:` line in head-to-head mode | The line exists only for bid `tree-bid-v5-hybrid` with `plan-play-v1` against `plan-play-v3`. |
| A stored game does not load after a rollback | The build you rolled back to predates `playedTricks`. Deploy a build that knows the field (§5.1; [`deployment.md`](./deployment.md) §4). |
| A golden test fails after a change under `src/players` | A released policy's behaviour changed. Revert, or ship the change under a new policy name with its own golden file; never regenerate silently. |
| `eval-plays` says `gate: not evaluated (partial run)` | You limited `--preset` or `--players`. The gate is evaluated only when all four `argentina-fidepo` player counts ran. |
| Two `eval-plays` runs differ | Only the `decision ms` column should; if the tables differ, the seed prefix or game count differs. |
| Errors of the training pipeline (`play-extract`, `play-train`, `play-export`, `--record plays`) | See §9.8. |

## 9. The split card-play model (`split-play-v1`): built, evaluated, not seated

`split-play-v1` is a learned card-play policy. It was built completely (data, training, export, registration, paired evaluation) and **it did not pass the evaluation that decides seating**: it is worse than `plan-play-v1` at every player count. `argentina-fidepo` therefore kept the search (at the time `tree-bid-v3+plan-play-v1`; today `plan-play-v3`, §5). The policy stays registered, with its models, tests and pipeline commands, so it can be evaluated again or used as a starting point. This section records what it is, how it was trained, how to reproduce and evaluate it, and what was measured.

### 9.1 What it is, and why two models

`plan-play-v1` is a search: it costs about 0.5 to 1 ms per decision and has no learned part. `split-play-v1` replaces the search with a prediction. For each legal card it computes 29 numbers about the situation and the card (§9.3) and asks a model for the **points the seat is expected to finish the hand with if it plays that card**. It plays the card with the highest prediction (the first one on a tie). There is no sampling, it draws no random numbers, and a decision takes about 0.05 ms.

The default game has two kinds of hands: hands with a trump suit, and the hands without trump (the three maximum-size hands). They are played differently. Without trump only the led suit decides a trick, and a seat that is void in the led suit can never win it. A single value model has to learn both games at once, so `split-play-v1` uses **two models**: one trained only on hands with trump (`play-trump-v1.json`) and one only on hands without (`play-notrump-v1.json`). For a decision it picks the model by whether the current hand has a trump suit and scores the legal cards with it.

A third model, trained on both kinds of hands (`play-single-v1.json`), backs the policy `single-play-v1`. It exists for one question: does splitting help? (§9.6.) It never decides seating.

| Name | What it is | Seated |
|---|---|---|
| `split-play-v1` | Two per-card value models, trump hands and no-trump hands | no |
| `single-play-v1` | One per-card value model for all hands | no |
| `plan-play-v1-explore` | `plan-play-v1`, but a random legal card 10 % of the time; training-data generator only | never |

Composites follow §1.1: `tree-bid-v3+split-play-v1` and `tree-bid-v3+single-play-v1`. `STRATEGY_NAMES` did not change, and the play-policy registry (`PLAY_POLICY_NAMES`) lists seven names: `to-bid-v1`, `plan-play-v1`, `plan-play-v2`, `plan-play-v3`, `plan-play-v1-explore`, `split-play-v1`, `single-play-v1`. The released rollout policies, the plain strategies and their recorded behaviour are untouched.

Behaviour of the policy at a decision:

- **One legal card:** returned at once, with no features and no model.
- **A hand without recorded history** (`knowledge.playedTricks` is `null`, a game stored before §3.1): the card is chosen by `to-bid-v1`, as `plan-play-v1` does (§3.5).
- **A deck other than `french-52`:** throws `UnsupportedDeckError`. The features use the French deck; the policy is evaluated for `argentina-fidepo` only.
- **Hidden information:** the features are computed from the seat's own view (its hand, the table, the cards played, the bids and tricks won so far). They take no other seat's hand and no stock.

### 9.2 The data

The models learn from self-play. The recipe:

- **Generator mode `--record plays`.** Like `--record bids` (`development.md` §19.12) it writes only one kind of decision, here the card plays. Rows carry no `hidden_*` columns. Each play row has the situation, the card chosen and the outcome labels, among them `hand_points`: the points the seat finished that hand with. That label is the target of the models.
- **Policy `plan-play-v1-explore`**, on every seat, with `tree-bid-v3` bidding: the strategy of each seat is `tree-bid-v3+plan-play-v1-explore`. It plays `plan-play-v1` except that 10 % of its decisions (those with at least two legal cards) are a uniform random legal card. The exploration makes the data cover cards `plan-play-v1` would never play, so the model can see what those cards cost. A decision with one legal card reads no random number.
- **Volume.** 10,000 games for each of 3, 4, 5 and 6 players, `argentina-fidepo`, `--shard-size 1000`, run ids `play1-3p` to `play1-6p`: 28,290,000 play decisions. Each run was started with:

```sh
S=tree-bid-v3+plan-play-v1-explore   # n copies, comma separated, one per seat
pnpm generate-data run --run-id play1-3p --players 3 --games 10000 --shard-size 1000 \
  --record plays --workers 2 --strategies $S,$S,$S
pnpm generate-data validate --run-id play1-3p
```

(`--out <dir>` changes where datasets are written; the default is `.data/datasets`.) The four runs took 4,139 s together on a 10-core machine, running at the same time with two workers each; the 3-player run was the longest. Resume a killed run with the same command (`development.md` §19.4).

- **Made-bid rate of the data.** `validate` prints it: 49.4 % (3 players), 59.3 % (4), 66.5 % (5) and 72.0 % (6). The rate rises with the number of players. The 6-player rate is above 70 %, the upper end of the 30 to 70 % band the recipe aimed for, so the 6-player data holds fewer failed bids than planned. The data was used as generated; this is a caveat on the 6-player rows, not a failed check.

### 9.3 Features, rows and models

**Features.** 29 numbers per (decision, candidate card), in three groups. **State** (13, the same for every candidate): the number of players, cards dealt, trick number, tricks left, position in the trick, whether the seat leads, seats still to play, its bid, tricks won, how many more tricks it needs, what the other seats still need, how many other seats are over their bid, and whether the hand has no trump. **Hand** (4): cards in hand, trumps in hand, cards of the led suit, cards that are the highest unseen of their suit. **Candidate** (12): rank, whether it is trump, of the led suit or off suit, whether it beats the current winner, whether it is the highest unseen card of its suit, unseen higher cards in its suit, unseen trumps, whether it is the lowest or highest legal card, the number of legal cards, and how many seats still to play are known to be void in the led suit. Voids and unseen cards are rebuilt from the cards played, as the tracker of §3.3 does, and the face-up trump card counts as unseen. The TypeScript and Python implementations are checked against each other on a committed fixture of 10,407 rows (within 1e-9).

**Rows.** `play-extract` turns the decisions into one row per decision: the features of the card that was played, and `hand_points` as the target. It drops decisions with a single legal card (forced moves teach nothing), keeps every no-trump decision, and keeps one in four trump decisions (chosen by a hash of the decision, so the output is a pure function of the data). Games are split 80 / 10 / 10 into train, validation and test by a hash of the game id. The 8,250,839 rows kept are 3,679,300 trump and 4,571,539 no-trump rows (6,615,070 / 827,294 / 808,475 by split).

**Models.** Three gradient-boosted tree regressors (scikit-learn `HistGradientBoostingRegressor`, learning rate 0.08, at least 200 rows per leaf), one for `trump`, one for `notrump` and one for `single`. Each is chosen from a grid of 200 or 400 trees by 15 or 31 leaves, the lowest validation error among files of at most 1,500,000 bytes; all three picked 400 trees of 31 leaves. Each model is compared with a **state-only baseline** (the same model on the 13 State features alone, which cannot tell one candidate card from another):

| Model | Rows (train / validation / test) | Test MSE | State-only baseline | File size |
|---|---|---|---|---|
| `trump` | 2,950,386 / 367,934 / 360,980 | 17.152 | 18.838 | 831,989 B |
| `notrump` | 3,664,684 / 459,360 / 447,495 | 16.634 | 17.850 | 833,611 B |
| `single` | 6,615,070 / 827,294 / 808,475 | 16.945 | 18.323 | 832,503 B |

Every model beats its baseline, so the offline signal is real: the features carry information about the card, beyond the situation. `play-export` refuses a model that does not. The three files total 2,498,103 bytes; all the bundled models together are 6,393,871 bytes (cap 10,000,000; each play model is capped at 1,500,000).

### 9.4 Run the pipeline

Everything runs from the repository root, with `pnpm install --frozen-lockfile` and `cd ml/bid-model && uv sync` done. The data command is in §9.2. The three Python commands run from `ml/bid-model` (paths below are examples):

```sh
cd ml/bid-model
uv run bid-model play-extract --run-id play1-3p --run-id play1-4p --run-id play1-5p --run-id play1-6p \
  --out ../../.data/features/play1 --workers 8
uv run bid-model play-train --features ../../.data/features/play1 --out ../../.data/models/play1 \
  --run-id play1-3p --run-id play1-4p --run-id play1-5p --run-id play1-6p
uv run bid-model play-export --model ../../.data/models/play1 --out-dir ../../src/players/models
```

| Command | What it does |
|---|---|
| `play-extract --run-id <id>… --out <dir> [--datasets <dir>] [--workers N]` | Reads runs recorded with `--record plays` and writes one Parquet file per (run, shard). `--datasets` defaults to `.data/datasets`. `--workers` processes shards in parallel; the output does not depend on it. It refuses a run recorded in another mode (`bid-model: run "<id>" was recorded with --record <mode>; play-extract needs --record plays`). |
| `play-train --features <dir> --out <dir> [--run-id <id>…] [--smoke]` | Trains the three models and writes `trump.joblib`, `notrump.joblib`, `single.joblib` and `report.json` (the grid, the chosen cells, the test errors and the baselines). `--run-id` is recorded in the report and is required without `--smoke`. |
| `play-export --model <dir> --out-dir <dir> [--datasets <dir>] [--run-id <id>…] [--fixture <path>] [--features-fixture <path>] [--smoke]` | Writes `play-trump-v1.json`, `play-notrump-v1.json` and `play-single-v1.json` and two parity fixtures. It samples held-out decisions from the runs listed in `report.json` (override with `--run-id`; `--datasets` as for `play-extract`). |

`play-export` refuses, before writing anything, when a model does not beat its baseline, when a file would exceed 1,500,000 bytes, when the data lacks a player count or a regime, or when its own check fails (it walks the exported trees over up to 10,000 rows and compares them with scikit-learn within 1e-9). The fixtures default to `tests/fixtures/play-split-predictions.json` and `tests/fixtures/play-features.json`; `--fixture` and `--features-fixture` choose other paths.

**`--smoke`** makes the chain runnable on a toy dataset. `play-train --smoke` fits one small cell per model (20 trees, 15 leaves) and does not enforce the size limit; it prints a warning when a model does not beat its baseline, which a model that small may not. `play-export --smoke` tolerates that, and **requires both `--fixture` and `--features-fixture`** and refuses the two committed default paths, so a toy run cannot overwrite the shipped fixtures. A smoke output is not a releasable model.

**The whole chain at toy scale** is one script (about 26 seconds; it needs `pnpm` and `uv`):

```sh
scripts/smoke-play-pipeline.sh [work-dir]
```

It generates 20 3-player games with `--record plays`, validates them, then twice runs `play-extract`, `play-train --smoke` and `play-export --smoke`, and compares the two runs byte for byte (the Parquet files, the trained directory, the three model files and both fixtures), with `OMP_NUM_THREADS=1`. The last line is `smoke-play-pipeline: OK <work-dir>`; the models are in `<work-dir>/run-a/models/`. The same chain is a test: `PLAY_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline/play-model-smoke.test.ts` runs the script, parses the models and plays a full game with them. Without the variable the test is skipped (CI has no `uv`) and only a fast check runs, which plays a full game with the committed synthetic test models.

Shipping the real models means copying the exported files to `src/players/models/` (the `--out-dir` above does that), committing the fixtures, and registering the policies in `src/players/registry.ts`, which is done. Wall time for the real run on a 10-core, 64 GB machine: extraction 132 s, training 560 s (peak memory 6.75 GB).

### 9.5 Evaluate it

`pnpm eval-plays` (§2.2) takes the bid model and the two play policies to compare:

```sh
pnpm eval-plays --preset argentina-fidepo --players 3 --games 20 --bid tree-bid-v3 \
  --baseline plan-play-v1 --candidate split-play-v1
```

```
preset: argentina-fidepo  players: 3  games: 20  baseline: tree-bid-v3+plan-play-v1
composite                 made-bid   pts/seat/game   made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95
tree-bid-v3+plan-play-v1  50.2 %     283.5           —                         —                         0.46 / 2.24
tree-bid-v3+split-play-v1 47.5 %     273.8           -2.8 pp [-4.5, -1.1]      -9.7 [-15.6, -3.7]        0.08 / 0.30
trump hands: points/seat/hand diff (95% CI) -0.32 [-0.50, -0.13]
no-trump hands: points/seat/hand diff (95% CI) +0.17 [-0.69, +1.02]

gate: not evaluated (partial run) [bid: tree-bid-v3]
```

(20 games take about 20 seconds; the timing column varies.) What is new compared with §2.2:

- **Per-regime lines.** For a candidate of the split family (`split-play-v1`, `single-play-v1`), two lines follow the candidate row: the paired difference of points per seat per hand, hands with trump and hands without, with a 95 % interval over games. They use two decimals because the differences are small.
- **The gate line.** With `--baseline plan-play-v1 --candidate split-play-v1` and all four player counts, `gate:` says `met (FR-2041)` only when, at every count, the lower end of the points interval is above 0 and the made-bid difference is not negative; otherwise `not met (FR-2041; failing: 3p, …)`. The tag in brackets is the bid model. A run limited with `--players` or `--preset` says `not evaluated (partial run)`.
- **The ablation.** `--baseline single-play-v1 --candidate split-play-v1` compares the two learned policies. It prints the differences and the regime lines and **no `gate:` line**: the question is whether splitting helps, and the answer never changes seating.
- **Names.** The name column widens to fit `tree-bid-v3+single-play-v1`.

The evaluation of record used 1,000 games per count and seed prefix `eval-plays` (the defaults), the four counts in one process (about 41 minutes; the ablation about 18):

```sh
pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate split-play-v1 --games 1000 --seed-prefix eval-plays
pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline single-play-v1 --candidate split-play-v1 --games 1000 --seed-prefix eval-plays
```

### 9.6 Results

**The gate** (`plan-play-v1` against `split-play-v1`, both with the `tree-bid-v3` bid, 1,000 paired games per count), verbatim:

```
gate: not met (FR-2041; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]
```

Per count, `split-play-v1` minus `plan-play-v1` (95 % interval):

| Players | made-bid, plan → split | made-bid difference | points per seat per game, plan → split | points difference |
|---|---|---|---|---|
| 3 | 51.0 → 48.2 % | -2.8 pp [-3.2, -2.5] | 286.3 → 276.4 | -9.9 [-11.0, -8.8] |
| 4 | 60.9 → 58.8 % | -2.0 pp [-2.3, -1.8] | 213.1 → 207.6 | -5.5 [-6.3, -4.7] |
| 5 | 67.8 → 65.4 % | -2.4 pp [-2.6, -2.1] | 166.3 → 161.4 | -5.0 [-5.5, -4.4] |
| 6 | 72.8 → 70.9 % | -2.0 pp [-2.2, -1.7] | 137.2 → 133.8 | -3.4 [-3.8, -2.9] |

**By regime** (points per seat per hand, split minus plan, 95 % interval):

| Players | Hands with trump | Hands without trump |
|---|---|---|
| 3 | -0.28 [-0.31, -0.25] | -0.33 [-0.44, -0.22] |
| 4 | -0.20 [-0.23, -0.17] | -0.26 [-0.36, -0.16] |
| 5 | -0.23 [-0.26, -0.20] | -0.29 [-0.37, -0.20] |
| 6 | -0.21 [-0.24, -0.18] | -0.15 [-0.22, -0.07] |

The learned policy is worse at every count and in both regimes; every interval is below 0. The loss shrinks as players are added.

**Single against split** (report only; split minus single, 1,000 paired games per count; the points column is per seat per game, the regime columns per seat per hand; 95 % intervals):

| Players | made-bid difference | points difference | Hands with trump | Hands without trump |
|---|---|---|---|---|
| 3 | +0.4 pp | +1.5 [+0.5, +2.5] | +0.05 [+0.02, +0.09] | -0.09 [-0.20, +0.01] |
| 4 | +0.2 pp | +0.6 [-0.1, +1.3] | +0.03 [+0.00, +0.06] | -0.06 [-0.15, +0.03] |
| 5 | -0.5 pp | -1.1 [-1.5, -0.6] | -0.04 [-0.06, -0.01] | -0.12 [-0.20, -0.04] |
| 6 | -0.6 pp | -1.0 [-1.4, -0.7] | -0.07 [-0.09, -0.05] | -0.03 [-0.09, +0.02] |

Reading: splitting by regime gives no consistent gain. The split policy is slightly better with 3 players, indistinguishable with 4 and slightly worse with 5 and 6, and the no-trump model, the one the split was meant to help, is never clearly better than the single model. Two models were not worth the extra file and the extra rule.

**Decision time.** With 6 players, `split-play-v1` takes p50 0.05 ms and p95 0.14 ms per decision against 0.47 ms and 1.14 ms for `plan-play-v1` (3 players: 0.08 / 0.30 against 0.48 / 2.31). Speed is not the problem: the policy is about eight times faster than the search and far inside the 2 ms limit it was held to. It is simply a weaker player.

**Cost** (10-core Apple M1 Max, 64 GB):

| Step | Wall time |
|---|---|
| Data generation (4 runs at once, 2 workers each) | 4,139 s (sum of the four runs: 10,432 s) |
| `play-extract` (8 workers) | 132 s |
| `play-train` (three models, grid) | 560 s |
| Gate evaluation (4 counts x 1,000 games) | 2,453 s |
| Ablation | 1,093 s |

Data, extraction and training together take about 1.3 hours of elapsed time, or 3.1 hours if the four generation runs were done one after another. The machine was shared with other work, so times shift.

### 9.7 Outcome and limits

**Outcome: not seated.** The gate printed `not met` at all four player counts. `argentina-fidepo` kept `tree-bid-v3+plan-play-v1` (today it seats a newer search, §5); `split-play-v1` and `single-play-v1` are registered and shipped for evaluation. Seating is a code change in `GameService.createGame`, made only when `pnpm eval-plays` prints `gate: met` for the pair and the 6-player decision time is at most 2 ms; a test reads the recorded evaluation output and fails if the seated strategy disagrees with it. Nothing reads the evaluation at runtime.

Why it fell short is not settled, but these limits of the approach are known:

- **The evidence is self-play.** The training data and the evaluation both have every seat on the same policy. Neither says anything about play against people.
- **The policy is greedy and per card.** It predicts the final points of each card in isolation and plays the best. It does not look ahead, does not compare lines of play and does not reason about what the others hold beyond the voids in its features. `plan-play-v1` does look ahead; the model has to recover that from 29 numbers.
- **The labels are noisy.** The target is the points of the whole hand, which depend on the remaining cards, on the other seats and on chance, not only on this card. And 10 % of the cards in the data were random, so the rows after an exploratory card come from lines the policy would not play. The models learn the value of a card followed by `plan-play-v1`-with-noise play, not the value of following their own advice.
- **`french-52` only.** The features use the French deck; other decks throw.
- **The bid model was trained on `plan-play-v1` play.** `tree-bid-v3` learned what a bid earns when the cards are played by `plan-play-v1` (`bid-model.md` §8.1). Paired with another card player the bids are not matched to the play, so some of the loss may belong to the pairing and not to the card model. Retraining the bid model on games played with this policy was outside this work.
- **The 6-player data has a high made-bid rate** (72.0 %, §9.2), so it holds fewer examples of failed bids than the other counts.
- **Fixed recipe.** The grid and the 400-tree, 31-leaf choice were fixed in advance; the largest cell won for every model and the validation error was still falling, so a larger model was not tried. The 1.5 MB per-file cap is the other bound on size.

### 9.8 Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `generate-data: --record must be all, bids or plays` | A `--record` value other than the three modes. |
| `bid-model: run "<id>" was recorded with --record <mode>; play-extract needs --record plays` | The run is a `--record all` or `bids` dataset. Generate a `plays` run. |
| `generate-data: run "<id>" was written by schema <s>/generator <g>; this build needs 2/4` | The run is from an older generator (version 3 or below; the version is 4 since `--record plays`). Regenerate it under a new id. |
| `generate-data: run "<id>" has a different record` | You are resuming with another `--record` than the run was started with. |
| `play-train` exits 1, no `report.json` | A model has an empty split, or no grid cell fits 1,500,000 bytes. Use more data, or `--smoke` for a toy run. |
| `play-train` prints a `warning:` that a model does not beat its baseline | Expected with `--smoke` on a toy dataset. With real data it means the features or the data are wrong; `play-export` will refuse the model. |
| `play-export` refuses a model, a missing player count or regime, or a file size | Read the one `bid-model: <problem>` line; nothing was written. The full export needs data for 3, 4, 5 and 6 players, and `--datasets`/`--run-id` that point to them. |
| `play-export --smoke` says it needs `--fixture` and `--features-fixture`, or refuses a path | A smoke export must write its fixtures to new paths, never to the committed ones. |
| `play-model: …` when the app starts | A model JSON is malformed, has the wrong feature version or names, or a broken tree. The loader checks the structure, as for the bid models. |
| The play-model tests fail after editing a model JSON | The shipped files are pinned by checksum and must stay as exported; do not reformat them. A new model is a new file name. |
| `scripts/smoke-play-pipeline.sh` fails at `uv` | Install `uv` (`bid-model.md` §6). The script needs `pnpm` and `uv`. |
| Two smoke legs differ | Something now writes a timestamp or uses another thread count; the legs must be byte-identical. Check `OMP_NUM_THREADS=1`. |
