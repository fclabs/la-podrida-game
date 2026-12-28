# Spec 22: Deeper card-play search (`plan-play-v3`)

Status: DRAFT · Last updated: 2026-12-27

## 1. Purpose

After bidding, an AI seat should play the card that gives it the most points for the hand. The seated policy, `plan-play-v1`, already scores every legal card by playing the hand out on imagined deals, but it uses a small work budget (close to 8 deals in most mid-hand decisions) and imagines every seat playing the simple `to-bid-v1` rule. This spec adds `plan-play-v3`: the same search with a much larger budget (p95 decision time at most 100 ms, within the 500 ms move limit) and the better `rollout-v2` rule for the imagined seats. It replaces `plan-play-v1` in `argentina-fidepo` only if it beats it head-to-head. Players of the default game get a stronger opponent.

Two earlier attempts did not beat `plan-play-v1`: `plan-play-v2` (importance weighting of imagined deals was the harmful part; without it the result was slightly positive with 3 and 4 players) and `split-play-v1` (a learned model with no look-ahead).

## 2. Scope

**In**
- A new play policy `plan-play-v3`, registered next to the existing ones.
- A head-to-head mode in `pnpm eval-plays`, with parallel workers.
- Choosing and freezing the work budget by measurement.
- The gate evaluation and, if it is met, seating in `argentina-fidepo` (a separate pull request, merged after the registering release is deployed, BR-2207).
- Documentation in `docs/card-play-model.md` and `docs/deployment.md`.

**Out**
- Objectives other than the seat's own hand points (no opponent point margin, no game standings).
- Inferring cards from bids, and any weighting of imagined deals.
- Learned card-play models.
- Retraining any bid model (a later spec).
- Search limited by a clock.
- Evaluating or seating `spain-ludoteka`, `gamerules`, `mexico-bazas`.
- Changes to engine rules, `PlayKnowledge`, `PlayerView`, the HTTP API, the UI or stored data schemas.
- Any change to the behaviour of an existing strategy or policy.

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| AI seat | A seat running `<bid>+plan-play-v3` | Sees only its own view and `PlayKnowledge` |
| Human player | Plays against AI seats | Unchanged |
| Developer | Tunes, evaluates and releases the policy | Runs the scripts, changes seating |

## 4. Functional requirements

**FR-2201 (Must): Every legal card is scored.**
Given a playing decision with at least two legal cards and recorded history, when `plan-play-v3` chooses, then it scores every legal card by playing the hand out to its end on each of K imagined deals, the same K deals for every card. A card's score is the mean of `knowledge.points(bid, final tricks)` of the deciding seat.

**FR-2202 (Must): Best card.**
Given the scores, when the policy chooses, then it returns the card with the highest score; on an exact tie, the first of the tied moves in the order given.

**FR-2203 (Must): Imagined play.**
Given an imagined deal, when the rest of the hand is played out, then every seat, the deciding seat included, plays the `rollout-v2` rule exactly as released in `plan-play-v2`.

**FR-2204 (Must): Unweighted deals.**
Given a decision, when imagined deals are drawn, then they are the first K results of the existing tracker's `sample` on the seat's `rng`, each counted once, with no weighting or resampling.

**FR-2205 (Must): Work budget.**
Given L legal cards and R cards left in all hands, then `K = clamp(floor(ROLLOUT_WORK_V3 / (L × R)), 32, 2048)`.

**FR-2206 (Must): Forced move.**
Given one legal card, when the policy chooses, then it returns it without reading `rng`.

**FR-2207 (Must): No history.**
Given `knowledge.playedTricks === null` and at least two legal cards, when the policy chooses, then it returns the `to-bid-v1` card.

**FR-2208 (Must): Registration.**
Given the name `<bid>+plan-play-v3` with a registered bid strategy, when `getStrategy` is called, then it returns a composite that bids with `<bid>` and plays with `plan-play-v3`.

**FR-2209 (Should): Other presets by name.**
Given a preset with any supported deck, when a whole game is simulated with `random+plan-play-v3`, then it completes without error.

**FR-2210 (Must): Head-to-head evaluation.**
Given `pnpm eval-plays --mode head-to-head --preset argentina-fidepo --bid B --baseline P --candidate C`, when it runs game i with N players and seed `<prefix>-<i>`, then it plays the game twice on the same deals: once with every seat on `B+P`, once with seat `i mod N` on `B+C` and the rest on `B+P`. Without `--mode`, the output and behaviour are as before. Head-to-head requires `--preset argentina-fidepo` and rejects `--ablate`; otherwise it prints one `eval-plays: ...` line to stderr and exits 1 with nothing on stdout.

