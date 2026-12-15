import json
from pathlib import Path
from threading import Lock

from backend.settings import settings


_config_lock = Lock()


def get_llm_config() -> dict:
    path = Path(settings.llm_config_path)
    if path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {
                    "model_path": str(data.get("model_path", settings.llm_model_path)),
                    "model_name": str(data.get("model_name", settings.llm_model_name)),
                    "max_memory_mb": int(data.get("max_memory_mb", settings.llm_max_memory_mb)),
                    "ocr_language": str(data.get("ocr_language", "en")),
                }
        except (OSError, json.JSONDecodeError, ValueError, TypeError):
            pass

    return {
        "model_path": settings.llm_model_path,
        "model_name": settings.llm_model_name,
        "max_memory_mb": settings.llm_max_memory_mb,
        "ocr_language": "en",
    }


def set_llm_config(
    model_path: str,
    model_name: str,
    max_memory_mb: int,
    ocr_language: str = "en",
) -> dict:
    model_path = model_path.strip()
    model_name = model_name.strip()
    ocr_language = ocr_language.strip().lower()
    if not model_path:
        raise ValueError("Model path or Hugging Face repository is required")
    if not model_name:
        raise ValueError("Model name is required")
    if max_memory_mb < 256:
        raise ValueError("Maximum memory must be at least 256 MB")
    if not ocr_language:
        raise ValueError("OCR language is required")

    config = {
        "model_path": model_path,
        "model_name": model_name,
        "max_memory_mb": max_memory_mb,
        "ocr_language": ocr_language,
    }
    path = Path(settings.llm_config_path)

    with _config_lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        temp_path = path.with_suffix(path.suffix + ".tmp")
        temp_path.write_text(json.dumps(config, indent=2), encoding="utf-8")
        temp_path.replace(path)

    return config
