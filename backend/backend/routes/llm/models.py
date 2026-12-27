"""The model IDs llama.cpp serves, used by both sets of routes."""

import httpx
from fastapi import HTTPException

from backend.llm import list_model_ids
from backend.logger import logger
from backend.settings import settings


async def fetch_installed_model_ids() -> list[str]:
    try:
        return await list_model_ids(settings.llm_base_url)
    except (httpx.HTTPError, ValueError) as exc:
        logger.exception("Could not retrieve model IDs from llama.cpp")
        raise HTTPException(
            status_code=502,
            detail="Could not retrieve installed model IDs from llama.cpp",
        ) from exc
