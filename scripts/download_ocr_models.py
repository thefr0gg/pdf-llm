#!/usr/bin/env python3
"""Pre-download PaddleOCR model weights in the Docker backend cache."""

import argparse
import shutil
import subprocess
import sys
from pathlib import Path


def run(command: list[str], *, cwd: Path) -> None:
    print(f"$ {' '.join(command)}", flush=True)
    subprocess.run(command, cwd=cwd, check=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Warm PaddleOCR model caches before Docker deployment"
    )
    parser.add_argument("--language", default="en", help="PaddleOCR language (default: en)")
    parser.add_argument("--skip-build", action="store_true", help="Reuse the existing backend image")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    project_root = Path(__file__).resolve().parents[1]

    if shutil.which("docker") is None:
        raise SystemExit("Docker is not available on PATH")

    if not args.skip_build:
        run(["docker", "compose", "build", "backend"], cwd=project_root)

    code = """
from paddleocr import PaddleOCR

PaddleOCR(
    lang=__LANGUAGE__,
    device="cpu",
    engine="paddle",
    use_doc_orientation_classify=False,
    use_doc_unwarping=False,
    use_textline_orientation=False,
)
print("PaddleOCR cache warmup completed")
""".replace("__LANGUAGE__", repr(args.language)).strip()

    run(
        [
            "docker",
            "compose",
            "run",
            "--rm",
            "--no-deps",
            "backend",
            sys.executable,
            "-c",
            code,
        ],
        cwd=project_root,
    )

    print("PaddleOCR models are ready in the paddleocr_cache Docker volume")


if __name__ == "__main__":
    main()
