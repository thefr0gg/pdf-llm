"""The /api/v1/pdfs routes.

The order of inclusion matters: fixed paths such as /overview must be registered
before the /{pdf_id} routes that would otherwise match them.
"""

from fastapi import APIRouter

from . import documents, extract, overview, progress_socket, review

pdf_router = APIRouter()
for _module in (overview, review, documents, extract, progress_socket):
    pdf_router.include_router(_module.router)
