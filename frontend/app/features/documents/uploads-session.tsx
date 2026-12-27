import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import type { PdfExtractionResponse } from "~/services/pdf.service";
import { useExtraction } from "./use-extraction";

/**
 * What has to outlive the Documents page: this visit's uploads and whatever is
 * still running. The layout holds it, so changing pages loses nothing.
 */
function useUploadsState() {
  const [sessionIds, setSessionIds] = useState<Set<string>>(() => new Set());
  const [isUploading, setIsUploading] = useState(false);
  /** Grows when an upload finishes, so an open list knows to reload. */
  const [uploadCount, setUploadCount] = useState(0);
  const [lastResult, setLastResult] = useState<{
    pdfId: string;
    result: PdfExtractionResponse;
  } | null>(null);

  const extraction = useExtraction(
    useCallback((pdfId, result) => setLastResult({ pdfId, result }), []),
  );

  const finishUpload = useCallback((ids: string[]) => {
    setSessionIds((current) => new Set([...current, ...ids]));
    setUploadCount((current) => current + 1);
  }, []);

  const removeFromSession = useCallback((id: string) => {
    setSessionIds((current) => new Set([...current].filter((other) => other !== id)));
  }, []);

  return {
    sessionIds,
    isUploading,
    setIsUploading,
    uploadCount,
    finishUpload,
    removeFromSession,
    lastResult,
    extraction,
  };
}

const UploadsContext = createContext<ReturnType<typeof useUploadsState> | null>(null);

export function UploadsProvider({ children }: { children: ReactNode }) {
  const state = useUploadsState();
  return <UploadsContext.Provider value={state}>{children}</UploadsContext.Provider>;
}

export function useUploads() {
  const uploads = useContext(UploadsContext);
  if (!uploads) throw new Error("useUploads needs the app layout");
  return uploads;
}