**FR-2211 (Must): Head-to-head report.**
Given a head-to-head run, then for each player count it prints, for seat `i mod N` only: made-bid rate and points per game in both arms, the paired differences (candidate arm minus baseline arm) with 95 % intervals over games, and the p50 and p95 decision time of the candidate over decisions with at least two legal cards.

**FR-2212 (Must): Parallel evaluation.**
Given `--workers W` (integer ≥ 1, default 1), when an evaluation runs, then games are spread over W workers. A value that is not an integer ≥ 1 prints one `eval-plays: ...` line to stderr and exits 1 with nothing on stdout. If any worker fails, the run prints one `eval-plays: ...` line to stderr, exits 1 and prints no gate line.

**FR-2213 (Must): Gate line.**
Given a head-to-head run of `--bid tree-bid-v5-hybrid --baseline plan-play-v1 --candidate plan-play-v3` with all four player counts and at least 1,000 games each, then it prints `gate: met` only when at every count the lower end of the points interval is above 0 and the made-bid difference is ≥ 0; otherwise `gate: not met` with the failing counts. A run of that bid and pair with fewer counts or games prints `gate: not evaluated (partial run)`. Any other bid or pair prints no gate line.

## 5. Business rules

**BR-2201: Released names never change.** `plan-play-v1`, `plan-play-v2` and every other registered name choose the same cards as before this spec. Rationale: games replay from seed. No exceptions.

**BR-2202: Fixed work, no clock.** Given the same view, moves, knowledge and `rng`, `plan-play-v3` returns the same card on every machine. It never reads a clock or `Math.random`.

**BR-2203: No cheating.** The policy uses only the view and `PlayKnowledge`. Imagined hands are never stored, logged or returned by the API.

**BR-2204: Choosing the budget.** `ROLLOUT_WORK_V3` is the largest of 10,000, 20,000, 40,000, 80,000, 160,000 and 320,000 that meets both NFR-2201 and NFR-2202. NFR-2201 is measured with `pnpm eval-plays --mode head-to-head --preset argentina-fidepo --bid tree-bid-v5-hybrid --baseline plan-play-v1 --candidate plan-play-v3 --games 100 --seed-prefix tune-h2h --workers 1`. The measurements are committed, and the value is frozen before the gate run. If no value meets both, work stops and goes to the user. After release, a different value is a new policy name.

**BR-2205: One gate run.** The gate run uses bid `tree-bid-v5-hybrid`, 1,000 games per count and seed prefix `gate-h2h-v3`, which is used for nothing else. Its output is committed verbatim. Exception: a run that crashed before printing the gate line may be restarted with the same flags.

**BR-2206: Seating follows evidence.** `argentina-fidepo` AI seats become `tree-bid-v5-hybrid+plan-play-v3` only when the committed gate run says `gate: met` and NFR-2201 and NFR-2202 hold. Otherwise the policy stays registered and unseated, and seating is unchanged. A test fails if `plan-play-v3` is seated without a committed `gate: met`; an unseated policy never fails it, whatever the output says. In `argentina-fidepo` this replaces the spec 20 test's requirement that the play part be `plan-play-v1`.

**BR-2207: Two releases.** `plan-play-v3` is deployed registered in one release and seated in a later one, so that rolling back the seating never leaves a stored game naming an unknown policy.

**BR-2208: Simulation cost limit.** The 6× `pnpm simulate` limit of spec 17 does not apply to `plan-play-v3`. It still applies to `plan-play-v1`.

## 6. Non-functional requirements

Reference machine: 10-core Apple M1 Max, 64 GB, Node 24.

- **NFR-2201:** p95 decision time of `plan-play-v3` ≤ 100 ms at each of 3, 4, 5 and 6 players, over decisions with at least two legal cards, one worker.
- **NFR-2202:** p95 time to process one human move (bid or card) in a 6-player game, all AI moves up to the human's next turn included, ≤ 500 ms (the target of `docs/architecture.md` §1.2). Measured in process through `GameService` with the file store, over at least 20 six-player `argentina-fidepo` games, one process at a time. The five AI seats are `tree-bid-v5-hybrid+plan-play-v3`, set by the measurement harness through a `GameService` dependency whose default is the seated strategy. The human seat is driven by `tree-bid-v5-hybrid+to-bid-v1`. The bytes `GameService` reads as random for game i are derived deterministically from `tune-h2h-<i>`, so a repeated measurement plays the same games.
- **NFR-2203:** The gate run finishes in ≤ 12 h with `--workers 8`.
- **NFR-2204:** `pnpm test:sim` takes at most 5 minutes longer than before this spec. It gains only the games of VC-2209; its composite list is unchanged. Existing `pnpm test` tests that play whole default-preset games may inject another strategy or raise their timeouts; tests of which strategy is seated still check the real one.
- **NFR-2205:** No new entry in `package.json` `dependencies`.

