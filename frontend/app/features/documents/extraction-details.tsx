import type { ReactNode } from "react";
import { formatDateTime } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import type { PdfExtractionResponse } from "~/services/pdf.service";
import { CopyButton, JsonCodeBlock, LlmResponseBlock } from "./code-blocks";
import { ExtractionMetrics } from "./extraction-metrics";

interface Props {
  extraction: PdfExtractionResponse;
  title: ReactNode;
  fallbackPdfSizeBytes?: number;
  unavailableOcrData?: ReactNode;
}

/** One saved extraction: its measurements, its result and the OCR behind it. */
export function ExtractionDetails({
  extraction,
  title,
  fallbackPdfSizeBytes,
  unavailableOcrData = (
    <Bilingual
      fr="Les données OCR brutes ne sont pas disponibles."
      en="Raw OCR data is unavailable."
    />
  ),
}: Props) {
  const ocrText = extraction.corrected_pages?.join("\n\n") ?? extraction.extracted_text;

  return (
    <article className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <time className="text-xs text-ink-faint" dateTime={extraction.created_at}>
          {formatDateTime(extraction.created_at)}
        </time>
      </div>
      <p className="mt-1 text-xs text-ink-faint">{extraction.page_count} pages</p>
      <ExtractionMetrics extraction={extraction} fallbackPdfSizeBytes={fallbackPdfSizeBytes} />
      {extraction.reviewed_at && (
        <p className="mt-3 text-xs font-medium text-success">
          <Bilingual
            fr={`Vérifié par ${extraction.reviewed_by}`}
            en={`Verified by ${extraction.reviewed_by}`}
          />
        </p>
      )}
      <LlmResponseBlock
        value={extraction.corrected_analysis ?? extraction.analysis}
        maxHeight="max-h-96"
      />
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-ink-muted">
          <Bilingual fr="Afficher le texte OCR" en="Show OCR text" />
        </summary>
        <div className="mt-2">
          <CopyButton text={ocrText} contentType="OCR text" />
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-surface-subtle p-3 text-xs text-ink-secondary">
            {ocrText}
          </pre>
        </div>
      </details>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-ink-muted">
          <Bilingual fr="Afficher les données OCR JSON brutes" en="Show raw OCR JSON" />
        </summary>
        {extraction.ocr_data ? (
          <JsonCodeBlock value={extraction.ocr_data} />
        ) : (
          <p className="mt-2 text-xs text-ink-muted">{unavailableOcrData}</p>
        )}
      </details>
    </article>
  );
}
