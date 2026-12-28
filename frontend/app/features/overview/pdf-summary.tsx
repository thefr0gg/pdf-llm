import type { ReactNode } from "react";
import { AdminBadge, Card } from "~/components/ui";
import { VerifiedBy } from "~/features/documents/verified-by";
import { formatConfidence, formatDateTime, formatDuration, formatFileSize } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import type { PdfExtractionResponse, PdfOverviewItem } from "~/services/pdf.service";

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-ink-secondary">{children}</dd>
    </div>
  );
}

/** The facts about one upload and its latest OCR run. */
export function PdfSummary({
  pdf,
  latest,
}: {
  pdf: PdfOverviewItem;
  latest?: PdfExtractionResponse;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          <Bilingual fr="Détails du PDF" en="PDF details" />
        </h2>
        {latest?.reviewed_at && <VerifiedBy extraction={latest} className="ml-auto" />}
      </div>
      <dl className="mt-4 grid gap-3 border-t border-line-soft pt-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-xs text-ink-muted">
            <Bilingual fr="Nom du document" en="Document name" />
          </dt>
          <dd className="mt-1 break-words text-sm font-medium text-ink-secondary">
            {pdf.original_name}
          </dd>
        </div>
        <Field label={<Bilingual fr="Téléversé par" en="Uploaded by" />}>
          {pdf.uploader_is_admin ? <AdminBadge /> : pdf.uploader_name}
        </Field>
        <Field label={<Bilingual fr="Date de téléversement" en="Upload date" />}>
          {formatDateTime(pdf.created_at)}
        </Field>
        <Field label={<Bilingual fr="Taille du PDF" en="PDF size" />}>
          {formatFileSize(pdf.size_bytes)}
        </Field>
        <Field label={<Bilingual fr="Durée OCR" en="OCR time" />}>
          {formatDuration(pdf.ocr_duration_ms)}
        </Field>
        <Field label={<Bilingual fr="Temps CPU OCR" en="OCR CPU time" />}>
          {formatDuration(pdf.ocr_process_cpu_time_ms)}
        </Field>
        <Field label={<Bilingual fr="Mémoire maximale du processus" en="Peak process memory" />}>
          {formatFileSize(pdf.ocr_process_peak_rss_bytes)}
        </Field>
        <Field label={<Bilingual fr="Augmentation de mémoire" en="Memory increase" />}>
          {formatFileSize(pdf.ocr_process_peak_rss_delta_bytes)}
        </Field>
        <Field label={<Bilingual fr="Confiance OCR moyenne" en="Average OCR confidence" />}>
          {formatConfidence(pdf.average_ocr_confidence)}
        </Field>
        <div className="min-w-0 sm:col-span-2 lg:col-span-3">
          <dt className="text-xs text-ink-muted">SHA-256</dt>
          <dd className="mt-1 break-all font-mono text-xs text-ink-secondary">
            {pdf.content_sha256 ?? "—"}
          </dd>
        </div>
      </dl>
    </Card>
  );
}
