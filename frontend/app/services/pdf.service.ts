import { apiClient, fetchApiResponse } from "../lib/api";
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

export interface PdfExtractionProgress {
  status: "idle" | "running";
  stage: "reading_pdf" | "initializing_ocr" | "ocr" | "preparing_text" | "llm" | "saving" | null;
  current_page: number | null;
  total_pages: number | null;
}

export interface PdfOverviewItem extends UploadedPdf {
  uploader_name: string;
  uploader_is_admin: boolean;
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
  created_at: string;
}

export interface PdfOcrPageData {
  page: number;
  text: string;
  predictions: Record<string, unknown>[];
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

  static async download(pdf: UploadedPdf): Promise<void> {
    const response = await fetchApiResponse(
      `${import.meta.env.VITE_API_URL || "http://localhost:8000"}${API_ENDPOINTS.PDFS.DOWNLOAD(pdf.id)}`,
      { credentials: "include" },
    );
    if (!response.ok) throw new Error("Could not download PDF");

    const blob = await response.blob();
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

  static async getExtractionProgress(id: string): Promise<PdfExtractionProgress> {
    return apiClient.get<PdfExtractionProgress>(API_ENDPOINTS.PDFS.EXTRACTION_PROGRESS(id));
  }

  static async listExtractions(id: string): Promise<PdfExtractionResponse[]> {
    return apiClient.get<PdfExtractionResponse[]>(`${API_ENDPOINTS.PDFS.DOWNLOAD(id)}/extractions`);
  }

  static async delete(id: string): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.PDFS.DELETE(id));
  }
}
