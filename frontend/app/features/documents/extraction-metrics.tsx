import { formatCount, formatDuration, formatFileSize } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import type { PdfExtractionResponse } from "~/services/pdf.service";

interface Props {
  extraction: PdfExtractionResponse;
  /** Used for results saved before the size was recorded with them. */
  fallbackPdfSizeBytes?: number;
}

/** The measurements taken while one extraction ran. */
export function ExtractionMetrics({ extraction: e, fallbackPdfSizeBytes }: Props) {
  const metrics: Array<[fr: string, en: string, value: string]> = [
    ["Taille du PDF", "PDF size", formatFileSize(e.pdf_size_bytes ?? fallbackPdfSizeBytes)],
    ["Durée totale", "Total time", formatDuration(e.total_duration_ms)],
    ["Temps OCR", "OCR time", formatDuration(e.ocr_duration_ms)],
    ["Temps CPU OCR", "OCR CPU time", formatDuration(e.ocr_process_cpu_time_ms)],
    [
      "Mémoire maximale du processus",
      "Peak process memory",
      formatFileSize(e.ocr_process_peak_rss_bytes),
    ],
    [
      "Augmentation de mémoire",
      "Memory increase",
      formatFileSize(e.ocr_process_peak_rss_delta_bytes),
    ],
    ["Temps LLM", "LLM time", formatDuration(e.llm_duration_ms)],
    ["Langue OCR", "OCR language", e.ocr_language ?? "—"],
    ["Modèle LLM", "LLM model", e.llm_model ?? "—"],
    ["Caractères OCR", "OCR characters", formatCount(e.extracted_text_chars)],
    ["Caractères de sortie", "Output characters", formatCount(e.analysis_chars)],
    ["Tokens d’entrée", "Prompt tokens", formatCount(e.llm_prompt_tokens)],
    ["Tokens de sortie", "Completion tokens", formatCount(e.llm_completion_tokens)],
    ["Passages RAG", "RAG passages", formatCount(e.rag_reference_count)],
    ["Temps RAG", "RAG time", formatDuration(e.rag_duration_ms)],
  ];

  return (
    <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {metrics.map(([fr, en, value]) => (
        <div key={en} className="min-w-0 rounded-md bg-surface-subtle px-3 py-2">
          <dt className="text-xs text-ink-muted">
            <Bilingual fr={fr} en={en} />
          </dt>
          <dd className="mt-1 break-words text-xs font-medium text-ink-secondary">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
