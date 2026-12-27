import { useEffect, useState } from "react";
import { useNotify } from "~/features/session/notifications";
import { useSession } from "~/features/session/session";
import { createLogger } from "~/lib/logger";
import { formatError } from "~/lib/utils";
import { openExtractionProgress } from "~/services/extraction-progress";
import {
  PdfService,
  type PdfExtractionProgress,
  type PdfExtractionResponse,
  type UploadedPdf,
} from "~/services/pdf.service";

const log = createLogger("PDF");

/** How long to wait for the progress socket before extracting without it. */
const PROGRESS_WAIT_MS = 2000;

export interface BatchProgress {
  current: number;
  total: number;
  name: string;
}

/** Runs extractions, one PDF or several in turn, and reports their progress. */
export function useExtraction(onResult: (pdfId: string, result: PdfExtractionResponse) => void) {
  const notify = useNotify();
  const { setBusy } = useSession();
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<PdfExtractionProgress | null>(null);
  const [batch, setBatch] = useState<BatchProgress | null>(null);
  const [isBatch, setIsBatch] = useState(false);
  const isRunning = extractingId !== null || isBatch;

  // Block navigation and warn before closing the tab while one is running.
  useEffect(() => {
    setBusy(isRunning);
    if (!isRunning) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      setBusy(false);
    };
  }, [isRunning, setBusy]);

  /** Resolves to the error message, or null on success. */
  const extract = async (pdf: UploadedPdf): Promise<string | null> => {
    log.info("Extraction started", { pdfId: pdf.id, name: pdf.original_name });
    setExtractingId(pdf.id);
    setProgress({ status: "running", stage: "reading_pdf", current_page: null, total_pages: null });
    notify.clear();

    // The progress socket is subscribed before the extraction POST starts so
    // fast early stages are not missed. Readiness also resolves when the
    // socket fails, keeping progress reporting non-blocking for extraction.
    let markReady!: () => void;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });
    const readyTimeout = window.setTimeout(markReady, PROGRESS_WAIT_MS);
    const stream = openExtractionProgress(pdf.id, {
      onProgress: setProgress,
      onReady: markReady,
      onUnavailable: (cause) => {
        log.warn("Extraction progress stream unavailable", { pdfId: pdf.id, cause });
        markReady();
      },
    });

    try {
      await ready;
      window.clearTimeout(readyTimeout);
      const result = await PdfService.extract(pdf.id);
      log.info("Extraction completed", { pdfId: pdf.id, pages: result.page_count });
      onResult(pdf.id, result);
      notify.success("Données PDF extraites.");
      return null;
    } catch (cause) {
      log.error("Extraction failed", { pdfId: pdf.id, cause });
      const message = formatError(cause);
      notify.error(message);
      return message;
    } finally {
      window.clearTimeout(readyTimeout);
      stream.close();
      setProgress(null);
      setExtractingId(null);
    }
  };

  const extractAll = async (pdfs: UploadedPdf[]) => {
    if (pdfs.length === 0) return;
    setIsBatch(true);
    notify.clear();
    const failures: string[] = [];
    try {
      for (const [index, pdf] of pdfs.entries()) {
        setBatch({ current: index + 1, total: pdfs.length, name: pdf.original_name });
        const message = await extract(pdf);
        if (message) failures.push(`${pdf.original_name}: ${message}`);
      }
      if (failures.length > 0) {
        notify.success(
          `Extraction terminée pour ${pdfs.length - failures.length} PDF sur ${pdfs.length}.`,
        );
        notify.error(failures.join("; "));
      } else {
        notify.success(`Extraction terminée pour les ${pdfs.length} PDF.`);
      }
    } finally {
      setIsBatch(false);
      setBatch(null);
    }
  };

  return { extractingId, progress, batch, isBatch, isRunning, extract, extractAll };
}
