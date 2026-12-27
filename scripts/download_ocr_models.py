#!/usr/bin/env python3
"""Pre-download (warm) PaddleOCR model weights in the Docker backend cache.

The backend service mounts a persistent ``paddleocr_cache`` Docker volume at
``/root/.paddlex`` — PaddleOCR/PaddleX's default model home. Running a
PaddleOCR initialization inside the backend container fetches the detection and
recognition weights once so subsequent container starts (and the first PDF
extraction) do not download anything at runtime.

PaddleOCR skips model files that already exist on disk, so re-running this
script only downloads missing or changed weights. Use ``--force`` to wipe the
cache and re-download everything.

Usage:
    python scripts/download_ocr_models.py
        # warm the 'en' models (skips already-cached weights)
    python scripts/download_ocr_models.py --language en,ch
        # warm English and Chinese in one run
    python scripts/download_ocr_models.py --force
        # wipe the cache and re-download all weights
    python scripts/download_ocr_models.py --build --device cuda
        # rebuild the backend image and initialize on CUDA

Environment:
    PADDLE_HOME / PADDLEX_HOME   override the model cache directory inside
                                 the container (must match the compose mount)

The cache lives in the named Docker volume ``paddleocr_cache``. Inspect it with:
    docker run --rm -v paddleocr_cache:/data alpine sh -c 'ls -la /data'
"""

import argparse
import shutil
import subprocess
import time
from collections.abc import Sequence
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
COMPOSE_SERVICE = "backend"
# Must match the volume mount in docker-compose.yml: paddleocr_cache:/root/.paddlex
PADDLEX_HOME = "/root/.paddlex"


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
        description="Warm PaddleOCR model caches before Docker deployment",
    )
    parser.add_argument(
        "--language",
        default="en",
        help="Comma-separated PaddleOCR languages to warm (default: en)",
    )
    parser.add_argument(
        "--device",
        default="cpu",
        choices=["cpu", "cuda"],
        help="Device to initialize PaddleOCR on (default: cpu)",
    )
    parser.add_argument(
        "--build",
        action="store_true",
        help="Build the backend image before warmup",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Wipe the container cache and re-download all model weights",
    )
    return parser.parse_args()


def paddleocr_init_code(language: str, device: str) -> str:
    return (
        "from paddleocr import PaddleOCR\n"
        f"PaddleOCR(\n"
        f"    lang={language!r},\n"
        f"    device={device!r},\n"
        f"    engine='paddle',\n"
        f"    use_doc_orientation_classify=False,\n"
        f"    use_doc_unwarping=False,\n"
        f"    use_textline_orientation=False,\n"
        f")\n"
        'print("PaddleOCR cache warmup completed")\n'
    ).strip()


def main() -> None:
    args = parse_args()
    started = time.perf_counter()

    if shutil.which("docker") is None:
        raise SystemExit("Docker is not available on PATH")

    if args.build:
        run(["docker", "compose", "build", COMPOSE_SERVICE], cwd=PROJECT_ROOT)

    languages = [lang.strip() for lang in args.language.split(",") if lang.strip()]
    if not languages:
        raise SystemExit("No languages specified")

    for language in languages:
        label = f"[{language}]"
        if args.force:
            print(f"{label} clearing existing cache at {PADDLEX_HOME}", flush=True)
            container_run(
                ["sh", "-c", f"rm -rf {PADDLEX_HOME}"],
                check=False,
            )

        print(
            f"{label} initializing PaddleOCR on {args.device} "
            "(existing model files are skipped)",
            flush=True,
        )
        step_started = time.perf_counter()
        container_run(["python", "-c", paddleocr_init_code(language, args.device)])
        elapsed = time.perf_counter() - step_started
        print(f"{label} warmup completed in {elapsed:.1f}s", flush=True)

    total = time.perf_counter() - started
    print(
        "PaddleOCR models are ready in the 'paddleocr_cache' Docker volume "
        f"(mounted at {PADDLEX_HOME}). Total: {total:.1f}s"
    )


if __name__ == "__main__":
    main()
