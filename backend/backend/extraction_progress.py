"""In-memory progress tracking and WebSocket fan-out for PDF extraction.

The extraction pipeline updates progress from two different contexts:

* the FastAPI event loop (between pipeline stages), and
* OCR worker threads (through the page progress callback).

This module keeps those updates safe to publish from either context and
fans them out to the ``asyncio.Queue`` instances owned by connected WebSocket
clients. It is intentionally process-local: the backend runs a single Uvicorn
worker, so no external message broker is required.
"""

from __future__ import annotations

import asyncio
import threading
from collections import defaultdict
from dataclasses import dataclass
from typing import Literal

from backend.route_models.pdf import (
    PdfExtractionProgressEvent,
    PdfExtractionStage,
)

# Maximum number of queued events per client. Progress events are small and
# infrequent, but bounding the queue prevents a stalled socket from growing
# memory without limit. When the queue is full the oldest event is dropped so
# the newest (and potentially terminal) status is still delivered.
_MAX_SUBSCRIBER_QUEUE_SIZE = 256


@dataclass(frozen=True, eq=False)
class _Subscriber:
    """A WebSocket listener queue bound to the event loop that created it."""

    loop: asyncio.AbstractEventLoop
    queue: asyncio.Queue[PdfExtractionProgressEvent]


class ExtractionProgressBroker:
    """Track active extraction progress and publish updates to subscribers.

    The broker stores the latest ``running`` progress for each PDF so a client
    that connects after an extraction has started receives an immediate
    snapshot. Terminal events are still broadcast, but the active entry is
    removed so the snapshot for a finished PDF is ``idle``.
    """

    def __init__(self) -> None:
        # State and subscriber registration can be touched from the OCR worker
        # thread, so a threading lock (not asyncio.Lock) protects both.
        self._lock = threading.Lock()
        self._progress: dict[str, PdfExtractionProgressEvent] = {}
        # Keyed by queue identity so unsubscribe can remove the exact listener
        # without relying on dataclass equality of the subscriber wrapper.
        self._subscribers: dict[str, dict[asyncio.Queue, _Subscriber]] = defaultdict(
            dict
        )

    @staticmethod
    def _offer_event(
        queue: asyncio.Queue[PdfExtractionProgressEvent],
        event: PdfExtractionProgressEvent,
    ) -> None:
        """Put an event on a bounded queue, dropping the oldest item if full."""

        if queue.full():
            try:
                queue.get_nowait()
            except asyncio.QueueEmpty:
                pass
        try:
            queue.put_nowait(event)
        except asyncio.QueueFull:
            # A concurrent drain could race in theory; the newest event is
            # best-effort in that rare case and the client snapshot still
            # exposes the latest running state.
            pass

    def is_running(self, pdf_id: str) -> bool:
        """Return whether ``pdf_id`` currently has a stored running status."""

        with self._lock:
            return pdf_id in self._progress

    def set_progress(
        self,
        pdf_id: str,
        status: Literal["running", "completed", "failed"],
        stage: PdfExtractionStage | None = None,
        current_page: int | None = None,
        total_pages: int | None = None,
    ) -> PdfExtractionProgressEvent:
        """Update stored progress and broadcast it to current subscribers.

        ``running`` updates replace the active snapshot. ``completed`` and
        ``failed`` updates emit a terminal event and clear the active snapshot.
        The returned event is also useful for tests and defensive cleanup.
        """

        event = PdfExtractionProgressEvent(
            pdf_id=pdf_id,
            status=status,
            stage=stage,
            current_page=current_page,
            total_pages=total_pages,
        )

        with self._lock:
            if status == "running":
                self._progress[pdf_id] = event
            else:
                self._progress.pop(pdf_id, None)
            subscribers = tuple(self._subscribers.get(pdf_id, {}).values())

        # This method may be called from an OCR worker thread. Queue objects
        # are not thread-safe, so marshal each enqueue onto its owning loop.
        for subscriber in subscribers:
            try:
                subscriber.loop.call_soon_threadsafe(
                    self._offer_event,
                    subscriber.queue,
                    event,
                )
            except RuntimeError:
                # The client's loop closed between collecting subscribers and
                # scheduling the callback; its endpoint cleanup will remove it.
                continue

        return event

    def subscribe(
        self,
        pdf_id: str,
    ) -> tuple[asyncio.Queue[PdfExtractionProgressEvent], PdfExtractionProgressEvent]:
        """Register a listener and atomically capture the current snapshot.

        Registration and snapshot capture happen under the same lock as
        ``set_progress``, so no update can be lost between the two operations.
        """

        loop = asyncio.get_running_loop()
        subscriber = _Subscriber(
            loop=loop,
            queue=asyncio.Queue(maxsize=_MAX_SUBSCRIBER_QUEUE_SIZE),
        )
        with self._lock:
            self._subscribers[pdf_id][subscriber.queue] = subscriber
            progress = self._progress.get(pdf_id)
        snapshot = progress or PdfExtractionProgressEvent(
            pdf_id=pdf_id,
            status="idle",
        )
        return subscriber.queue, snapshot

    def unsubscribe(
        self,
        pdf_id: str,
        queue: asyncio.Queue[PdfExtractionProgressEvent],
    ) -> None:
        """Remove a listener queue previously returned by ``subscribe``."""

        with self._lock:
            subscribers = self._subscribers.get(pdf_id)
            if not subscribers:
                return
            subscribers.pop(queue, None)
            if not subscribers:
                self._subscribers.pop(pdf_id, None)

    def clear(self, pdf_id: str) -> None:
        """Drop active progress for a PDF without emitting a terminal event.

        Used when a PDF is deleted. Subscribers, if any, keep their queues until
        they disconnect; the cleanup path is handled by the WebSocket endpoint.
        """

        with self._lock:
            self._progress.pop(pdf_id, None)


# Shared process-wide broker used by the PDF routes.
extraction_progress_broker = ExtractionProgressBroker()
