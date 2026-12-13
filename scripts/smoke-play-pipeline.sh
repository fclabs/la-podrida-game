#!/usr/bin/env bash
# End-to-end smoke of the card-play training pipeline (spec 20 VC-2027, NFR-2005):
#   generate-data run --record plays -> play-extract -> play-train --smoke -> play-export --smoke
# at toy scale (3 players, 20 games), everything inside one temp directory. Extract, train and
# export run twice with OMP_NUM_THREADS=1 and the results are compared byte for byte.
#
# Usage: scripts/smoke-play-pipeline.sh [work-dir]   (default: a new mktemp directory, kept)
# Prints the work directory on the last line ("smoke-play-pipeline: OK <dir>"); the model files
# are <dir>/run-a/models/play-{trump,notrump,single}-v1.json. Needs pnpm and uv.
set -euo pipefail

cd "$(dirname "$0")/.."
REPO="$(pwd)"
WORK="${1:-$(mktemp -d "${TMPDIR:-/tmp}/play-pipeline-smoke.XXXXXX")}"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
DS="$WORK/datasets"
RUN_ID="smoke-plays"
EXPLORE="tree-bid-v3+plan-play-v1-explore"
export OMP_NUM_THREADS=1

step() { echo "smoke-play-pipeline: $*"; }

step "generate (3 players, 20 games, --record plays) into $DS"
pnpm --silent generate-data run --run-id "$RUN_ID" --preset argentina-fidepo --players 3 \
  --games 20 --shard-size 10 --record plays --workers 1 \
  --strategies "$EXPLORE,$EXPLORE,$EXPLORE" --out "$DS"
pnpm --silent generate-data validate --run-id "$RUN_ID" --out "$DS"

cd "$REPO/ml/bid-model"
for leg in run-a run-b; do
  L="$WORK/$leg"
  mkdir -p "$L"
  step "$leg: play-extract"
  uv run bid-model play-extract --run-id "$RUN_ID" --datasets "$DS" --out "$L/features"
  step "$leg: play-train --smoke"
  uv run bid-model play-train --features "$L/features" --out "$L/trained" --run-id "$RUN_ID" --smoke
  step "$leg: play-export --smoke"
  uv run bid-model play-export --smoke --model "$L/trained" --out-dir "$L/models" \
    --run-id "$RUN_ID" --datasets "$DS" \
    --fixture "$L/predictions.json" --features-fixture "$L/features-fixture.json"
done

for f in play-trump-v1.json play-notrump-v1.json play-single-v1.json; do
  test -s "$WORK/run-a/models/$f" || { echo "smoke-play-pipeline: missing $f" >&2; exit 1; }
done

step "reproducibility: run-a vs run-b (OMP_NUM_THREADS=1)"
diff -r "$WORK/run-a/features" "$WORK/run-b/features"
diff -r "$WORK/run-a/trained" "$WORK/run-b/trained"
diff -r "$WORK/run-a/models" "$WORK/run-b/models"
cmp "$WORK/run-a/predictions.json" "$WORK/run-b/predictions.json"
cmp "$WORK/run-a/features-fixture.json" "$WORK/run-b/features-fixture.json"
(cd "$WORK" && shasum -a 256 run-a/features/*.parquet run-a/models/*.json run-b/features/*.parquet run-b/models/*.json)

step "OK $WORK"
