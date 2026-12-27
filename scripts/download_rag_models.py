#!/usr/bin/env python3
"""Pre-download (warm) the RAG embedding model in the Docker backend cache.

The backend service sets ``HF_HOME=/app/data/hf-cache`` (inside the persistent
``llm_data`` Docker volume), so the sentence-transformers weights downloaded
by this script survive container restarts. Run it after ``docker compose
build`` so the first PDF extraction does not download anything at runtime.

Usage:
    python scripts/download_rag_models.py
        # download the model configured in .env (RAG_EMBEDDING_MODEL)
    python scripts/download_rag_models.py --build
        # rebuild the backend image first

Environment:
    RAG_EMBEDDING_MODEL / RAG_EMBEDDING_DIMENSIONS / RAG_DEVICE
        override the model, expected vector dimensions, and device. These
        must match the backend service environment (they come from .env).

The weights live in the named Docker volume ``llm_data``. Inspect them with:
    docker run --rm -v llm_data:/data alpine sh -c 'ls -la /data/hf-cache'
"""

import argparse
import shutil
import subprocess
import time
from collections.abc import Sequence
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
COMPOSE_SERVICE = "backend"

WARMUP_CODE = (
    "from backend.rag.embeddings import warmup_embedding_model\n"
    "warmup_embedding_model()\n"
)


def run(
    command: Sequence[str], *, cwd: Path, check: bool = True
) -> subprocess.CompletedProcess:
    print(f"$ {' '.join(command)}", flush=True)
    return subprocess.run(command, cwd=cwd, check=check)


def container_run(
    command: Sequence[str], *, check: bool = True
) -> subprocess.CompletedProcess:
    """Run a command inside the backend service container (no deps, thrown away after)."""
    return run(
        [
            "docker",
            "compose",
            "run",
            "--rm",
            "--no-deps",
            COMPOSE_SERVICE,
        ]
        + list(command),
        cwd=PROJECT_ROOT,
        check=check,
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Warm the RAG embedding model cache before Docker deployment",
    )
    parser.add_argument(
        "--build",
        action="store_true",
        help="Build the backend image before warmup",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    started = time.perf_counter()

    if shutil.which("docker") is None:
        raise SystemExit("Docker is not available on PATH")

    if args.build:
        run(["docker", "compose", "build", COMPOSE_SERVICE], cwd=PROJECT_ROOT)

    print(
        "Loading the embedding model inside the backend container "
        "(downloads only missing weights)",
        flush=True,
    )
    step_started = time.perf_counter()
    container_run(["python", "-c", WARMUP_CODE])
    elapsed = time.perf_counter() - step_started
    print(f"Embedding model warmup completed in {elapsed:.1f}s")

    total = time.perf_counter() - started
    print(
        "RAG embedding model is ready in the 'llm_data' Docker volume "
        f"(mounted at /app/data, HF_HOME=/app/data/hf-cache). Total: {total:.1f}s"
    )


if __name__ == "__main__":
    main()
