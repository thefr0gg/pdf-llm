import httpx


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
) -> str:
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
    return payload["choices"][0]["message"]["content"]
