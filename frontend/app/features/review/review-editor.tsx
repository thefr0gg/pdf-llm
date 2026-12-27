import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { Stamp } from "~/components/stamp";
import { Button } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import { viewOcrPages } from "~/lib/ocr";
import { PdfService } from "~/services/pdf.service";
import { ExtractionForm } from "./extraction-form";
import { fieldHints } from "./hints";
import { OcrTextPanel } from "./ocr-text-panel";
import { PageViewer } from "./page-viewer";
import { UncertainList } from "./uncertain-list";
import type { ReviewDocument } from "./use-review";

/** How long the stamp stays on screen before returning to the queue. */
const STAMP_MS = 900;

const TABS = [
  ["pdf", "PDF"],
  ["ocr", "Texte OCR"],
] as const;

interface Props {
  document: ReviewDocument;
  onBack: () => void;
  onVerified: () => void;
}

/** The PDF beside the extracted fields, to correct and verify them. */
export function ReviewEditor({ document: reviewed, onBack, onVerified }: Props) {
  const notify = useNotify();
  const { item, pageCount, ocrData } = reviewed;
  const [data, setData] = useState(reviewed.data);
  const [texts, setTexts] = useState(reviewed.texts);
  const [isSaving, setIsSaving] = useState(false);
  const [isStamped, setIsStamped] = useState(false);
  const [preview, setPreview] = useState<"pdf" | "ocr">("pdf");
  const [focused, setFocused] = useState<number | null>(null);
  const [isEditingText, setIsEditingText] = useState(false);

  useEffect(() => {
    if (focused === null) return;
    const target = preview === "pdf" ? `box-${focused}` : `uncertain-${focused}`;
    window.document
      .getElementById(target)
      ?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, [preview, focused]);

  // Recomputed from the current text, so removed gibberish leaves the list.
  const { pages: ocrPages, uncertain } = viewOcrPages(
    ocrData.map((page, index) => ({ ...page, text: texts[index] })),
  );
  const ocrText = texts.length ? texts.join("\n\n") : reviewed.ocrText;

  // Show the item on the page, or in the OCR text if its position is unknown.
  const locate = (id: number) => {
    setIsEditingText(false);
    setPreview(uncertain[id].box ? "pdf" : "ocr");
    // Reset first so choosing the same entry again scrolls to it again.
    setFocused(null);
    window.requestAnimationFrame(() => setFocused(id));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await PdfService.review(item.pdf_id, item.extraction_id, {
        ...data,
        // Results saved without per-page data have no text to edit.
        ...(texts.length ? { corrected_pages: texts } : {}),
      });
      // Leave the stamp on the page long enough to be seen.
      setIsStamped(true);
      await new Promise((resolve) => window.setTimeout(resolve, STAMP_MS));
      onVerified();
    } catch (cause) {
      notify.failure(cause);
      setIsSaving(false);
    }
  };

  return (
    // On wide screens the two panes fill the window and scroll on their own,
    // so the page itself does not scroll while reviewing.
    <div className="flex flex-col gap-3 lg:h-[calc(100dvh-11rem)] lg:min-h-[32rem]">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Retour à la liste" en="Back to list" />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold" title={item.original_name}>
          {item.original_name}
        </h2>
        {isStamped && (
          <Stamp tone="success" land className="text-base">
            Vérifiée
          </Stamp>
        )}
        <Button
          type="submit"
          form="review-form"
          size="sm"
          isLoading={isSaving && !isStamped}
          disabled={isStamped}
        >
          <Bilingual fr="Marquer comme vérifiée" en="Mark as verified" />
        </Button>
      </div>

      <div className="grid gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:grid-rows-1">
        <section className="sheet flex h-[60vh] min-h-0 flex-col overflow-hidden lg:h-auto">
          <div role="tablist" className="flex gap-1 border-b border-line-soft p-1">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={preview === id}
                onClick={() => setPreview(id)}
                className={`cursor-pointer border-b-2 px-3 py-1.5 text-sm font-medium ${preview === id ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
              >
                {label}
                {id === "ocr" && uncertain.length > 0 && ` (${uncertain.length})`}
              </button>
            ))}
          </div>
          {/* The pages stay mounted so switching tabs does not reload them. */}
          <div className={`min-h-0 flex-1 ${preview === "pdf" ? "" : "hidden"}`}>
            <PageViewer
              key={item.pdf_id}
              pdfId={item.pdf_id}
              name={item.original_name}
              pageCount={pageCount}
              uncertain={uncertain}
              focused={focused}
              onSelect={setFocused}
            />
          </div>
          {preview === "ocr" && (
            <OcrTextPanel
              ocrData={ocrData}
              texts={texts}
              ocrText={ocrText}
              pages={ocrPages}
              focused={focused}
              isEditing={isEditingText}
              onEditingChange={setIsEditingText}
              onTextsChange={setTexts}
            />
          )}
        </section>

        <form
          id="review-form"
          onSubmit={save}
          className="min-h-0 space-y-4 lg:overflow-y-auto lg:overscroll-contain lg:pr-2"
        >
          <UncertainList
            uncertain={uncertain}
            showPageNumbers={ocrPages.length > 1}
            onLocate={locate}
          />
          <ExtractionForm data={data} hint={fieldHints(ocrText, uncertain)} onChange={setData} />
        </form>
      </div>
    </div>
  );
}
