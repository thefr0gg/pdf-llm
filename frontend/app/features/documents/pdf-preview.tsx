import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, X } from "lucide-react";
import { Button, Loading } from "~/components/ui";
import { PageViewer } from "~/features/review/page-viewer";
import { useNotify } from "~/features/session/notifications";
import { PdfService } from "~/services/pdf.service";

interface Props {
  pdfId: string;
  name: string;
}

/** An icon button that slides the document's pages in from the right. */
export function PdfPreviewButton({ pdfId, name }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="w-10 px-0"
        aria-label="Aperçu du PDF"
        title="Aperçu du PDF"
        onClick={() => setIsOpen(true)}
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
      </Button>
      {isOpen &&
        // Outside the page, whose entrance animation would confine a fixed panel.
        createPortal(
          <div
            className="fixed inset-0 z-50 flex justify-end bg-overlay"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={name}
              className="flex h-full w-full animate-slide-in flex-col border-l border-line bg-surface shadow-xl sm:w-[640px] sm:max-w-[90vw]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-line-soft px-3 py-2">
                <h2 className="truncate text-sm font-semibold text-ink">{name}</h2>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Fermer"
                  title="Fermer"
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1">
                <Pages pdfId={pdfId} name={name} onFail={close} />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function Pages({ pdfId, name, onFail }: Props & { onFail: () => void }) {
  const notify = useNotify();
  const fail = useRef(onFail);
  fail.current = onFail;
  const [pageCount, setPageCount] = useState<number | null>(null);

  useEffect(() => {
    let isCurrent = true;
    PdfService.getPageCount(pdfId)
      .then((count) => {
        if (isCurrent) setPageCount(count);
      })
      .catch((cause) => {
        if (!isCurrent) return;
        notify.failure(cause);
        fail.current();
      });
    return () => {
      isCurrent = false;
    };
  }, [pdfId, notify]);

  if (pageCount === null) return <Loading />;

  return (
    <PageViewer
      pdfId={pdfId}
      name={name}
      pageCount={pageCount}
      uncertain={[]}
      focused={null}
      onSelect={() => {}}
    />
  );
}
