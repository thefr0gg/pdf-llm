import json
import os
import time
import uuid
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.llm import (
    get_llm,
    list_model_ids,
    reset_llm,
    get_llm_config,
    set_llm_config,
)
from backend.logger import logger
from backend.route_models.llm import (
    ChatCompletionRequest,
    CompletionRequest,
    InstalledModelsResponse,
    LLMConfigRequest,
    UploadedModelsResponse,
)
from backend.settings import settings


llm_router = APIRouter(tags=["llm"])
MAX_MODEL_FILES_PER_UPLOAD = 32
UPLOAD_CHUNK_SIZE = 1024 * 1024


def _require_admin(request: Request, auth: Auth) -> None:
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")


def _upload_filename(upload: UploadFile) -> str:
    filename = upload.filename or ""
    if (
        not filename
        or "\0" in filename
        or "/" in filename
        or "\\" in filename
        or Path(filename).name != filename
        or Path(filename).suffix.lower() != ".gguf"
    ):
        raise HTTPException(
            status_code=400,
            detail="Model uploads must use plain .gguf filenames without directories",
        )
    return filename


async def _fetch_installed_model_ids() -> list[str]:
    try:
        return await list_model_ids(settings.llm_base_url)
    except (httpx.HTTPError, ValueError) as exc:
        logger.exception("Could not retrieve model IDs from llama.cpp")
        raise HTTPException(
            status_code=502,
            detail="Could not retrieve installed model IDs from llama.cpp",
        ) from exc


def _llm():
    config = get_llm_config()
    if not config["model_path"]:
        raise HTTPException(
            status_code=503,
            detail="LLM model is not configured. Configure it in the admin Model settings.",
        )
    return get_llm(config["model_path"], config["max_memory_mb"])


@llm_router.get("/v1/models")
async def list_models():
    model_ids = await _fetch_installed_model_ids()
    return {
        "object": "list",
        "data": [
            {
                "id": model_id,
                "object": "model",
                "created": 0,
                "owned_by": "local",
            }
            for model_id in model_ids
        ],
    }


@llm_router.get(
    "/api/v1/llm/installed-models",
    response_model=InstalledModelsResponse,
)
async def get_installed_models(
    request: Request,
    auth: Auth = Depends(get_auth),
):
    _require_admin(request, auth)
    model_ids = await _fetch_installed_model_ids()
    return {"models": model_ids}


@llm_router.post(
    "/api/v1/llm/model-files",
    response_model=UploadedModelsResponse,
    status_code=201,
)
async def upload_model_files(
    request: Request,
    files: list[UploadFile] = File(...),
    auth: Auth = Depends(get_auth),
):
    _require_admin(request, auth)
    if not files or len(files) > MAX_MODEL_FILES_PER_UPLOAD:
        raise HTTPException(
            status_code=400,
            detail=f"Upload between 1 and {MAX_MODEL_FILES_PER_UPLOAD} GGUF files",
        )

    filenames = [_upload_filename(upload) for upload in files]
    if len(set(filenames)) != len(filenames):
        raise HTTPException(status_code=400, detail="Uploaded filenames must be unique")

    models_dir = Path(settings.llm_models_dir)
    max_file_size = settings.llm_model_upload_max_gb * 1024**3
    staged_files: list[tuple[Path, Path, str, int]] = []
    published_paths: list[Path] = []
    try:
        models_dir.mkdir(parents=True, exist_ok=True)
        for upload, filename in zip(files, filenames):
            destination = models_dir / filename
            if destination.exists():
                raise HTTPException(
                    status_code=409,
                    detail=f"A model file named '{filename}' already exists",
                )
            if upload.size is not None and upload.size > max_file_size:
                raise HTTPException(
                    status_code=413,
                    detail=f"'{filename}' exceeds the {settings.llm_model_upload_max_gb} GB per-file limit",
                )

            temporary_path = models_dir / f".{uuid.uuid4().hex}.upload"
            staged_files.append((temporary_path, destination, filename, 0))
            total_size = 0
            is_first_chunk = True
            with temporary_path.open("xb") as output:
                while chunk := await upload.read(UPLOAD_CHUNK_SIZE):
                    total_size += len(chunk)
                    if total_size > max_file_size:
                        raise HTTPException(
                            status_code=413,
                            detail=f"'{filename}' exceeds the {settings.llm_model_upload_max_gb} GB per-file limit",
                        )
                    if is_first_chunk:
                        if chunk[:4] != b"GGUF":
                            raise HTTPException(
                                status_code=400,
                                detail=f"'{filename}' is not a valid GGUF file",
                            )
                        is_first_chunk = False
                    output.write(chunk)
            if is_first_chunk:
                raise HTTPException(
                    status_code=400,
                    detail=f"'{filename}' is not a valid GGUF file",
                )
            staged_files[-1] = (temporary_path, destination, filename, total_size)

        for temporary_path, destination, filename, _ in staged_files:
            try:
                os.link(temporary_path, destination)
            except FileExistsError as exc:
                raise HTTPException(
                    status_code=409,
                    detail=f"A model file named '{filename}' already exists",
                ) from exc
            published_paths.append(destination)

        logger.info(
            "GGUF model files uploaded: count=%d directory=%s",
            len(staged_files),
            models_dir,
        )
        return {
            "files": [
                {
                    "filename": filename,
                    "path": str(destination),
                    "size_bytes": size,
                }
                for _, destination, filename, size in staged_files
            ]
        }
    except OSError as exc:
        for destination in published_paths:
            destination.unlink(missing_ok=True)
        logger.exception("Could not store uploaded GGUF model files")
        raise HTTPException(
            status_code=507,
            detail="Could not store the model files; check available disk space",
        ) from exc
    except Exception:
        for destination in published_paths:
            destination.unlink(missing_ok=True)
        raise
    finally:
        for temporary_path, _, _, _ in staged_files:
            temporary_path.unlink(missing_ok=True)


