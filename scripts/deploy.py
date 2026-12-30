#!/usr/bin/env python3
"""Interactively configure and deploy the Docker Compose stack."""

import argparse
import os
import secrets
import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
# Template values that must never be kept as a signing key.
PLACEHOLDER_SECRETS = {"", "change-me-in-prod"}


def env_value(line: str) -> tuple[str, str] | None:
    """Return the key and value of an assignment line, without inline comments."""
    if line.lstrip().startswith("#") or "=" not in line:
        return None
    key, value = line.split("=", 1)
    value = value.strip()
    if value[:1] in {'"', "'"} and value[1:].find(value[0]) >= 0:
        value = value[1 : value.index(value[0], 1)]
    else:
        value = value.split(" #", 1)[0].rstrip()
    return key.strip(), value


def read_env(path: Path) -> dict[str, str]:
    if not path.is_file():
        return {}
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    return dict(pair for line in lines if (pair := env_value(line)))


def write_private(path: Path, text: str) -> None:
    """Write a file holding secrets, readable by its owner only."""
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT, 0o600)
    with open(descriptor, "w", encoding="utf-8") as handle:
        # An existing file keeps its old mode unless it is changed.
        os.chmod(path, 0o600)
        handle.truncate()
        handle.write(text)


def merge_env(text: str, updates: dict[str, str], defaults: dict[str, str]) -> str:
    """Apply updates, add missing defaults, and leave every other line alone."""
    lines = []
    present = set()
    for line in text.splitlines():
        pair = env_value(line)
        if pair:
            key, value = pair
            present.add(key)
            if key in updates and updates[key] != value:
                line = f"{key}={updates[key]}"
        lines.append(line)
    missing = {**defaults, **updates}
    lines += [f"{key}={value}" for key, value in missing.items() if key not in present]
    return "\n".join(lines) + "\n"


def detect_nvidia_gpus() -> list[str]:
    """Return one line per NVIDIA GPU, or an empty list when none is usable.

    Other vendors' GPUs are ignored, so a host that mixes them still deploys on
    the NVIDIA ones.
    """
    if not shutil.which("nvidia-smi"):
        return []
    try:
        result = subprocess.run(
            ["nvidia-smi", "--query-gpu=index,name,memory.total", "--format=csv,noheader"],
            capture_output=True,
            text=True,
            timeout=15,
        )
    except (OSError, subprocess.SubprocessError):
        return []
    if result.returncode != 0:
        return []
    return [line.strip() for line in result.stdout.splitlines() if line.strip()]


