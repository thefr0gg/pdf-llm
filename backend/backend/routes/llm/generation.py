"""OpenAI-style endpoints on the model loaded in this process.

These endpoints have no authentication.
"""

import json
import time
import uuid

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from backend.llm import get_llm, get_llm_config
from backend.route_models.llm import ChatCompletionRequest, CompletionRequest
from backend.routes.llm.models import fetch_installed_model_ids

router = APIRouter(tags=["llm"])


def _llm():
    config = get_llm_config()
    if not config["model_path"]:
        raise HTTPException(
            status_code=503,
            detail="LLM model is not configured. Configure it in the admin Model settings.",
        )
    return get_llm(config["model_path"], config["max_memory_mb"])


@router.get("/v1/models")
async def list_models():
    model_ids = await fetch_installed_model_ids()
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


@router.post("/v1/chat/completions")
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


@router.post("/v1/completions")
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
