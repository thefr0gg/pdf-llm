import json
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


def _stream_error_message(payload: dict[str, object]) -> str:
    error = payload.get("error")
    if isinstance(error, dict):
        message = error.get("message")
        if isinstance(message, str) and message:
            return message
    if isinstance(error, str) and error:
        return error
    return "LLM returned an error while streaming"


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
    timeout_seconds: int = 300,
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
    timeout = httpx.Timeout(
        connect=10.0,
        read=timeout_seconds,
        write=timeout_seconds,
        pool=timeout_seconds,
    )

    async with httpx.AsyncClient(timeout=timeout) as client:
        for attempt in range(max_continuations + 1):
            request_payload: dict[str, object] = {
                "model": model,
                "messages": request_messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "stream": True,
                "stream_options": {"include_usage": True},
            }
            if chat_template_kwargs is not None:
                request_payload["chat_template_kwargs"] = chat_template_kwargs
            if response_format is not None:
                request_payload["response_format"] = response_format

            attempt_parts: list[str] = []
            attempt_prompt_tokens: int | None = None
            attempt_completion_tokens: int | None = None
            attempt_finish_reason: str | None = None

            async with client.stream("POST", url, json=request_payload) as response:
                if response.is_error:
                    await response.aread()
                    response.raise_for_status()

                async for line in response.aiter_lines():
                    line = line.strip()
                    if not line or line.startswith(":"):
                        continue
                    if not line.startswith("data:"):
                        continue
                    data = line[len("data:") :].strip()
                    if data == "[DONE]":
                        break
                    if not data:
                        continue

                    try:
                        chunk = json.loads(data)
                    except json.JSONDecodeError as exc:
                        raise ValueError(
                            "llama.cpp returned an invalid streaming chunk"
                        ) from exc
                    if not isinstance(chunk, dict):
                        continue
                    if "error" in chunk:
                        raise RuntimeError(_stream_error_message(chunk))

                    choices = chunk.get("choices")
                    if isinstance(choices, list) and choices:
                        choice = choices[0]
                        if isinstance(choice, dict):
                            delta = choice.get("delta")
                            if isinstance(delta, dict):
                                text = delta.get("content")
                                if isinstance(text, str) and text:
                                    attempt_parts.append(text)
                            reason = choice.get("finish_reason")
                            if isinstance(reason, str):
                                attempt_finish_reason = reason

                    usage = chunk.get("usage")
                    if isinstance(usage, dict):
                        prompt_value = _usage_token_count(usage, "prompt_tokens")
                        if prompt_value is not None:
                            attempt_prompt_tokens = prompt_value
                        completion_value = _usage_token_count(
                            usage, "completion_tokens"
                        )
                        if completion_value is not None:
                            attempt_completion_tokens = completion_value

            content = "".join(attempt_parts)
            if content:
                content_parts.append(content)
            finish_reason = attempt_finish_reason
            prompt_tokens = _accumulate_token_count(
                prompt_tokens, attempt_prompt_tokens
            )
            completion_tokens = _accumulate_token_count(
                completion_tokens, attempt_completion_tokens
            )
            if (
                finish_reason != "length"
                or not content
                or not content.strip()
                or attempt == max_continuations
            ):
                continuation_count = attempt
                break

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