def prompt(label: str, default: str = "") -> str:
    suffix = f" [{default}]" if default else ""
    value = input(f"{label}{suffix}: ").strip()
    return value or default


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Deploy PDF LLM with Docker Compose")
    parser.add_argument(
        "--no-build",
        action="store_true",
        help="Deploy existing images without rebuilding",
    )
    parser.add_argument(
        "--no-prompt",
        action="store_true",
        help="Keep the current settings, or use development defaults",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    env_path = ROOT / ".env"
    current = read_env(env_path)

    gpus = detect_nvidia_gpus()
    if gpus:
        print(f"Detected {len(gpus)} NVIDIA GPU(s), deploying on GPU:")
        for gpu in gpus:
            print(f"  - {gpu}")
    else:
        print("No NVIDIA GPU detected, deploying on CPU.")
    # NVIDIA GPUs win over any other accelerator and over the CPU.
    gpu_image = "ghcr.io/ggml-org/llama.cpp:server-cuda"
    default_image = gpu_image if gpus else gpu_image.removesuffix("-cuda")
    default_layers = "-1" if gpus else "0"

    def setting(key: str, label: str, default: str, secret: bool = False) -> str:
        value = current.get(key, default)
        if args.no_prompt:
            return value
        if secret and key in current:
            # Do not echo a configured secret to the terminal.
            return input(f"{label} [keep current]: ").strip() or value
        return prompt(label, value)

    updates = {
        key: setting(key, label, default, secret)
        for key, label, default, secret in (
            ("DB_NAME", "PostgreSQL database name", "webapp", False),
            ("DB_USER", "PostgreSQL user", "webapp", False),
            ("DB_PASSWORD", "PostgreSQL password", "webapp", True),
            ("DB_EXTERNAL_PORT", "Host port for PostgreSQL", "5432", False),
            ("BACKEND_EXTERNAL_PORT", "Host port for backend", "8000", False),
            ("FRONTEND_EXTERNAL_PORT", "Host port for frontend", "3000", False),
            ("LLAMA_EXTERNAL_PORT", "Host port for llama.cpp", "8080", False),
            (
                "LLAMA_MODEL_PATH_IN_CONTAINER",
                "llama.cpp model path in container",
                "/models/qwen3.5-4b-q4_k_m.gguf",
                False,
            ),
            (
                "LLAMA_IMAGE",
                "llama.cpp Docker image",
                default_image,
                False,
            ),
            ("LLAMA_CTX_SIZE", "llama.cpp context size", "16384", False),
            (
                "LLAMA_N_GPU_LAYERS",
                "llama.cpp GPU layers (-1 for all, 0 for CPU)",
                default_layers,
                False,
            ),
            ("VITE_API_URL", "Public backend URL", "http://localhost:8000", False),
            (
                "CORS_ORIGINS",
                "Allowed CORS origins (comma-separated)",
                "http://localhost:3000,http://localhost:5173",
                False,
            ),
            ("COOKIE_SECURE", "Use secure cookies (true/false)", "false", False),
            (
                "BOOTSTRAP_ADMIN_MATRICULE",
                "Initial administrator matricule",
                "admin",
                False,
            ),
            (
                "BOOTSTRAP_ADMIN_PASSWORD",
                "Initial administrator password",
                "change-me-admin",
                True,
            ),
            ("BACKEND_IMAGE", "Backend Docker image", "pdf-llm-backend:latest", False),
            (
                "FRONTEND_IMAGE",
                "Frontend Docker image",
                "pdf-llm-frontend:latest",
                False,
            ),
        )
    }
    secret_key = current.get("SECRET_KEY", "")
    if secret_key in PLACEHOLDER_SECRETS:
        secret_key = ""
    if not args.no_prompt:
        label = "keep current" if secret_key else "blank generates a random key"
        secret_key = input(f"JWT secret key ({label}): ").strip() or secret_key
    updates["SECRET_KEY"] = secret_key or secrets.token_hex(32)

    # Only written when the setting is not there yet.
    defaults = {
        "DB_HOST": "db",
        "DB_PORT": "5432",
        "DB_CONNECT_TIMEOUT": "5",
        "ALGORITHM": "HS256",
        "ACCESS_TOKEN_EXPIRE_MINUTES": "15",
        "REFRESH_TOKEN_EXPIRE_DAYS": "30",
        "ENABLE_FILE_LOGGING": "false",
        "PDF_STORAGE_DIR": "data/pdfs",
        "PDF_MAX_BYTES": "26214400",
        "PDF_OCR_LANGUAGE": "fr",
        "LLM_MODEL_PATH": "models/Qwen3.5-4B",
        "LLM_MODEL_NAME": "qwen3.5-4b",
        "LLM_MAX_MEMORY_MB": "8192",
        "LLM_CONFIG_PATH": "data/llm-config.json",
        "LLM_BASE_URL": "http://llama:8080/v1",
        "LLM_TIMEOUT_SECONDS": "300",
        "VITE_APP_NAME": "pdf-llm",
        "VITE_APP_VERSION": "1.0.0",
    }

    if current:
        base = env_path.read_text(encoding="utf-8-sig")
        write_private(ROOT / ".env.bak", base)
        print(f"Previous settings saved to {ROOT / '.env.bak'}")
    else:
        # A new file starts from the documented template, with these defaults.
        base = (ROOT / ".env.example").read_text(encoding="utf-8-sig")
        updates = {**defaults, **updates}
        if updates["LLAMA_N_GPU_LAYERS"] == "0":
            # Asking a host without an NVIDIA GPU for one stops the container.
            base = "".join(
                f"# {line}"
                if line.startswith(("COMPOSE_FILE=", "COMPOSE_PATH_SEPARATOR="))
                else line
                for line in base.splitlines(keepends=True)
            )
            if updates["LLAMA_IMAGE"].endswith(":server-cuda"):
                updates["LLAMA_IMAGE"] = updates["LLAMA_IMAGE"].removesuffix("-cuda")
    write_private(env_path, merge_env(base, updates, defaults))

    env = read_env(env_path)
    frontend_path = ROOT / "frontend" / ".env.local"
    frontend_base = (
        frontend_path.read_text(encoding="utf-8-sig") if frontend_path.is_file() else ""
    )
    frontend_path.write_text(
        merge_env(
            frontend_base,
            {
                key: env[key]
                for key in ("VITE_API_URL", "VITE_APP_NAME", "VITE_APP_VERSION")
            },
            {},
        ),
        encoding="utf-8",
    )

    command = ["docker", "compose", "up", "-d"]
    if not args.no_build:
        command.append("--build")

    print(f"+ {' '.join(command)}")
    result = subprocess.run(command, cwd=ROOT)
    if result.returncode != 0:
        raise SystemExit(result.returncode)

    print("\nDeployment started:")
    print(f"  Frontend: http://localhost:{env['FRONTEND_EXTERNAL_PORT']}")
    print(f"  Backend:  {env['VITE_API_URL']}")
    print(f"  llama.cpp: http://localhost:{env['LLAMA_EXTERNAL_PORT']}")
    print(f"  PostgreSQL: localhost:{env['DB_EXTERNAL_PORT']}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nCancelled.", file=sys.stderr)
        raise SystemExit(130)
