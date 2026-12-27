import { Bilingual } from "../lib/i18n";
import type { PdfExtractionProgress, PdfExtractionStage } from "../services/pdf.service";

// In the order the backend runs them; starting OCR belongs to the OCR step.
const STEPS: PdfExtractionStage[] = [
  "reading_pdf",
  "ocr",
  "preparing_text",
  "retrieval",
  "llm",
  "indexing",
  "saving",
];

export function ExtractionProgressLabel({ progress }: { progress: PdfExtractionProgress | null }) {
  switch (progress?.stage) {
    case "reading_pdf":
      return <Bilingual fr="Lecture du PDF" en="Reading PDF" />;
    case "initializing_ocr":
      return <Bilingual fr="Initialisation de l’OCR" en="Starting OCR" />;
    case "ocr":
      return (
        <Bilingual
          fr={`OCR page ${progress.current_page ?? 0} sur ${progress.total_pages ?? 0}`}
          en={`OCR page ${progress.current_page ?? 0} of ${progress.total_pages ?? 0}`}
        />
      );
    case "preparing_text":
      return <Bilingual fr="Préparation du texte OCR" en="Preparing OCR text" />;
    case "retrieval":
      return <Bilingual fr="Recherche de passages similaires" en="Finding similar passages" />;
    case "llm":
      return <Bilingual fr="Analyse par le modèle" en="Analyzing with the model" />;
    case "indexing":
      return <Bilingual fr="Indexation du document" en="Indexing document" />;
    case "saving":
      return <Bilingual fr="Enregistrement du résultat" en="Saving results" />;
    default:
      if (progress?.status === "completed") {
        return <Bilingual fr="Extraction terminée" en="Extraction completed" />;
      }
      if (progress?.status === "failed") {
        return <Bilingual fr="Extraction échouée" en="Extraction failed" />;
      }
      return <Bilingual fr="Démarrage de l’extraction" en="Starting extraction" />;
  }
}

/** One segment per real pipeline step, filled as the backend reports them. */
export function ExtractionStages({ progress }: { progress: PdfExtractionProgress | null }) {
  const stage = progress?.stage === "initializing_ocr" ? "ocr" : progress?.stage;
  const current = stage ? STEPS.indexOf(stage) : -1;
  const done = progress?.status === "completed";
  const pages = progress?.total_pages ?? 0;

  return (
    <div className="flex gap-1" aria-hidden="true">
      {STEPS.map((step, index) => {
        let fill = done || index < current ? 1 : 0;
        // OCR is the long step, so its segment follows the pages.
        if (index === current && !done) {
          fill =
            step === "ocr" && pages > 0
              ? Math.max(0.08, (progress?.current_page ?? 0) / pages)
              : 0.6;
        }
        return (
          <span key={step} className="h-1.5 flex-1 overflow-hidden bg-surface-track">
            <span
              className={`block h-full origin-left bg-brand transition-transform duration-500 ease-out ${index === current && !done ? "animate-pulse" : ""}`}
              style={{ transform: `scaleX(${fill})` }}
            />
          </span>
        );
      })}
    </div>
  );
}
