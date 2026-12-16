from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class ChatCompletionResult:
    content: str
    prompt_tokens: int | None
    completion_tokens: int | None


def _usage_token_count(usage: object, key: str) -> int | None:
    if not isinstance(usage, dict):
        return None
    value = usage.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        return None
    return value


async def list_model_ids(base_url: str) -> list[str]:
    url = f"{base_url.rstrip('/')}/models"
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.get(url)
        response.raise_for_status()

    payload = response.json()
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        raise ValueError("llama.cpp returned an invalid models response")

    model_ids = []
    for model in payload["data"]:
        if not isinstance(model, dict) or not isinstance(model.get("id"), str):
            raise ValueError("llama.cpp returned a model without a valid ID")
        model_ids.append(model["id"])
    return model_ids


async def chat_completion(
    base_url: str,
    model: str,
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.1,
    max_tokens: int = 1024,
    timeout_seconds: int = 120,
) -> ChatCompletionResult:
    url = f"{base_url.rstrip('/')}/chat/completions"
    async with httpx.AsyncClient(timeout=timeout_seconds) as client:
        response = await client.post(
            url,
            json={
                "model": model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "stream": False,
            },
        )
        response.raise_for_status()

    payload = response.json()
    usage = payload.get("usage")
    return ChatCompletionResult(
        content=payload["choices"][0]["message"]["content"],
        prompt_tokens=_usage_token_count(usage, "prompt_tokens"),
        completion_tokens=_usage_token_count(usage, "completion_tokens"),
    )
