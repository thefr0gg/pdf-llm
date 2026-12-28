#!/usr/bin/env python3
"""Download the models the stack needs.

    python scripts/download_models.py                 # llm, ocr and rag
    python scripts/download_models.py llm --repo owner/name-GGUF
    python scripts/download_models.py ocr --language fr,en
    poetry run python scripts/download_models.py rag --local   # for devp
    python scripts/download_models.py ocr rag --build

``llm`` saves a GGUF file for llama.cpp on this machine (needs huggingface-hub).
``ocr`` and ``rag`` run in a throwaway backend container, so the weights land in
the Docker volumes the service mounts (``paddleocr_cache`` and ``llm_data``).
Weights already there are not downloaded again. The embedding model and its
device come from the backend's environment (``RAG_EMBEDDING_MODEL`` and
``RAG_DEVICE`` in ``.env``). ``rag --local`` puts the embedding model in this
machine's Hugging Face cache instead, for a backend that runs outside Docker.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGETS = ("llm", "ocr", "rag")
SERVICE = "backend"
# Must match the volume mount in docker-compose.yml.
PADDLEX_HOME = "/root/.paddlex"


def compose(*arguments: str) -> None:
    command = ["docker", "compose", *arguments]
    print(f"$ {' '.join(command)}", flush=True)
    subprocess.run(command, cwd=ROOT, check=True)


def in_backend(*command: str) -> None:
    compose("run", "--rm", "--no-deps", SERVICE, *command)


def env_token() -> str | None:
    """HF_TOKEN from the project's .env file, if present."""
    env = ROOT / ".env"
    if not env.is_file():
        return None
    for line in env.read_text(encoding="utf-8").splitlines():
        key, _, value = line.strip().partition("=")
        if key.strip() == "HF_TOKEN":
            return value.strip().strip("\"'")
    return None


def download_llm(args: argparse.Namespace) -> None:
    from huggingface_hub import HfApi, hf_hub_download

    token = args.token or env_token() or os.environ.get("HF_TOKEN")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    filename = args.filename
    if filename is None:
        files = HfApi(token=token).list_repo_files(args.repo, revision=args.revision)
        gguf = [name for name in files if name.lower().endswith(".gguf")]
        candidates = [name for name in gguf if "q4_k_m" in name.lower()] or gguf
        if not candidates:
            raise SystemExit(f"No GGUF files found in {args.repo}")
        filename = candidates[0]

    downloaded = Path(
        hf_hub_download(
            repo_id=args.repo,
            filename=filename,
            revision=args.revision,
            token=token,
            local_dir=args.output_dir,
        )
    )
    # The name docker-compose.yml loads.
    target = args.output_dir / "qwen3.5-4b-q4_k_m.gguf"
    if downloaded.resolve() != target.resolve():
        downloaded.replace(target)
    print(f"Downloaded {args.repo}/{filename} to {target}")


def download_ocr(args: argparse.Namespace) -> None:
    languages = [code.strip() for code in args.language.split(",") if code.strip()]
    if not languages:
        raise SystemExit("No languages specified")
    if args.force:  # once, so one language does not wipe another
        in_backend("sh", "-c", f"rm -rf {PADDLEX_HOME}/*")
    for language in languages:
        in_backend(
            "python",
            "-c",
            "from paddleocr import PaddleOCR\n"
            f"PaddleOCR(lang={language!r}, device='cpu', engine='paddle',\n"
            "    use_doc_orientation_classify=False, use_doc_unwarping=False,\n"
            "    use_textline_orientation=False)\n",
        )
    print("OCR models are ready in the 'paddleocr_cache' volume")


def download_rag(args: argparse.Namespace) -> None:
    if args.local:
        sys.path.insert(0, str(ROOT / "backend"))
        from backend.rag.embeddings import warmup_embedding_model

        warmup_embedding_model()
        print("The embedding model is ready on this machine")
        return
    in_backend(
        "python",
        "-c",
        "from backend.rag.embeddings import warmup_embedding_model\n"
        "warmup_embedding_model()\n",
    )
    print("The embedding model is ready in the 'llm_data' volume")


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("targets", nargs="*", help="llm, ocr, rag (default: all three)")

    llm = parser.add_argument_group("llm")
    llm.add_argument("--output-dir", type=Path, default=ROOT / "models" / "gguf")
    llm.add_argument("--repo", default="unsloth/Qwen3.5-4B-GGUF")
    llm.add_argument("--filename", help="default: the first Q4_K_M file")
    llm.add_argument("--revision", default="main")
    llm.add_argument("--token", help="default: HF_TOKEN from .env or the environment")

    ocr = parser.add_argument_group("ocr")
    ocr.add_argument("--language", default="fr", help="comma-separated (default: fr)")
    ocr.add_argument("--force", action="store_true", help="wipe the OCR cache first")

    rag = parser.add_argument_group("rag")
    rag.add_argument("--local", action="store_true", help="warm it here, not in Docker")

    docker = parser.add_argument_group("ocr and rag")
    docker.add_argument("--build", action="store_true", help="build the image first")

    args = parser.parse_args()
    targets = args.targets or list(TARGETS)
    unknown = [name for name in targets if name not in TARGETS]
    if unknown:
        parser.error(f"unknown target: {', '.join(unknown)}")

    in_docker = {"ocr"} if args.local else {"ocr", "rag"}
    if in_docker & set(targets):
        if shutil.which("docker") is None:
            raise SystemExit("Docker is not available on PATH")
        if args.build:
            compose("build", SERVICE)
    for name in targets:
        {"llm": download_llm, "ocr": download_ocr, "rag": download_rag}[name](args)


if __name__ == "__main__":
    main()
