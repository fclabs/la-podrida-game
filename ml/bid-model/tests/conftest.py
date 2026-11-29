from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from tests.helpers import REPO_ROOT


@pytest.fixture(scope="session")
def tiny_run(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, str]:
    """A real 20-game, 2-shard, 5-player `--record bids` run from the generator."""
    datasets = tmp_path_factory.mktemp("datasets")
    seats = ",".join(["baseline-v1"] * 5)
    subprocess.run(
        [
            "pnpm",
            "generate-data",
            "run",
            "--run-id",
            "t",
            "--preset",
            "argentina-fidepo",
            "--players",
            "5",
            "--games",
            "20",
            "--shard-size",
            "10",
            "--record",
            "bids",
            "--strategies",
            seats,
            "--workers",
            "1",
            "--out",
            str(datasets),
        ],  # fmt: skip
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        timeout=120,
    )
    return datasets, "t"
