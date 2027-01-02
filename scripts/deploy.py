#!/usr/bin/env python3
"""Interactively configure and deploy the Docker Compose stack."""

import argparse
import json
import os
import secrets
import shutil
import subprocess
import sys
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
# Template values that must never be kept as a signing key.
PLACEHOLDER_SECRETS = {"", "change-me-in-prod"}
# Answers given so far, so an interrupted run does not have to be retyped.
STATE_PATH = ROOT / ".deploy-state.json"


def load_state() -> dict[str, str]:
    try:
        data = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(key): str(value) for key, value in data.items()}


def save_state(state: dict[str, str]) -> None:
    # It can hold passwords, so it is as private as .env.
    write_private(STATE_PATH, json.dumps(state, indent=2) + "\n")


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


def read_key() -> str:
    """Read one key press: "up", "down", "enter", "quit" or the character."""
    if os.name == "nt":
        import msvcrt

        char = msvcrt.getwch()
        if char in ("\x00", "\xe0"):
            return {"H": "up", "P": "down"}.get(msvcrt.getwch(), "")
        return {"\r": "enter", "\x03": "quit"}.get(char, char)

    import termios
    import tty

    fd = sys.stdin.fileno()
    saved = termios.tcgetattr(fd)
    try:
        tty.setcbreak(fd)
        char = sys.stdin.read(1)
        if char == "\x1b":
            char += sys.stdin.read(2)
    finally:
        termios.tcsetattr(fd, termios.TCSADRAIN, saved)
    return {
        "\x1b[A": "up",
        "\x1b[B": "down",
        "k": "up",
        "j": "down",
        "\n": "enter",
        "\x03": "quit",
    }.get(char, char)


def choose(title: str, options: list[str], start: int = 0) -> int:
    """Pick an option with the arrow keys, or by number when not on a terminal."""
    if not (sys.stdin.isatty() and sys.stdout.isatty()):
        print(title)
        for number, option in enumerate(options, 1):
            print(f"  {number}. {option}")
        while True:
            answer = input(f"Choice [{start + 1}]: ").strip() or str(start + 1)
            if answer.isdigit() and 1 <= int(answer) <= len(options):
                return int(answer) - 1

    print(f"{title} (up/down to move, enter to select)")
    index = start
    while True:
        for number, option in enumerate(options):
            marker = ">" if number == index else " "
            print(f"\r\x1b[2K {marker} {option}")
        key = read_key()
        if key == "enter":
            return index
        if key == "quit":
            raise KeyboardInterrupt
        index = (index + {"up": -1, "down": 1}.get(key, 0)) % len(options)
        # Move back up to redraw the list in place.
        print(f"\x1b[{len(options)}A", end="")


def gpu_compose_override(device_ids: list[str]) -> str:
    """Compose file giving llama.cpp and the backend only the chosen GPUs."""
    ids = ", ".join(f'"{device}"' for device in device_ids)
    devices = f"[{{driver: nvidia, device_ids: [{ids}]}}]"
    return (
        "# Generated by scripts/deploy.py: the NVIDIA GPUs chosen at deployment.\n"
        "services:\n"
        f"  llama:\n    gpus: {devices}\n\n"
        f"  backend:\n    gpus: {devices}\n"
        "    build:\n      args:\n        PADDLE_VARIANT: ${PADDLE_VARIANT:-cu129}\n"
    )


