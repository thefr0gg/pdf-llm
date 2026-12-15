import { apiClient } from "../lib/api";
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

export interface PdfExtractionResponse {
  id: string;
  pdf_id: string;
  page_count: number;
  extracted_text: string;
  analysis: string;
  created_at: string;
}

export class PdfService {
  static async list(): Promise<UploadedPdf[]> {
    return apiClient.get<UploadedPdf[]>(API_ENDPOINTS.PDFS.LIST);
  }

  static async upload(file: File): Promise<UploadedPdf> {
    return apiClient.upload<UploadedPdf>(API_ENDPOINTS.PDFS.UPLOAD, file);
  }

  static async download(pdf: UploadedPdf): Promise<void> {
    const response = await fetch(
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

  static async listExtractions(id: string): Promise<PdfExtractionResponse[]> {
    return apiClient.get<PdfExtractionResponse[]>(`${API_ENDPOINTS.PDFS.DOWNLOAD(id)}/extractions`);
  }

  static async delete(id: string): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.PDFS.DELETE(id));
  }
}
