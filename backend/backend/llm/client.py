from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class ChatCompletionResult:
    content: str
    prompt_tokens: int | None
    completion_tokens: int | None
    finish_reason: str | None = None
    continuation_count: int = 0


def _usage_token_count(usage: object, key: str) -> int | None:
    if not isinstance(usage, dict):
        return None
    value = usage.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        return None
    return value


def _accumulate_token_count(total: int | None, value: int | None) -> int | None:
    if value is None:
        return total
    return (total or 0) + value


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
    max_continuations: int = 2,
    chat_template_kwargs: dict[str, object] | None = None,
    response_format: dict[str, object] | None = None,
) -> ChatCompletionResult:
    if max_continuations < 0:
        raise ValueError("max_continuations must be non-negative")

    url = f"{base_url.rstrip('/')}/chat/completions"
    request_messages = list(messages)
    content_parts: list[str] = []
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    finish_reason: str | None = None
    continuation_count = 0
    async with httpx.AsyncClient(timeout=timeout_seconds) as client:
        for attempt in range(max_continuations + 1):
            request_payload: dict[str, object] = {
                "model": model,
                "messages": request_messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "stream": False,
            }
            if chat_template_kwargs is not None:
                request_payload["chat_template_kwargs"] = chat_template_kwargs
            if response_format is not None:
                request_payload["response_format"] = response_format

            response = await client.post(
                url,
                json=request_payload,
            )
            response.raise_for_status()

            payload = response.json()
            choice = payload["choices"][0]
            message = choice["message"]
            content = message.get("content")
            if content is not None and not isinstance(content, str):
                raise ValueError("LLM returned non-text message content")
            if content:
                content_parts.append(content)

            response_finish_reason = choice.get("finish_reason")
            finish_reason = (
                response_finish_reason
                if isinstance(response_finish_reason, str)
                else None
            )
            usage = payload.get("usage")
            prompt_tokens = _accumulate_token_count(
                prompt_tokens,
                _usage_token_count(usage, "prompt_tokens"),
            )
            completion_tokens = _accumulate_token_count(
                completion_tokens,
                _usage_token_count(usage, "completion_tokens"),
            )
            if (
                finish_reason != "length"
                or not content
                or not content.strip()
                or attempt == max_continuations
            ):
                continuation_count = attempt
                break

            if content:
                request_messages.append({"role": "assistant", "content": content})
            request_messages.append(
                {
                    "role": "user",
                    "content": (
                        "Your previous response was cut off by the output limit. "
                        "Continue exactly where it ended without repeating any text. "
                        "Return only the remaining JSON, with no markdown or explanation. "
                        "If no visible JSON was produced yet, provide the complete JSON now. "
                        "Do not include reasoning."
                    ),
                }
            )
            continuation_count = attempt + 1

    return ChatCompletionResult(
        content="".join(content_parts),
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        finish_reason=finish_reason,
        continuation_count=continuation_count,
    )
