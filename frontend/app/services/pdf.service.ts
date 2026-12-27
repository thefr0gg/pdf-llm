import { apiClient, buildApiWebSocketUrl, fetchApiResponse, refreshAuthSession } from "../lib/api";
import { API_ENDPOINTS } from "../lib/constants";

export interface UploadedPdf {
  id: string;
  user_id: string;
  original_name: string;
  content_type: string;
  size_bytes: number;
  content_sha256: string | null;
  duplicate?: boolean;
  created_at: string;
}

export interface PdfBatchUploadItem {
  filename: string;
  pdf: UploadedPdf | null;
  error: string | null;
}

export interface PdfBatchUploadResponse {
  results: PdfBatchUploadItem[];
}

export interface PdfUploadLimitResponse {
  max_files_per_upload: number;
}

export type PdfExtractionProgressStatus = "idle" | "running" | "completed" | "failed";
export type PdfExtractionStage =
  | "reading_pdf"
  | "initializing_ocr"
  | "ocr"
  | "preparing_text"
  | "retrieval"
  | "llm"
  | "indexing"
  | "saving";

export interface PdfExtractionProgress {
  status: PdfExtractionProgressStatus;
  stage: PdfExtractionStage | null;
  current_page: number | null;
  total_pages: number | null;
}

interface PdfExtractionProgressMessage extends PdfExtractionProgress {
  type: "progress";
  pdf_id: string;
}

/** Callbacks supplied when opening a live extraction-progress stream. */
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

export interface PdfOverviewItem extends UploadedPdf {
  uploader_name: string;
  uploader_is_admin: boolean;
  status: "not_extracted" | "pending" | "verified";
  ocr_duration_ms: number | null;
  ocr_process_cpu_time_ms: number | null;
  ocr_process_peak_rss_bytes: number | null;
  ocr_process_peak_rss_delta_bytes: number | null;
  average_ocr_confidence: number | null;
}

export interface PdfUploadsByUser {
  user_id: string;
  display_name: string;
  is_admin: boolean;
  upload_count: number;
}

export interface PdfOverviewResponse {
  items: PdfOverviewItem[];
  uploads_by_user: PdfUploadsByUser[];
  status_counts: { not_extracted: number; pending: number; verified: number };
  total: number;
  filtered_total: number;
  total_size_bytes: number;
  limit: number;
  offset: number;
}

export interface PdfOverviewFilters {
  search?: string;
  userId?: string;
}

export interface LlmExtractionData {
  document_type: string | null;
  title: string | null;
  summary: string | null;
  parties: { name: string; role: string | null }[];
  dates: { label: string; value: string }[];
  amounts: { label: string; value: string; currency: string | null }[];
  identifiers: { type: string; value: string }[];
  key_values: { label: string; value: string }[];
}

export interface PdfExtractionResponse {
  id: string;
  pdf_id: string;
  page_count: number;
  extracted_text: string;
  analysis: string;
  ocr_data: PdfOcrPageData[] | null;
  pdf_size_bytes: number | null;
  total_duration_ms: number | null;
  ocr_duration_ms: number | null;
  ocr_process_cpu_time_ms: number | null;
  ocr_process_peak_rss_bytes: number | null;
  ocr_process_peak_rss_delta_bytes: number | null;
  llm_duration_ms: number | null;
  extracted_text_chars: number | null;
  analysis_chars: number | null;
  llm_prompt_tokens: number | null;
  llm_completion_tokens: number | null;
  llm_model: string | null;
  ocr_language: string | null;
  rag_reference_count: number | null;
  rag_reference_docs: number | null;
  rag_indexed_chunks: number | null;
  rag_duration_ms: number | null;
  created_at: string;
  corrected_analysis: string | null;
  corrected_pages: string[] | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
}

export interface PdfReviewQueueItem {
  pdf_id: string;
  extraction_id: string;
  original_name: string;
  uploader_name: string;
  extracted_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
}

export interface PdfReviewOverview {
  pending_total: number;
  reviewed_total: number;
  reviewed_last_7_days: number;
  pending: PdfReviewQueueItem[];
  reviewed: PdfReviewQueueItem[];
}

