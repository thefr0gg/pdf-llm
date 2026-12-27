#!/usr/bin/env python3
"""Convert a Hugging Face model to GGUF with llama.cpp."""

import argparse
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Convert a Hugging Face model to GGUF")
    parser.add_argument(
        "--model-dir",
        type=Path,
        default=ROOT / "models" / "Qwen3.5-4B",
        help="Hugging Face model directory",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "models" / "gguf" / "qwen3.5-4b-f16.gguf",
        help="Output GGUF file",
    )
    parser.add_argument(
        "--converter",
        type=Path,
        default=ROOT / "llama.cpp" / "convert_hf_to_gguf.py",
        help="Path to llama.cpp's convert_hf_to_gguf.py",
    )
    parser.add_argument(
        "--outtype",
        choices=("f32", "f16", "bf16"),
        default="f16",
        help="GGUF tensor data type (default: f16)",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    model_dir = args.model_dir.resolve()
    converter = args.converter.resolve()
    output = args.output.resolve()

    if not model_dir.is_dir():
        raise SystemExit(f"Model directory does not exist: {model_dir}")
    if not converter.is_file():
        raise SystemExit(
            f"llama.cpp converter not found: {converter}\n"
            "Pass its location with --converter."
        )

    output.parent.mkdir(parents=True, exist_ok=True)
    command = [
        sys.executable,
        str(converter),
        str(model_dir),
        "--outfile",
        str(output),
        "--outtype",
        args.outtype,
    ]
    subprocess.run(command, check=True)
    print(f"Converted {model_dir} to {output}")


if __name__ == "__main__":
    main()
