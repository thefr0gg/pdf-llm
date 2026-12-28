import { apiClient, fetchBlob } from "../lib/api";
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

/** Callbacks supplied when opening a live extraction-progress stream. */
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
  reviewer_name: string | null;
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
    return apiClient.get<PdfOverviewResponse>(`${API_ENDPOINTS.PDFS.OVERVIEW}?${query}`);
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
    return apiClient.post<PdfExtractionResponse>(API_ENDPOINTS.PDFS.EXTRACT(id));
  }

  static async listExtractions(id: string): Promise<PdfExtractionResponse[]> {
    return apiClient.get<PdfExtractionResponse[]>(API_ENDPOINTS.PDFS.EXTRACTIONS(id));
  }

  static async getReviewOverview(): Promise<PdfReviewOverview> {
    return apiClient.get<PdfReviewOverview>(API_ENDPOINTS.PDFS.REVIEW_OVERVIEW);
  }

  static async getReviewQueue(reviewed: boolean): Promise<PdfReviewQueueItem[]> {
    return apiClient.get<PdfReviewQueueItem[]>(
      `${API_ENDPOINTS.PDFS.REVIEW_QUEUE}?reviewed=${reviewed}`,
    );
  }

  static async review(
    id: string,
    extractionId: string,
    data: LlmExtractionData & { corrected_pages?: string[] },
  ): Promise<PdfExtractionResponse> {
    return apiClient.put<PdfExtractionResponse>(API_ENDPOINTS.PDFS.REVIEW(id, extractionId), data);
  }

  /** One page as an image, in the pixel space of the OCR boxes. */
  static async getPageCount(id: string): Promise<number> {
    const data = await apiClient.get<{ page_count: number }>(API_ENDPOINTS.PDFS.PAGE_COUNT(id));
    return data.page_count;
  }

  static async fetchPageImage(id: string, page: number): Promise<Blob> {
    return fetchBlob(API_ENDPOINTS.PDFS.PAGE_IMAGE(id, page));
  }

  static async delete(id: string): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.PDFS.DELETE(id));
  }
}