export interface PdfOcrPageData {
  page: number;
  text: string;
  predictions: Record<string, unknown>[];
  /** Absent on results saved before rows were rebuilt. */
  low_confidence?: string[] | null;
}

async function fetchBlob(path: string): Promise<Blob> {
  const url = `${import.meta.env.VITE_API_URL || "http://localhost:8000"}${path}`;
  let response = await fetchApiResponse(url, { credentials: "include" });
  if (response.status === 401 && (await refreshAuthSession())) {
    response = await fetchApiResponse(url, { credentials: "include" });
  }
  if (!response.ok) throw new Error("Could not load PDF");
  return response.blob();
}

export class PdfService {
  static async list(): Promise<UploadedPdf[]> {
    return apiClient.get<UploadedPdf[]>(API_ENDPOINTS.PDFS.LIST);
  }

  static async getOverview(
    limit: number,
    offset: number,
    filters: PdfOverviewFilters = {},
  ): Promise<PdfOverviewResponse> {
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (filters.search?.trim()) query.set("search", filters.search.trim());
    if (filters.userId) query.set("user_id", filters.userId);
    return apiClient.get<PdfOverviewResponse>(`${API_ENDPOINTS.PDFS.LIST}/overview?${query}`);
  }

  static async upload(file: File): Promise<UploadedPdf> {
    return apiClient.upload<UploadedPdf>(API_ENDPOINTS.PDFS.UPLOAD, file);
  }

  static async uploadMany(files: File[]): Promise<PdfBatchUploadResponse> {
    return apiClient.uploadFiles<PdfBatchUploadResponse>(API_ENDPOINTS.PDFS.BATCH_UPLOAD, files);
  }

  static async getUploadLimit(): Promise<PdfUploadLimitResponse> {
    return apiClient.get<PdfUploadLimitResponse>(API_ENDPOINTS.PDFS.UPLOAD_LIMIT);
  }

  static async download(pdf: Pick<UploadedPdf, "id" | "original_name">): Promise<void> {
    const blob = await fetchBlob(API_ENDPOINTS.PDFS.DOWNLOAD(pdf.id));
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = pdf.original_name;
    link.click();
    URL.revokeObjectURL(url);
  }

  static async extract(id: string): Promise<PdfExtractionResponse> {
    return apiClient.post<PdfExtractionResponse>(`${API_ENDPOINTS.PDFS.DOWNLOAD(id)}/extract`);
  }

  /**
   * Open the WebSocket that reports extraction pipeline progress for one PDF.
   *
   * The connection authenticates with the existing HttpOnly cookie, sends a
   * snapshot immediately, and pushes every stage/page update. On an expired
   * session it refreshes the cookie and retries once; transient disconnects
   * reconnect with a short backoff so the last snapshot can recover the UI.
   */
  static openExtractionProgress(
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
      const ws = new WebSocket(
        buildApiWebSocketUrl(API_ENDPOINTS.PDFS.EXTRACTION_PROGRESS_WS(id)),
      );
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

  static async listExtractions(id: string): Promise<PdfExtractionResponse[]> {
    return apiClient.get<PdfExtractionResponse[]>(`${API_ENDPOINTS.PDFS.DOWNLOAD(id)}/extractions`);
  }

  static async getReviewOverview(): Promise<PdfReviewOverview> {
    return apiClient.get<PdfReviewOverview>(API_ENDPOINTS.PDFS.REVIEW_OVERVIEW);
  }

  static async getReviewQueue(reviewed: boolean): Promise<PdfReviewQueueItem[]> {
    return apiClient.get<PdfReviewQueueItem[]>(`${API_ENDPOINTS.PDFS.REVIEW_QUEUE}?reviewed=${reviewed}`);
  }

  static async review(id: string, extractionId: string, data: LlmExtractionData & { corrected_pages?: string[] }): Promise<PdfExtractionResponse> {
    return apiClient.put<PdfExtractionResponse>(API_ENDPOINTS.PDFS.REVIEW(id, extractionId), data);
  }

  /** One page as an image, in the pixel space of the OCR boxes. */
  static async fetchPageImage(id: string, page: number): Promise<Blob> {
    return fetchBlob(API_ENDPOINTS.PDFS.PAGE_IMAGE(id, page));
  }

  static async delete(id: string): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.PDFS.DELETE(id));
  }
}
