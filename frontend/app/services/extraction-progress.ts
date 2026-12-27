import { buildApiWebSocketUrl, refreshAuthSession } from "~/lib/api";
import { API_ENDPOINTS } from "~/lib/constants";
import type { PdfExtractionProgress } from "./pdf.service";

export interface ExtractionProgressCallbacks {
  /** Called for every non-idle progress snapshot pushed by the server. */
  onProgress: (progress: PdfExtractionProgress) => void;
  /** Called once the socket is subscribed and its initial snapshot arrives. */
  onReady?: () => void;
  /** Called when the socket cannot be established or reconnected. */
  onUnavailable?: (error: Error) => void;
}

/** A live progress socket; call close() when extraction UI is finished. */
export interface ExtractionProgressStream {
  close(): void;
}

interface PdfExtractionProgressMessage extends PdfExtractionProgress {
  type: "progress";
  pdf_id: string;
}

function isExtractionProgressMessage(
  value: unknown,
  expectedPdfId: string,
): value is PdfExtractionProgressMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;
  return (
    message.type === "progress" &&
    message.pdf_id === expectedPdfId &&
    typeof message.status === "string" &&
    ["idle", "running", "completed", "failed"].includes(message.status)
  );
}

/**
 * Open the WebSocket that reports extraction pipeline progress for one PDF.
 *
 * The connection authenticates with the existing HttpOnly cookie, sends a
 * snapshot immediately, and pushes every stage/page update. On an expired
 * session it refreshes the cookie and retries once; transient disconnects
 * reconnect with a short backoff so the last snapshot can recover the UI.
 */
export function openExtractionProgress(
  id: string,
  callbacks: ExtractionProgressCallbacks,
): ExtractionProgressStream {
  const { onProgress, onReady, onUnavailable } = callbacks;
  let closed = false;
  let terminalReceived = false;
  let readyNotified = false;
  let hasOpened = false;
  let refreshAttempted = false;
  let retryCount = 0;
  let socket: WebSocket | null = null;
  let retryTimer: number | null = null;

  const clearRetry = () => {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const fail = (message: string) => {
    closed = true;
    clearRetry();
    onUnavailable?.(new Error(message));
  };

  const scheduleReconnect = () => {
    if (closed || terminalReceived) return;
    clearRetry();
    const delay = 500 * 2 ** retryCount;
    retryCount += 1;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    if (closed || terminalReceived) return;
    const ws = new WebSocket(buildApiWebSocketUrl(API_ENDPOINTS.PDFS.EXTRACTION_PROGRESS_WS(id)));
    socket = ws;

    ws.onopen = () => {
      if (closed) {
        ws.close(1000);
        return;
      }
      hasOpened = true;
      retryCount = 0;
    };

    ws.onmessage = (event) => {
      if (closed) return;
      let message: unknown;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!isExtractionProgressMessage(message, id)) return;
      // Receiving any valid message proves the server-side subscription is
      // active (the first message is always the initial snapshot).
      if (!readyNotified) {
        readyNotified = true;
        onReady?.();
      }
      // The initial "idle" snapshot must not overwrite the local
      // "reading_pdf" state before the extraction POST reaches the server.
      if (message.status !== "idle") {
        onProgress({
          status: message.status,
          stage: message.stage ?? null,
          current_page: message.current_page ?? null,
          total_pages: message.total_pages ?? null,
        });
      }
      if (message.status === "completed" || message.status === "failed") {
        terminalReceived = true;
        clearRetry();
        ws.close(1000);
      }
    };

    ws.onclose = (event) => {
      if (socket === ws) socket = null;
      if (closed || terminalReceived) return;

      if ([4403, 4404, 1008].includes(event.code)) {
        fail(`Extraction progress socket closed (${event.code})`);
        return;
      }

      if (event.code === 4401 || (!hasOpened && !refreshAttempted)) {
        if (refreshAttempted) {
          fail("Could not refresh session for extraction progress.");
          return;
        }
        refreshAttempted = true;
        void refreshAuthSession().then((refreshed) => {
          if (closed || terminalReceived) return;
          if (refreshed) {
            connect();
          } else if (event.code === 4401) {
            fail("Could not refresh session for extraction progress.");
          } else {
            scheduleReconnect();
          }
        });
        return;
      }

      if (retryCount >= 3) {
        onUnavailable?.(new Error("Extraction progress socket unavailable."));
        return;
      }
      scheduleReconnect();
    };

    ws.onerror = () => {
      // Browsers always follow a WebSocket error with a close event, where
      // reconnect/refresh handling lives.
    };
  };

  connect();

  return {
    close() {
      closed = true;
      clearRetry();
      const current = socket;
      socket = null;
      if (
        current &&
        (current.readyState === WebSocket.CONNECTING || current.readyState === WebSocket.OPEN)
      ) {
        current.close(1000);
      }
    },
  };
}
