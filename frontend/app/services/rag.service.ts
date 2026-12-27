/**
 * RAG transfer service: moving verified records between deployments.
 */

import { apiClient, fetchBlob } from "../lib/api";
import { API_ENDPOINTS } from "../lib/constants";

export interface ImportedSummary {
  documents: number;
  last_imported_at: string | null;
}

export interface ImportResult {
  added: number;
  replaced: number;
}

export class RagService {
  /** Download the export file and report what it holds. */
  static async exportRecords(): Promise<{ records: number; skipped: number }> {
    const blob = await fetchBlob(API_ENDPOINTS.RAG.EXPORT);
    const content = JSON.parse(await blob.text()) as { records: unknown[]; skipped: number };
    if (content.records.length > 0) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rag-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    }
    return { records: content.records.length, skipped: content.skipped };
  }

  static async importRecords(file: File): Promise<ImportResult> {
    return apiClient.upload<ImportResult>(API_ENDPOINTS.RAG.IMPORT, file);
  }

  static async getImported(): Promise<ImportedSummary> {
    return apiClient.get<ImportedSummary>(API_ENDPOINTS.RAG.IMPORTED);
  }

  static async removeImported(): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.RAG.IMPORTED);
  }
}
