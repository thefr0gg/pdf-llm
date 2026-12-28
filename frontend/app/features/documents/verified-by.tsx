import { Stamp } from "~/components/stamp";
import { Bilingual } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import type { PdfExtractionResponse } from "~/services/pdf.service";

/** Who verified an extraction. Hovering the name gives their matricule. */
export function VerifiedBy({
  extraction,
  className,
}: {
  extraction: PdfExtractionResponse;
  className?: string;
}) {
  const matricule = extraction.reviewed_by ?? undefined;
  return (
    <p className={cn("flex flex-wrap items-center gap-2 text-xs text-ink-muted", className)}>
      <span>
        <Bilingual fr="Vérifié par" en="Verified by" />{" "}
        <span className="font-medium text-ink-secondary" title={matricule}>
          {extraction.reviewer_name ?? matricule}
        </span>
      </span>
      <Stamp tone="success">Vérifiée</Stamp>
    </p>
  );
}
