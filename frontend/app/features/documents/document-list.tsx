import { Download, History, Play, Trash2 } from "lucide-react";
import { Button, Loader } from "~/components/ui";
import { Bilingual } from "~/lib/i18n";
import type { PdfExtractionProgress, UploadedPdf } from "~/services/pdf.service";
import { ExtractionProgressLabel, ExtractionStages } from "./extraction-stages";
import type { BatchProgress } from "./use-extraction";

// Icon buttons without the usual button background.
const ICON_BUTTON =
  "h-8 w-8 shrink-0 bg-transparent p-0 shadow-none hover:translate-y-0 hover:bg-transparent hover:shadow-none active:translate-y-0 active:bg-transparent active:shadow-none disabled:bg-transparent";

interface Props {
  /** The PDFs uploaded since the page opened. */
  documents: UploadedPdf[];
  uploadLimit: number;
  isLimitLoaded: boolean;
  isUploading: boolean;
  extractingId: string | null;
  isBatch: boolean;
  batch: BatchProgress | null;
  progress: PdfExtractionProgress | null;
  /** The name of the PDF being extracted on its own. */
  extractingName: string | undefined;
  openingId: string | null;
  onUpload: (files: File[]) => void;
  onExtract: (pdf: UploadedPdf) => void;
  onExtractAll: () => void;
  onOpen: (pdf: UploadedPdf) => void;
  onShowHistory: () => void;
  onDownload: (pdf: UploadedPdf) => void;
  onRemove: (id: string) => void;
}

export function DocumentList(props: Props) {
  const { documents, isUploading, extractingId, isBatch, batch } = props;
  const isExtracting = extractingId !== null;
  const isBusy = isUploading || isBatch || isExtracting;
  const uploadDisabled = isBusy || !props.isLimitLoaded;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">
            <Bilingual fr="Documents PDF" en="PDF documents" />
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            <Bilingual
              fr="Téléversez et gérez vos fichiers PDF."
              en="Upload and manage your PDF files."
            />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={documents.length === 0 || isBusy}
            onClick={props.onExtractAll}
          >
            <Bilingual
              fr={`Tout extraire (${documents.length})`}
              en={`Extract all (${documents.length})`}
            />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={isBusy}
            onClick={props.onShowHistory}
          >
            <History className="mr-2 h-4 w-4" aria-hidden="true" />
            <Bilingual fr="Historique" en="History" />
          </Button>
          <label
            className={`inline-flex h-10 cursor-pointer items-center rounded-md bg-brand px-4 text-sm font-medium text-on-brand transition-colors duration-150 hover:bg-brand-hover ${uploadDisabled ? "pointer-events-none opacity-60" : ""}`}
          >
            {isUploading ? (
              <Bilingual fr="Téléversement..." en="Uploading PDFs..." />
            ) : (
              <Bilingual fr="Téléverser des PDF" en="Upload PDFs" />
            )}
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              multiple
              disabled={uploadDisabled}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                props.onUpload(files);
              }}
            />
          </label>
        </div>
      </div>

      {(isExtracting || isBatch) && (
        <div
          className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-line-card bg-surface-raised px-3 py-2 text-sm text-ink-secondary"
          role="status"
        >
          <Loader size="sm" />
          {batch ? (
            <span>
              <Bilingual
                fr={`PDF ${batch.current} sur ${batch.total} : ${batch.name}`}
                en={`PDF ${batch.current} of ${batch.total}: ${batch.name}`}
              />
              {" · "}
            </span>
          ) : isExtracting ? (
            <span>
              {props.extractingName}
              {" · "}
            </span>
          ) : null}
          <span className="font-medium">
            <ExtractionProgressLabel progress={props.progress} />
          </span>
          <div className="basis-full">
            <ExtractionStages progress={props.progress} />
          </div>
        </div>
      )}

      <p className="mb-4 text-xs text-ink-muted">
        <Bilingual
          fr={`Sélectionnez jusqu’à ${props.uploadLimit} PDF à la fois.`}
          en={`Select up to ${props.uploadLimit} PDFs at once.`}
        />
      </p>

      {documents.length === 0 ? (
        <div className="rounded-md border border-dashed border-line-dashed py-12 text-center">
          <p className="text-sm font-medium text-ink-secondary">
            <Bilingual fr="Aucun PDF téléversé" en="No PDFs uploaded" />
          </p>
          <p className="mt-1 text-sm text-ink-faint">
            <Bilingual fr="Choisissez un PDF pour commencer." en="Choose a PDF to begin." />
          </p>
        </div>
      ) : (
        <div className="divide-y divide-line-soft border-t border-line-soft">
          {documents.map((pdf) => (
            <div key={pdf.id} className="flex items-center justify-between gap-4 py-4">
              <div className="min-w-0">
                <button
                  type="button"
                  className="truncate text-left text-sm font-medium text-ink-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  disabled={props.openingId !== null}
                  onClick={() => props.onOpen(pdf)}
                >
                  {pdf.original_name}
                </button>
                <p className="mt-1 text-xs text-ink-faint">
                  {Math.max(1, Math.round(pdf.size_bytes / 1024))} KB
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className={ICON_BUTTON}
                  onClick={() => props.onExtract(pdf)}
                  disabled={isUploading || isBatch || (isExtracting && extractingId !== pdf.id)}
                  aria-label="Extraire les données"
                  title="Extraire les données"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className={ICON_BUTTON}
                  onClick={() => props.onDownload(pdf)}
                  aria-label="Télécharger le PDF"
                  title="Télécharger le PDF"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  className={`${ICON_BUTTON} border-transparent hover:border-transparent active:border-transparent disabled:border-transparent`}
                  onClick={() => props.onRemove(pdf.id)}
                  disabled={isBatch || isExtracting}
                  aria-label="Supprimer le PDF"
                  title="Supprimer le PDF"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