def sql_identifier(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def sql_literal(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def credential_sync_sql(old_user: str, old_db: str, env: dict[str, str]) -> str:
    """SQL that makes an existing database follow the credentials in .env.

    PostgreSQL's image reads POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB
    only while it creates an empty data volume, so a redeployment with other
    credentials would otherwise leave the database on the old ones.
    """
    user, password, name = env["DB_USER"], env["DB_PASSWORD"], env["DB_NAME"]
    if user == old_user:
        statements = [f"ALTER ROLE {sql_identifier(user)} PASSWORD {sql_literal(password)};"]
    else:
        # The old role stays: it owns the catalogs and its objects, which
        # cannot be reassigned. The new one is a superuser, as it would be
        # on a fresh volume.
        statements = [
            "DO $deploy$ BEGIN "
            f"IF EXISTS (SELECT FROM pg_roles WHERE rolname = {sql_literal(user)}) THEN "
            f"ALTER ROLE {sql_identifier(user)} SUPERUSER LOGIN PASSWORD {sql_literal(password)}; "
            f"ELSE CREATE ROLE {sql_identifier(user)} SUPERUSER LOGIN PASSWORD {sql_literal(password)}; "
            "END IF; END $deploy$;"
        ]
    if name != old_db:
        statements.append(
            f"ALTER DATABASE {sql_identifier(old_db)} RENAME TO {sql_identifier(name)};"
        )
    statements.append(
        f"ALTER DATABASE {sql_identifier(name)} OWNER TO {sql_identifier(user)};"
    )
    return "\n".join(statements) + "\n"


def compose(*arguments: str, stdin: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["docker", "compose", *arguments],
        cwd=ROOT,
        input=stdin,
        text=True,
        capture_output=True,
    )


def database_accepts(env: dict[str, str]) -> bool:
    """Whether the database already accepts the credentials in .env."""
    return (
        compose(
            "exec", "-T", "-e", f"PGPASSWORD={env['DB_PASSWORD']}", "db",
            "psql", "-h", "127.0.0.1", "-U", env["DB_USER"], "-d", env["DB_NAME"],
            "-tAc", "SELECT 1",
        ).returncode
        == 0
    )


def sync_database_credentials(env: dict[str, str], previous: dict[str, str]) -> None:
    """Make a database kept in the volume follow the credentials in .env."""
    if compose("up", "-d", "db").returncode != 0:
        return  # the deployment below reports the failure
    for _ in range(60):
        if compose("exec", "-T", "db", "pg_isready", "-q").returncode == 0:
            break
        time.sleep(1)
    if database_accepts(env):
        return
    # The volume was created with the previous settings, or with the defaults.
    candidates = dict.fromkeys(
        [
            (previous.get("DB_USER", "webapp"), previous.get("DB_NAME", "webapp")),
            ("webapp", "webapp"),
        ]
    )
    for old_user, old_db in candidates:
        sql = credential_sync_sql(old_user, old_db, env)
        result = compose(
            "exec", "-T", "db", "psql", "-U", old_user, "-d", "postgres",
            "-v", "ON_ERROR_STOP=1", stdin=sql,
        )
        if result.returncode == 0 and database_accepts(env):
            print("PostgreSQL credentials updated to match .env (data kept).")
            return
    print(
        "warning: the existing PostgreSQL volume does not accept the credentials "
        "in .env and could not be updated.\n"
        "  To start over with an empty database (this erases its data): "
        "docker compose down -v",
        file=sys.stderr,
    )


def with_origin(origins: str, origin: str) -> str:
    """Add an origin to a comma-separated list unless it is already there."""
    items = [item.strip() for item in origins.split(",") if item.strip()]
    if origin.rstrip("/").lower() not in (item.rstrip("/").lower() for item in items):
        items.append(origin)
    return ",".join(items)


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
    state = load_state()
    if state:
        print(f"Resuming the answers saved from an interrupted run ({STATE_PATH.name}).")

    gpus = detect_nvidia_gpus()
    gpu_ids = [line.split(",", 1)[0].strip() for line in gpus]
    chosen: list[str] | None = gpu_ids  # None means CPU only
    if gpus:
        print(f"Detected {len(gpus)} NVIDIA GPU(s):")
        for gpu in gpus:
            print(f"  - {gpu}")
        if len(gpus) > 1 and not args.no_prompt:
            # NVIDIA GPUs are listed first, so enter alone deploys on all of them.
            options = [
                "All NVIDIA GPUs",
                *(f"GPU {gpu}" for gpu in gpus),
                "CPU only",
            ]
            saved = state.get("gpu_choice", "all")
            start = 0
            if saved == "cpu":
                start = len(options) - 1
            elif saved in gpu_ids:
                start = gpu_ids.index(saved) + 1
            picked = choose("Which GPU should run the models?", options, start)
            state["gpu_choice"] = (
                "cpu"
                if picked == len(options) - 1
                else "all"
                if picked == 0
                else gpu_ids[picked - 1]
            )
            save_state(state)
            if picked == len(options) - 1:
                chosen = None
            elif picked > 0:
                chosen = [gpu_ids[picked - 1]]
    else:
        print("No NVIDIA GPU detected, deploying on CPU.")
        chosen = None
    # NVIDIA GPUs win over any other accelerator and over the CPU.
    gpu_image = "ghcr.io/ggml-org/llama.cpp:server-cuda"
    default_image = gpu_image if chosen else gpu_image.removesuffix("-cuda")
    default_layers = "-1" if chosen else "0"

    def setting(key: str, label: str, default: str, secret: bool = False) -> str:
        value = state.get(key, current.get(key, default))
        if args.no_prompt:
            return value
        if secret and (key in current or key in state):
            # Do not echo a configured secret to the terminal.
            answer = input(f"{label} [keep current]: ").strip() or value
        else:
            answer = prompt(label, value)
        state[key] = answer
        save_state(state)
        return answer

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
    if chosen is None and len(gpus) > 1:
        # A CPU choice must also override what an existing .env asks for.
        updates["LLAMA_IMAGE"] = updates["LLAMA_IMAGE"].removesuffix("-cuda")
        updates["LLAMA_N_GPU_LAYERS"] = "0"
        updates["COMPOSE_FILE"] = "docker-compose.yml"
    elif chosen and len(chosen) < len(gpu_ids):
        (ROOT / "docker-compose.gpu.local.yml").write_text(
            gpu_compose_override(chosen), encoding="utf-8"
        )
        updates["COMPOSE_FILE"] = "docker-compose.yml,docker-compose.gpu.local.yml"
        updates["COMPOSE_PATH_SEPARATOR"] = ","
    # The backend rejects browsers from any other origin, so the frontend this
    # deployment serves must be listed whatever an earlier .env held.
    updates["CORS_ORIGINS"] = with_origin(
        updates["CORS_ORIGINS"], f"http://localhost:{updates['FRONTEND_EXTERNAL_PORT']}"
    )
    secret_key = state.get("SECRET_KEY", current.get("SECRET_KEY", ""))
    if secret_key in PLACEHOLDER_SECRETS:
        secret_key = ""
    if not args.no_prompt:
        label = "keep current" if secret_key else "blank generates a random key"
        secret_key = input(f"JWT secret key ({label}): ").strip() or secret_key
        if secret_key:
            state["SECRET_KEY"] = secret_key
            save_state(state)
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
    # Everything is in .env now, so the saved answers are no longer needed.
    STATE_PATH.unlink(missing_ok=True)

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

    sync_database_credentials(env, current)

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