@llm_router.post("/v1/chat/completions")
async def chat_completions(request: ChatCompletionRequest):
    llm = _llm()
    messages = [message.model_dump() for message in request.messages]

    if not request.stream:
        try:
            content = llm.chat(
                messages,
                temperature=request.temperature,
                top_p=request.top_p,
                max_tokens=request.max_tokens,
            )
        except Exception as exc:
            raise HTTPException(
                status_code=500, detail=f"LLM generation failed: {exc}"
            ) from exc

        config = get_llm_config()
        completion_id = f"chatcmpl-{uuid.uuid4().hex}"
        return {
            "id": completion_id,
            "object": "chat.completion",
            "created": int(time.time()),
            "model": request.model or config["model_name"],
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": content},
                    "finish_reason": "stop",
                }
            ],
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        }

    def event_stream():
        config = get_llm_config()
        completion_id = f"chatcmpl-{uuid.uuid4().hex}"
        try:
            for chunk in llm.chat_stream(
                messages,
                temperature=request.temperature,
                top_p=request.top_p,
                max_tokens=request.max_tokens,
            ):
                payload = {
                    "id": completion_id,
                    "object": "chat.completion.chunk",
                    "created": int(time.time()),
                    "model": request.model or config["model_name"],
                    "choices": [
                        {
                            "index": 0,
                            "delta": {"content": chunk},
                            "finish_reason": None,
                        }
                    ],
                }
                yield f"data: {json.dumps(payload)}\n\n"
        except Exception as exc:
            error = {"error": {"message": str(exc), "type": "server_error"}}
            yield f"data: {json.dumps(error)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@llm_router.post("/v1/completions")
async def completions(request: CompletionRequest):
    llm = _llm()
    messages = [{"role": "user", "content": request.prompt}]
    try:
        content = llm.chat(
            messages,
            temperature=request.temperature,
            top_p=request.top_p,
            max_tokens=request.max_tokens,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"LLM generation failed: {exc}"
        ) from exc

    config = get_llm_config()
    return {
        "id": f"cmpl-{uuid.uuid4().hex}",
        "object": "text_completion",
        "created": int(time.time()),
        "model": request.model or config["model_name"],
        "choices": [
            {
                "index": 0,
                "text": content,
                "finish_reason": "stop",
            }
        ],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }


@llm_router.get("/api/v1/llm/config")
async def get_model_config(
    request: Request,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return get_llm_config()


@llm_router.put("/api/v1/llm/config")
async def update_model_config(
    payload: LLMConfigRequest,
    request: Request,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    try:
        config = set_llm_config(
            payload.model_path,
            payload.model_name,
            payload.max_memory_mb,
            payload.ocr_language,
            payload.extraction_prompt,
            payload.max_pdf_files_per_upload,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    reset_llm()
    return config


@llm_router.get("/api/v1/llm/hf-token")
async def get_hf_token(
    request: Request,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return {"hf_token": settings.hf_token}


@llm_router.put("/api/v1/llm/hf-token")
async def update_hf_token(
    request: Request,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    body = await request.json()
    new_token = body.get("hf_token", "")

    # Update .env file
    env_path = Path(".env")
    if not env_path.is_file():
        env_path = Path("../.env")

    if env_path.is_file():
        content = env_path.read_text(encoding="utf-8")
        # Replace existing HF_TOKEN line or add new one
        lines = content.splitlines()
        found = False
        for i, line in enumerate(lines):
            if line.startswith("HF_TOKEN="):
                lines[i] = f"HF_TOKEN={new_token}"
                found = True
                break
        if not found:
            lines.append(f"HF_TOKEN={new_token}")
        env_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    # Update in-memory settings
    settings.hf_token = new_token
    return {"hf_token": settings.hf_token}
