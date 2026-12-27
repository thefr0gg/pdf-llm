"""The model routes: OpenAI-style generation and the administrator's settings."""

from fastapi import APIRouter

from . import admin, generation

llm_router = APIRouter()
llm_router.include_router(generation.router)
llm_router.include_router(admin.router)
