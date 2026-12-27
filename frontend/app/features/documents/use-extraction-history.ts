import { useCallback, useState } from "react";
import { useNotify } from "~/features/session/notifications";
import { PdfService, type PdfExtractionResponse } from "~/services/pdf.service";

/** Saved results per PDF, fetched the first time a PDF is opened. */
export function useExtractionHistory() {
  const notify = useNotify();
  const [byPdf, setByPdf] = useState<Record<string, PdfExtractionResponse[]>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  /** Resolves to false if the results could not be fetched. */
  const load = async (pdfId: string): Promise<boolean> => {
    if (pdfId in byPdf) return true;
    setLoadingId(pdfId);
    try {
      const results = await PdfService.listExtractions(pdfId);
      setByPdf((current) => ({ ...current, [pdfId]: results }));
      return true;
    } catch (cause) {
      notify.failure(cause);
      return false;
    } finally {
      setLoadingId(null);
    }
  };

  /** Put a new result at the top without fetching again. */
  const add = useCallback((pdfId: string, result: PdfExtractionResponse) => {
    setByPdf((current) => ({
      ...current,
      [pdfId]: [result, ...(current[pdfId] ?? []).filter((item) => item.id !== result.id)],
    }));
  }, []);

  const forget = useCallback((pdfId: string) => {
    setByPdf((current) => {
      const updated = { ...current };
      delete updated[pdfId];
      return updated;
    });
  }, []);

  return { byPdf, loadingId, load, add, forget };
}
