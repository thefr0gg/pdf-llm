import { Trash2 } from "lucide-react";
import { AdminBadge } from "~/components/ui";
import { formatConfidence, formatDateTime, formatDuration, formatFileSize } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import type { PdfOverviewItem } from "~/services/pdf.service";

interface Props {
  items: PdfOverviewItem[];
  onOpen: (pdf: PdfOverviewItem) => void;
  onDelete: (pdf: PdfOverviewItem) => void;
}

function DeleteButton({
  pdf,
  onDelete,
  className = "",
}: {
  pdf: PdfOverviewItem;
  onDelete: Props["onDelete"];
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onDelete(pdf)}
      aria-label={`Supprimer ${pdf.original_name}`}
      title="Supprimer le PDF"
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-danger-bg hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
    >
      <Trash2 className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function Uploader({ pdf }: { pdf: PdfOverviewItem }) {
  return pdf.uploader_is_admin ? <AdminBadge /> : pdf.uploader_name;
}

// The same measurements feed the wide table and the narrow cards.
const MEASUREMENTS: Array<{
  /** Column heading in the table. */
  column: [fr: string, en: string];
  /** Label in a card. */
  card: [fr: string, en: string];
  value: (pdf: PdfOverviewItem) => string;
}> = [
  {
    column: ["Taille", "Size"],
    card: ["Taille", "Size"],
    value: (pdf) => formatFileSize(pdf.size_bytes),
  },
  {
    column: ["Durée OCR", "OCR time"],
    card: ["Durée OCR", "OCR time"],
    value: (pdf) => formatDuration(pdf.ocr_duration_ms),
  },
  {
    column: ["Temps CPU OCR", "OCR CPU time"],
    card: ["Temps CPU OCR", "OCR CPU time"],
    value: (pdf) => formatDuration(pdf.ocr_process_cpu_time_ms),
  },
  {
    column: ["Mémoire max.", "Peak memory"],
    card: ["Mémoire max.", "Peak memory"],
    value: (pdf) => formatFileSize(pdf.ocr_process_peak_rss_bytes),
  },
  {
    column: ["Confiance", "Confidence"],
    card: ["Confiance moyenne", "Avg. confidence"],
    value: (pdf) => formatConfidence(pdf.average_ocr_confidence),
  },
];

/** The admin's list of everyone's documents: a table, or cards when narrow. */
export function UploadsTable({ items, onOpen, onDelete }: Props) {
  const nameButton = (pdf: PdfOverviewItem, className: string) => (
    <button
      type="button"
      className={`text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
      onClick={() => onOpen(pdf)}
    >
      {pdf.original_name}
    </button>
  );

  return (
    <div
      className="mt-4 max-h-[34rem] overflow-y-auto border-t border-line-soft"
      role="region"
      aria-label="PDF uploads"
    >
      <table className="hidden w-full table-fixed text-left text-xs xl:table">
        <colgroup>
          {[
            "w-[18%]",
            "w-[14%]",
            "w-[18%]",
            "w-[8%]",
            "w-[10%]",
            "w-[10%]",
            "w-[10%]",
            "w-[6%]",
            "w-[6%]",
          ].map((width, index) => (
            <col key={index} className={width} />
          ))}
        </colgroup>
        <thead className="sticky top-0 z-10 bg-surface text-ink-muted">
          <tr>
            <th className="break-words px-2 py-3 font-medium">
              <Bilingual fr="Document" en="Document" />
            </th>
            <th className="break-words px-2 py-3 font-medium">
              <Bilingual fr="Téléversé par" en="Uploaded by" />
            </th>
            <th className="break-words px-2 py-3 font-medium">
              <Bilingual fr="Date" en="Date" />
            </th>
            {MEASUREMENTS.map(({ column: [fr, en] }) => (
              <th
                key={en}
                className={`${en === "Confidence" ? "whitespace-nowrap px-1" : "break-words px-2"} py-3 text-right font-medium`}
              >
                <Bilingual fr={fr} en={en} />
              </th>
            ))}
            <th className="px-2 py-3 text-center font-medium">
              <Bilingual fr="Action" en="Action" />
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {items.map((pdf) => (
            <tr key={pdf.id}>
              <td className="break-words px-2 py-3 font-medium text-ink-secondary">
                {nameButton(pdf, "min-w-0 max-w-full break-all")}
              </td>
              <td className="break-words px-2 py-3 text-ink-muted">
                <Uploader pdf={pdf} />
              </td>
              <td className="break-words px-2 py-3 text-ink-muted">
                <time dateTime={pdf.created_at}>{formatDateTime(pdf.created_at)}</time>
              </td>
              {MEASUREMENTS.map(({ column: [, en], value }) => (
                <td key={en} className="break-words px-2 py-3 text-right text-ink-muted">
                  {value(pdf)}
                </td>
              ))}
              <td className="px-2 py-3 text-center">
                <DeleteButton pdf={pdf} onDelete={onDelete} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-line-soft xl:hidden">
        {items.map((pdf) => (
          <li key={pdf.id} className="py-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="flex items-start gap-2">
                  {nameButton(
                    pdf,
                    "min-w-0 flex-1 break-words text-sm font-medium text-ink-secondary",
                  )}
                  <DeleteButton pdf={pdf} onDelete={onDelete} className="shrink-0" />
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  <Bilingual fr="Téléversé par" en="Uploaded by" />: <Uploader pdf={pdf} />
                </p>
                <time className="mt-1 block text-xs text-ink-muted" dateTime={pdf.created_at}>
                  {formatDateTime(pdf.created_at)}
                </time>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                {MEASUREMENTS.map(({ card: [fr, en], value }) => (
                  <div key={en}>
                    <dt className="text-ink-muted">
                      <Bilingual fr={fr} en={en} />
                    </dt>
                    <dd className="mt-0.5 break-words text-ink-secondary">{value(pdf)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
