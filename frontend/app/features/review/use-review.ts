import { useCallback, useEffect, useState } from "react";
import { useNotify } from "~/features/session/notifications";
import {
  PdfService,
  type LlmExtractionData,
  type PdfOcrPageData,
  type PdfReviewQueueItem,
} from "~/services/pdf.service";
import { parseExtraction } from "./fields";

/** An extraction opened for review. */
export interface ReviewDocument {
  item: PdfReviewQueueItem;
  data: LlmExtractionData;
  pageCount: number;
  ocrText: string;
  /** The pages as the OCR read them. */
  ocrData: PdfOcrPageData[];
  /** Their text as it now stands, one string per page. */
  texts: string[];
}

/** The queue, and the document picked from it. */
export function useReview(arrival: PdfReviewQueueItem | undefined) {
  const notify = useNotify();
  const [showReviewed, setShowReviewed] = useState(false);
  const [queue, setQueue] = useState<PdfReviewQueueItem[] | null>(null);
  const [selected, setSelected] = useState<ReviewDocument | null>(null);
  // Kept from the first render: going back to the list must not reopen it.
  const [initialItem] = useState(arrival);

  const loadQueue = useCallback(() => {
    setQueue(null);
    PdfService.getReviewQueue(showReviewed)
      .then(setQueue)
      .catch((cause) => {
        setQueue([]);
        notify.failure(cause);
      });
  }, [showReviewed, notify]);

  useEffect(loadQueue, [loadQueue]);

  const open = useCallback(
    async (item: PdfReviewQueueItem) => {
      try {
        const history = await PdfService.listExtractions(item.pdf_id);
        const extraction = history.find((entry) => entry.id === item.extraction_id);
        const data =
          extraction && parseExtraction(extraction.corrected_analysis ?? extraction.analysis);
        if (!extraction || !data) {
          notify.error("Ce résultat ne peut pas être modifié. Relancez l’extraction.");
          return;
        }
        const ocrData = extraction.ocr_data ?? [];
        setSelected({
          item,
          data,
          pageCount: extraction.page_count,
          ocrText: extraction.extracted_text,
          ocrData,
          texts: ocrData.map((page, index) => extraction.corrected_pages?.[index] ?? page.text),
        });
      } catch (cause) {
        notify.failure(cause);
      }
    },
    [notify],
  );

  useEffect(() => {
    if (initialItem) void open(initialItem);
  }, [initialItem, open]);

  const close = () => setSelected(null);

  return {
    queue,
    showReviewed,
    toggleReviewed: () => setShowReviewed((current) => !current),
    selected,
    open,
    close,
    finishReview: () => {
      close();
      notify.success("Extraction vérifiée.");
      loadQueue();
    },
  };
}
