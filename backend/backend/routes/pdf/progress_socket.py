"""The WebSocket that reports an extraction's progress."""

import asyncio
import contextlib

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status
from starlette.concurrency import run_in_threadpool

from backend.auth.auth import Auth
from backend.database.tables import UploadedPdf
from backend.extraction_progress import extraction_progress_broker
from backend.logger import logger
from backend.settings import settings

router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])


def _allowed_websocket_origins() -> set[str]:
    """Return normalized origins allowed to open authenticated WebSockets."""

    return {
        origin.strip().rstrip("/")
        for origin in settings.cors_origins.split(",")
        if origin.strip()
    }


def _authorize_progress_socket(
    websocket: WebSocket,
    pdf_id: str,
) -> tuple[str | None, int, str]:
    """Authenticate and authorize a progress WebSocket during its handshake.

    The database session is opened and closed inside this function so a
    long-lived WebSocket does not keep a database connection checked out.
    Returns ``(user_id, close_code, reason)``; a ``None`` user ID means the
    handshake should be rejected with the supplied close code/reason.
    """

    session_factory = websocket.app.state.db_sessionmaker
    with session_factory() as db:
        auth = Auth(db=db)
        try:
            user = auth.get_current_user(websocket)
        except HTTPException as exc:
            if exc.status_code == status.HTTP_403_FORBIDDEN:
                return None, 4403, "forbidden"
            return None, 4401, "unauthorized"

        record = (
            db.query(UploadedPdf.id)
            .filter(
                UploadedPdf.id == pdf_id,
                UploadedPdf.user_id == user.matricule,
            )
            .first()
        )
        if record is None:
            return None, 4404, "not_found"
        return user.matricule, 0, ""


async def _wait_for_progress_socket_disconnect(websocket: WebSocket) -> None:
    """Wait until the client closes the connection or disconnects."""

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                return
    except WebSocketDisconnect:
        return
    except RuntimeError:
        # Starlette raises RuntimeError if receive() is called after the
        # connection has already been closed.
        return


@router.websocket("/{pdf_id}/extraction-progress/ws")
async def stream_pdf_extraction_progress(websocket: WebSocket, pdf_id: str) -> None:
    """Stream extraction pipeline progress for a single PDF over WebSocket.

    The server sends an initial snapshot immediately after accepting the
    connection, then pushes every stage/page update until a terminal
    ``completed`` or ``failed`` event is sent.
    """

    # WebSockets do not use CORS preflight, so explicitly reject browser
    # handshakes from origins outside the configured allowlist.
    origin = websocket.headers.get("origin")
    if origin and origin.rstrip("/") not in _allowed_websocket_origins():
        logger.warning(
            "PDF extraction progress socket rejected: pdf_id=%s origin=%s",
            pdf_id,
            origin,
        )
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    user_id, close_code, reason = await run_in_threadpool(
        _authorize_progress_socket,
        websocket,
        pdf_id,
    )
    if user_id is None:
        logger.warning(
            "PDF extraction progress socket unauthorized: pdf_id=%s reason=%s",
            pdf_id,
            reason,
        )
        # Accepting before closing lets the browser observe the custom close
        # code and distinguish an expired session from other failures.
        await websocket.accept()
        await websocket.close(code=close_code, reason=reason)
        return

    await websocket.accept()
    queue, snapshot = extraction_progress_broker.subscribe(pdf_id)
    logger.debug(
        "PDF extraction progress socket connected: pdf_id=%s user=%s",
        pdf_id,
        user_id,
    )
    disconnect_task = asyncio.create_task(
        _wait_for_progress_socket_disconnect(websocket)
    )
    try:
        await websocket.send_json(snapshot.model_dump(mode="json"))
        while True:
            event_task = asyncio.create_task(queue.get())
            done, _ = await asyncio.wait(
                {event_task, disconnect_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            if disconnect_task in done:
                event_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await event_task
                break

            event = event_task.result()
            await websocket.send_json(event.model_dump(mode="json"))
            if event.status in ("completed", "failed"):
                with contextlib.suppress(RuntimeError):
                    await websocket.close(code=status.WS_1000_NORMAL_CLOSURE)
                break
    except WebSocketDisconnect:
        pass
    except RuntimeError:
        # The peer may disconnect between receiving an event and sending it.
        pass
    finally:
        disconnect_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await disconnect_task
        extraction_progress_broker.unsubscribe(pdf_id, queue)
        logger.debug(
            "PDF extraction progress socket disconnected: pdf_id=%s user=%s",
            pdf_id,
            user_id,
        )
