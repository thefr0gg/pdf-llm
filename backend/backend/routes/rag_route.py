"""
Moving RAG records between deployments, for administrators.


file: backend/backend/routes/rag_route.py
"""

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
    status,
)
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.tables import User
from backend.logger import logger
from backend.rag.transfer import (
    export_records,
    import_records,
    imported_summary,
    remove_imported,
)
from backend.route_models.rag import (
    RagExportFile,
    RagImportedSummary,
    RagImportResponse,
)

rag_router = APIRouter(prefix="/api/v1/rag", tags=["rag"])

MAX_IMPORT_BYTES = 50 * 1024 * 1024


def _require_admin(request: Request, auth: Auth = Depends(get_auth)) -> User:
    user = auth.get_current_user(request)
    if "admin" not in user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return user


def _record_event(auth: Auth, request: Request, user: User, event_type: str) -> None:
    auth.log_auth_event(
        user_id=user.matricule,
        event_type=event_type,
        ip=request.client.host if request.client else "unknown",
        user_agent=request.headers.get("user-agent", "")[:512],
    )


@rag_router.get("/export")
async def export_corpus(
    request: Request,
    user: User = Depends(_require_admin),
    auth: Auth = Depends(get_auth),
):
    export = await run_in_threadpool(export_records, request.app.state.db_sessionmaker)
    _record_event(auth, request, user, "rag_exported")
    logger.info(
        "RAG exported: records=%d skipped=%d", len(export.records), export.skipped
    )
    return Response(
        content=export.model_dump_json(),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="rag-{export.exported_at:%Y-%m-%d}.json"'
        },
    )


@rag_router.get("/imported", response_model=RagImportedSummary)
async def get_imported(request: Request, user: User = Depends(_require_admin)):
    return await run_in_threadpool(imported_summary, request.app.state.db_sessionmaker)


@rag_router.post("/import", response_model=RagImportResponse)
async def import_corpus(
    request: Request,
    file: UploadFile = File(...),
    user: User = Depends(_require_admin),
    auth: Auth = Depends(get_auth),
):
    content = await file.read(MAX_IMPORT_BYTES + 1)
    if len(content) > MAX_IMPORT_BYTES:
        raise HTTPException(status_code=413, detail="The export file is too large")
    try:
        export = RagExportFile.model_validate_json(content)
    except ValidationError:
        # The details would repeat the file's contents.
        raise HTTPException(
            status_code=422, detail="This is not a RAG export file"
        ) from None
    try:
        result = await run_in_threadpool(
            import_records, request.app.state.db_sessionmaker, export
        )
    except Exception as exc:
        # Only the type: the message can carry record text.
        logger.error("RAG import failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=500, detail="The import failed; nothing was changed"
        ) from None
    _record_event(auth, request, user, "rag_imported")
    logger.info("RAG imported: added=%d replaced=%d", result.added, result.replaced)
    return result


@rag_router.delete("/imported", status_code=status.HTTP_204_NO_CONTENT)
async def delete_imported(
    request: Request,
    user: User = Depends(_require_admin),
    auth: Auth = Depends(get_auth),
):
    await run_in_threadpool(remove_imported, request.app.state.db_sessionmaker)
    _record_event(auth, request, user, "rag_import_removed")
    logger.info("Imported RAG records removed: by=%r", user.matricule)
