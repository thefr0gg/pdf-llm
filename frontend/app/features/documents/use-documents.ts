import { useEffect, useState } from "react";
import { useNotify } from "~/features/session/notifications";
import { PdfService, type UploadedPdf } from "~/services/pdf.service";

/** The caller's uploads, and which of them were added since the page opened. */
export function useDocuments() {
  const notify = useNotify();
  const [documents, setDocuments] = useState<UploadedPdf[]>([]);
  const [sessionIds, setSessionIds] = useState<Set<string>>(() => new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadLimit, setUploadLimit] = useState(10);
  const [isLimitLoaded, setIsLimitLoaded] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    PdfService.list()
      .then((result) => {
        if (isCurrent) setDocuments(result);
      })
      .catch((cause) => {
        if (isCurrent) notify.failure(cause);
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    PdfService.getUploadLimit()
      .then((result) => {
        if (!isCurrent) return;
        setUploadLimit(result.max_files_per_upload);
        setIsLimitLoaded(true);
      })
      .catch((cause) => {
        if (isCurrent) notify.failure(cause);
      });
    return () => {
      isCurrent = false;
    };
  }, [notify]);

  const upload = async (files: File[]) => {
    if (files.length === 0) return;
    if (files.length > uploadLimit) {
      notify.error(`Sélectionnez au maximum ${uploadLimit} PDF à la fois.`);
      return;
    }

    setIsUploading(true);
    notify.clear();
    try {
      const { results } = await PdfService.uploadMany(files);
      const uploaded = results.flatMap((result) => (result.pdf ? [result.pdf.id] : []));
      const failed = results.filter((result) => result.error !== null);
      setSessionIds((current) => new Set([...current, ...uploaded]));
      if (uploaded.length > 0) {
        notify.success(
          `${uploaded.length} PDF sur ${files.length} téléversés ou déjà présents dans l’historique.`,
        );
      }
      setDocuments(await PdfService.list());
      if (failed.length > 0) {
        notify.error(failed.map((result) => `${result.filename}: ${result.error}`).join("; "));
      }
    } catch (cause) {
      notify.failure(cause);
    } finally {
      setIsUploading(false);
    }
  };

  /** Resolves to false if the PDF is still there. */
  const remove = async (id: string): Promise<boolean> => {
    notify.clear();
    try {
      await PdfService.delete(id);
    } catch (cause) {
      notify.failure(cause);
      return false;
    }
    setDocuments((current) => current.filter((pdf) => pdf.id !== id));
    setSessionIds((current) => new Set([...current].filter((other) => other !== id)));
    return true;
  };

  const sessionDocuments = documents.filter((pdf) => sessionIds.has(pdf.id));

  return {
    documents,
    sessionDocuments,
    isLoading,
    isUploading,
    uploadLimit,
    isLimitLoaded,
    upload,
    remove,
  };
}
