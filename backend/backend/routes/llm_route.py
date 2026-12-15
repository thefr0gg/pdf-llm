import json
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.llm import get_llm, reset_llm, get_llm_config, set_llm_config
from backend.route_models.llm import (
    ChatCompletionRequest,
    CompletionRequest,
    LLMConfigRequest,
)
llm_router = APIRouter(tags=["llm"])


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
    config = get_llm_config()
    return {
        "object": "list",
        "data": [
            {
                "id": config["model_name"],
                "object": "model",
                "created": 0,
                "owned_by": "local",
            }
        ],
    }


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
            raise HTTPException(status_code=500, detail=f"LLM generation failed: {exc}") from exc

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
        raise HTTPException(status_code=500, detail=f"LLM generation failed: {exc}") from exc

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
