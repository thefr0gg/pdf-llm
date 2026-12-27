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

  /**
   * Put a new result at the top of a list already fetched. One not fetched yet
   * is left alone, so that opening it still brings the older results too.
   */
  const add = useCallback((pdfId: string, result: PdfExtractionResponse) => {
    setByPdf((current) => {
      const saved = current[pdfId];
      if (!saved) return current;
      return { ...current, [pdfId]: [result, ...saved.filter((item) => item.id !== result.id)] };
    });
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
