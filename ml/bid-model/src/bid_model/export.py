"""``export``: the §7.6 model file, its prediction fixture and the self-check.

Also holds the serialization shared with ``train`` (``tree_arrays``,
``dump_model``, ``validate_model``) and the pure-Python tree walker.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Final

import numpy as np
import polars as pl
from sklearn.tree import DecisionTreeRegressor

from bid_model.features import FEATURE_NAMES, FEATURES_VERSION
from bid_model.io import BidModelError

__all__ = [
    "FIXTURE_ROWS",
    "MODEL_FILE",
    "MODEL_VERSION",
    "SELF_CHECK_ROWS",
    "SELF_CHECK_TOLERANCE",
    "TRAIN_FAILED_FILE",
    "dump_model",
    "export_model",
    "tree_arrays",
    "validate_model",
    "walk_tree",
]

MODEL_VERSION: Final[int] = 1
MODEL_FILE: Final[str] = "model.json"  # the chosen model inside a ``train`` out dir
TRAIN_FAILED_FILE: Final[str] = "train-failed.txt"  # FR-1544 marker
SAMPLE_FILE: Final[str] = "test-sample.parquet"
SELF_CHECK_ROWS: Final[int] = 10_000
FIXTURE_ROWS: Final[int] = 200
SELF_CHECK_TOLERANCE: Final[float] = 1e-9
_TREE_KEYS: Final[tuple[str, ...]] = ("feature", "threshold", "left", "right", "value")
_TOP_KEYS: Final[tuple[str, ...]] = (
    "model_version",
    "features_version",
    "feature_names",
    "tree",
    "calibration",
    "trained_on",
    "metrics",
)
DEFAULT_FIXTURE: Final[Path] = (
    Path(__file__).resolve().parents[4]
    / "tests"
    / "fixtures"
    / "bid-tree-predictions.json"
)


def tree_arrays(estimator: DecisionTreeRegressor) -> dict[str, list[Any]]:
    """Node-indexed arrays of a fitted tree (leaf: feature -2, left = right = -1)."""
    tree = estimator.tree_
    return {
        "feature": [int(v) for v in tree.feature],
        "threshold": [float(v) for v in tree.threshold],
        "left": [int(v) for v in tree.children_left],
        "right": [int(v) for v in tree.children_right],
        "value": [float(v) for v in tree.value[:, 0, 0]],
    }


def dump_model(model: dict[str, Any]) -> str:
    """Canonical compact JSON text of a model (one line plus a newline)."""
    return json.dumps(model, separators=(",", ":"), allow_nan=False) + "\n"


def validate_model(model: dict[str, Any]) -> None:
    """Checks a model dict against §7.6; raises ``BidModelError`` naming the problem."""
    if not isinstance(model, dict):
        raise BidModelError("model file is not a JSON object")
    missing = [key for key in _TOP_KEYS if key not in model]
    if missing:
        raise BidModelError(f"model is missing field {missing[0]}")
    if model["model_version"] != MODEL_VERSION:
        raise BidModelError(f"model_version {model['model_version']} is not 1")
    if model["features_version"] != FEATURES_VERSION:
        raise BidModelError(
            f"features_version {model['features_version']} differs from "
            f"{FEATURES_VERSION}"
        )
    if model["feature_names"] != list(FEATURE_NAMES):
        raise BidModelError("feature_names differ from the §7.5 names")
    tree = model["tree"]
    if not isinstance(tree, dict) or any(key not in tree for key in _TREE_KEYS):
        raise BidModelError("tree must have feature, threshold, left, right, value")
    sizes = {len(tree[key]) for key in _TREE_KEYS}
    if len(sizes) != 1 or 0 in sizes:
        raise BidModelError("tree arrays must be non-empty and of equal length")
    n_nodes = sizes.pop()
    for node in range(n_nodes):
        feature, left, right = (
            tree["feature"][node],
            tree["left"][node],
            tree["right"][node],
        )
        if feature == -2:
            if left != -1 or right != -1:
                raise BidModelError(f"leaf {node} must have left = right = -1")
        elif not (
            0 <= feature < len(FEATURE_NAMES)
            and node < left < n_nodes
            and node < right < n_nodes
        ):
            raise BidModelError(f"node {node} has an invalid feature or children")
    if not isinstance(model["calibration"], dict):
        raise BidModelError("calibration must be an object")
    trained_on = model["trained_on"]
    for key in ("runs", "rows", "seed", "sklearn", "numpy"):
        if not isinstance(trained_on, dict) or key not in trained_on:
            raise BidModelError(f"trained_on is missing {key}")
    for key in ("test_mse", "test_mae", "test_hit_rate"):
        if not isinstance(model["metrics"], dict) or key not in model["metrics"]:
            raise BidModelError(f"metrics is missing {key}")


def walk_tree(model: dict[str, Any], features: np.ndarray) -> np.ndarray:
    """Pure-Python walk of the exported tree over the rows of ``features``.

    Compares ``float32(x) <= threshold`` (scikit-learn casts to float32; the
    threshold stays float64), so the result equals ``predict``.
    """
    tree = model["tree"]
    feature, threshold = tree["feature"], tree["threshold"]
    left, right, value = tree["left"], tree["right"], tree["value"]
    out = np.empty(features.shape[0], dtype=np.float64)
    for i in range(features.shape[0]):
        row = [float(np.float32(x)) for x in features[i]]
        node = 0
        while feature[node] != -2:
            node = left[node] if row[feature[node]] <= threshold[node] else right[node]
        out[i] = value[node]
    return out


def _fail(paths: list[Path], message: str) -> BidModelError:
    for path in paths:
        path.unlink(missing_ok=True)
    return BidModelError(message)


def export_model(
    model_dir: Path,
    out: Path,
    fixture: Path = DEFAULT_FIXTURE,
    smoke: bool = False,
) -> int:
    """Writes the model file and the fixture; returns the number of self-checked rows.

    The self-check reloads the written file and compares its own evaluation of the
    ``test-sample.parquet`` rows with scikit-learn's stored predictions; any
    mismatch deletes both outputs and raises ``BidModelError``.
    """
    marker = model_dir / TRAIN_FAILED_FILE
    if marker.exists():
        raise BidModelError(
            f"refusing to export: {marker.read_text(encoding='utf-8').strip()}"
        )
    model_path, sample_path = model_dir / MODEL_FILE, model_dir / SAMPLE_FILE
    if not model_path.is_file() or not sample_path.is_file():
        raise BidModelError(f"{model_dir} has no trained model (run train first)")
    model = json.loads(model_path.read_text(encoding="utf-8"))
    validate_model(model)
    sample = pl.read_parquet(sample_path)
    if sample.height < SELF_CHECK_ROWS and not smoke:
        raise BidModelError(
            f"test-sample.parquet has {sample.height} rows; need {SELF_CHECK_ROWS} "
            "(--smoke relaxes this)"
        )
    features = sample.select(FEATURE_NAMES).cast(pl.Float64).to_numpy()
    expected = sample["prediction"].to_numpy()

    rows = [
        {
            "features": [_number(v) for v in features[i]],
            "prediction": float(expected[i]),
        }
        for i in range(min(FIXTURE_ROWS, sample.height))
    ]
    fixture_text = json.dumps(
        {"features_version": FEATURES_VERSION, "rows": rows},
        separators=(",", ":"),
        allow_nan=False,
    )
    outputs = [out, fixture]
    for path in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(dump_model(model), encoding="utf-8")
    fixture.write_text(fixture_text + "\n", encoding="utf-8")

    try:
        reloaded = json.loads(out.read_text(encoding="utf-8"))
        validate_model(reloaded)
    except BidModelError as exc:
        raise _fail(outputs, str(exc)) from exc
    actual = walk_tree(reloaded, features)
    worst = float(np.max(np.abs(actual - expected))) if sample.height else 0.0
    if worst > SELF_CHECK_TOLERANCE:
        raise _fail(
            outputs,
            f"self-check failed: exported tree differs from predict by {worst:.3g}",
        )
    return sample.height


def _number(value: float) -> int | float:
    return (
        int(value) if float(value).is_integer() and abs(value) < 2**53 else float(value)
    )
