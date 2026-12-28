#!/usr/bin/env python3
"""Interactively build the backend and frontend Docker images."""

import argparse
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def prompt(label: str, default: str = "") -> str:
    suffix = f" [{default}]" if default else ""
    value = input(f"{label}{suffix}: ").strip()
    return value or default


def run(command: list[str]) -> None:
    print(f"+ {' '.join(command)}")
    result = subprocess.run(command, cwd=ROOT)
    if result.returncode != 0:
        raise SystemExit(result.returncode)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build PDF LLM Docker images")
    parser.add_argument(
        "--push",
        action="store_true",
        help="Push the built images to the registry",
    )
    parser.add_argument(
        "--no-prompt",
        action="store_true",
        help="Use local image names and default frontend settings",
    )
    parser.add_argument(
        "--paddle",
        default="cpu",
        help='PaddlePaddle build for OCR: "cpu" (default) or a CUDA one, e.g. cu129',
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    if args.no_prompt:
        registry = ""
        tag = "latest"
        api_url = "http://localhost:8000"
        app_name = "pdf-llm"
        app_version = "1.0.0"
    else:
        registry = prompt(
            "Registry/repository prefix (for example ghcr.io/your-org; blank for local)",
        ).rstrip("/")
        tag = prompt("Image tag", "latest")
        api_url = prompt("Public backend API URL", "http://localhost:8000")
        app_name = prompt("Frontend app name", "pdf-llm")
        app_version = prompt("Frontend app version", "1.0.0")

        if not args.push:
            args.push = prompt("Push images after build? [y/N]", "n").lower() in {
                "y",
                "yes",
            }

    backend_name = (
        f"{registry}/pdf-llm-backend:{tag}" if registry else f"pdf-llm-backend:{tag}"
    )
    frontend_name = (
        f"{registry}/pdf-llm-frontend:{tag}" if registry else f"pdf-llm-frontend:{tag}"
    )

    frontend_env = (
        f"VITE_API_URL={api_url}\n"
        f"VITE_APP_NAME={app_name}\n"
        f"VITE_APP_VERSION={app_version}\n"
    )
    (ROOT / "frontend" / ".env.local").write_text(frontend_env, encoding="ascii")

    run(
        [
            "docker",
            "build",
            "-f",
            "backend/Dockerfile",
            "--build-arg",
            f"PADDLE_VARIANT={args.paddle}",
            "-t",
            backend_name,
            ".",
        ]
    )
    run(
        [
            "docker",
            "build",
            "-f",
            "frontend/Dockerfile",
            "-t",
            frontend_name,
            "./frontend",
        ]
    )

    if args.push:
        run(["docker", "push", backend_name])
        run(["docker", "push", frontend_name])

    print("\nBuilt Docker images:")
    print(f"  {backend_name}")
    print(f"  {frontend_name}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nCancelled.", file=sys.stderr)
        raise SystemExit(130)
