import { useEffect, useState } from "react";
import { Download, ZoomIn, ZoomOut } from "lucide-react";
import { Loader } from "~/components/common";
import { Bilingual } from "~/lib/i18n";
import type { UncertainText } from "~/lib/ocr";
import { formatError } from "~/lib/utils";
import { PdfService } from "~/services/pdf.service";

const ZOOMS = [1, 1.5, 2, 3];
/** Page pixels added around a box so the outline does not cover the glyphs. */
const PADDING = 6;

interface Props {
  pdfId: string;
  name: string;
  pageCount: number;
  uncertain: UncertainText[];
  focused: number | null;
  onSelect: (id: number) => void;
  onError: (message: string) => void;
}

/** The document's pages with a rectangle around each piece of uncertain text. */
export function PageViewer({ pdfId, name, pageCount, onError, ...boxes }: Props) {
  const [zoom, setZoom] = useState(0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-end gap-1 border-b border-line-soft px-2 py-1 text-ink-muted">
        <button
          type="button"
          aria-label="Réduire"
          title="Réduire"
          disabled={zoom === 0}
          onClick={() => setZoom(zoom - 1)}
          className="cursor-pointer rounded p-1.5 hover:bg-surface-hover disabled:cursor-default disabled:opacity-40"
        >
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="w-12 text-center text-xs">{ZOOMS[zoom] * 100} %</span>
        <button
          type="button"
          aria-label="Agrandir"
          title="Agrandir"
          disabled={zoom === ZOOMS.length - 1}
          onClick={() => setZoom(zoom + 1)}
          className="cursor-pointer rounded p-1.5 hover:bg-surface-hover disabled:cursor-default disabled:opacity-40"
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Télécharger le PDF"
          title="Télécharger le PDF"
          onClick={() =>
            void PdfService.download({ id: pdfId, original_name: name }).catch((cause) =>
              onError(formatError(cause)),
            )
          }
          className="cursor-pointer rounded p-1.5 hover:bg-surface-hover"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-surface-subtle p-3">
        <div className="space-y-3" style={{ width: `${ZOOMS[zoom] * 100}%` }}>
          {Array.from({ length: pageCount }, (_, index) => (
            <Page key={index} pdfId={pdfId} page={index + 1} onError={onError} {...boxes} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Page({
  pdfId,
  page,
  uncertain,
  focused,
  onSelect,
  onError,
}: { pdfId: string; page: number } & Pick<
  Props,
  "uncertain" | "focused" | "onSelect" | "onError"
>) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Natural image size, needed to place boxes given in image pixels.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let isCurrent = true;
    PdfService.fetchPageImage(pdfId, page)
      .then((blob) => {
        if (!isCurrent) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((cause) => {
        if (!isCurrent) return;
        setFailed(true);
        onError(formatError(cause));
      });
    return () => {
      isCurrent = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [pdfId, page, onError]);

  if (!url) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-ink-muted">
        {failed ? (
          <Bilingual fr={`Page ${page} indisponible.`} en={`Page ${page} unavailable.`} />
        ) : (
          <Loader />
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <img
        src={url}
        alt={`Page ${page}`}
        className="block w-full rounded-sm shadow"
        onLoad={(event) =>
          setSize({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          })
        }
      />
      {size &&
        uncertain.map((item) => {
          if (item.page !== page || !item.box) return null;
          const [left, top, right, bottom] = item.box;
          const isFocused = focused === item.id;
          return (
            <button
              key={item.id}
              id={`box-${item.id}`}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-label={`À contrôler ${item.id + 1} : ${item.text}`}
              title={`${item.id + 1}. ${item.text}`}
              className={`absolute cursor-pointer rounded-sm border-2 border-highlight-line ${isFocused ? "z-10 bg-highlight-line/25 outline-4 outline-highlight-line/50" : "bg-highlight-line/10"}`}
              style={{
                left: `${((left - PADDING) / size.width) * 100}%`,
                top: `${((top - PADDING) / size.height) * 100}%`,
                width: `${((right - left + PADDING * 2) / size.width) * 100}%`,
                height: `${((bottom - top + PADDING * 2) / size.height) * 100}%`,
              }}
            >
              <span className="pointer-events-none absolute -left-0.5 bottom-full rounded-t-sm border border-b-0 border-highlight-line bg-highlight px-1 text-[10px] font-semibold leading-4 text-on-highlight">
                {item.id + 1}
              </span>
            </button>
          );
        })}
    </div>
  );
}
