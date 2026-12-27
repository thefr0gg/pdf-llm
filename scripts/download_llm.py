#!/usr/bin/env python3
"""Download a GGUF Qwen3.5-4B model for llama.cpp."""

import argparse
import os
from pathlib import Path

from huggingface_hub import HfApi, hf_hub_download


REPOSITORY_ID = "unsloth/Qwen3.5-4B-GGUF"


def load_env_token() -> str | None:
    """Read HF_TOKEN from the project .env file if present."""
    env_path = Path(__file__).resolve().parents[1] / ".env"
    if not env_path.is_file():
        return None
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        if key.strip() == "HF_TOKEN":
            return value.strip().strip('"').strip("'")
    return None


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Download Qwen3.5-4B")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("models/gguf"),
        help="Directory for the downloaded model",
    )
    parser.add_argument(
        "--repo",
        default=REPOSITORY_ID,
        help="Hugging Face GGUF repository",
    )
    parser.add_argument(
        "--filename",
        default=None,
        help="GGUF file to download; defaults to the first Q4_K_M file",
    )
    parser.add_argument(
        "--revision",
        default="main",
        help="Hugging Face revision, branch, or commit",
    )
    parser.add_argument(
        "--token",
        default=None,
        help="Hugging Face token; defaults to HF_TOKEN in .env, then the locally configured token",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)

    token = args.token or load_env_token() or os.environ.get("HF_TOKEN")

    filename = args.filename
    if filename is None:
        files = HfApi(token=token).list_repo_files(
            repo_id=args.repo, revision=args.revision
        )
        gguf_files = [name for name in files if name.lower().endswith(".gguf")]
        preferred = [name for name in gguf_files if "q4_k_m" in name.lower()]
        candidates = preferred or gguf_files
        if not candidates:
            raise RuntimeError(f"No GGUF files found in {args.repo}")
        filename = candidates[0]

    downloaded = hf_hub_download(
        repo_id=args.repo,
        filename=filename,
        revision=args.revision,
        token=token,
        local_dir=args.output_dir,
        local_dir_use_symlinks=False,
    )
    downloaded_path = Path(downloaded)
    canonical_path = args.output_dir / "qwen3.5-4b-q4_k_m.gguf"
    if downloaded_path.resolve() != canonical_path.resolve():
        if canonical_path.exists():
            canonical_path.unlink()
        downloaded_path.replace(canonical_path)

    print(f"Downloaded {args.repo}/{filename} to {canonical_path}")


if __name__ == "__main__":
    main()