## 7. Data & interfaces

- `PLAY_POLICY_NAMES` gains `plan-play-v3`. `STRATEGY_NAMES` is unchanged.
- `pnpm eval-plays` gains `--mode whole-table|head-to-head` (default `whole-table`) and `--workers W`. An unknown mode is an invalid flag, handled like an invalid `--workers`.
- Reused unchanged: `PlayKnowledge` and the tracker (`specs/17-card-play-model-frozen.md`), the `rollout-v2` rule (`src/players/policies/rollout-v2.ts`) and its optimized rollout loop (`rolloutV2Fast` in `src/players/policies/plan-play-v2.ts`).
- `SeatInfo.strategy` stores the composite name; its schema is unchanged.

## 8. Verification criteria

```
VC-2201: Fixed views with 2 or more legal cards → the score of every legal card equals that of a plain reference rollout using rollout-v2 on the same deals.
VC-2202: A position where one card scores strictly highest → that card. Two cards tied for highest → the first of them in the given order.
VC-2203: A position where to-bid-v1 and rollout-v2 opponents lead to different final tricks → the score matches the rollout-v2 outcome.
VC-2204: Given a seed → the deals used equal, in order, the first K results of tracker.sample with that seed.
VC-2205: (L × R) giving a quotient below 32, inside the range, and above 2048 → K is 32, the quotient, 2048.
VC-2206: One legal card with an rng that throws when read → the card is returned.
VC-2207: playedTricks = null with 2 or more legal cards → the to-bid-v1 card.
VC-2208: tree-bid-v5-hybrid+plan-play-v3 → resolves; its bids equal tree-bid-v5-hybrid's. An unknown bid part → UnknownStrategyError.
VC-2209: A spanish-40 game with random+plan-play-v3 at 3 and 6 players → completes.
VC-2210: A head-to-head run with candidate = baseline → every paired difference is exactly 0, and seat i mod N is the one reported.
VC-2211: A 20-game head-to-head run → all FR-2211 columns are present for the requested counts.
VC-2212: The same run with --workers 1 and --workers 4 → identical output apart from decision times. --workers 0, --mode foo, head-to-head without --preset argentina-fidepo or with --ablate → one stderr line, exit 1, empty stdout. A failing worker → one stderr line, exit 1, no gate line.
VC-2213: Synthetic results: all counts passing → met; one count with interval lower end 0 → not met, naming it; negative made-bid difference → not met; 3 counts or 999 games → not evaluated; another bid or policy pair → no gate line.
VC-2214: (BR-2201) The existing golden and determinism tests of earlier strategies pass unmodified.
VC-2215: (BR-2202) 50 recorded decisions replayed twice → identical cards, equal to the committed golden file.
VC-2216: (BR-2203) A game played with plan-play-v3 → stored state and API responses contain no field absent from a plan-play-v1 game.
VC-2217: (BR-2204) The committed tuning output shows the chosen value meets NFR-2201 and NFR-2202 and the next larger candidate, if any, fails one of them.
VC-2218: (BR-2205) The committed gate output shows bid tree-bid-v5-hybrid, 1,000 games per count and prefix gate-h2h-v3.
VC-2219: (BR-2206) plan-play-v3 seated with a `gate: not met` text → the test fails; unseated with a `gate: met` text → it passes; other presets stay random.
VC-2220: (BR-2207) The release that registers plan-play-v3 seats no game with it, and docs/deployment.md states the order.
VC-2221: (BR-2208) The plan-play-v1 simulate ratio is still ≤ 6×.
VC-2222: (NFRs) The committed measurements on the reference machine meet NFR-2201 to NFR-2204, and package.json dependencies are unchanged.
```

## 9. Open Questions

None.

## 10. Assumptions

- A production server slower than the reference machine will think proportionally longer; NFR-2201 and NFR-2202 are checked only on the reference machine.
- A card decision blocks the server process while it runs; the expected number of concurrent games is small enough for this to be acceptable.
- `tree-bid-v5-hybrid` learned from `plan-play-v1` play, so its bids may undervalue `plan-play-v3`. The gate measures card play with those bids.
- A larger budget is expected to help, but no existing measurement proves it. The gate may not be met.
