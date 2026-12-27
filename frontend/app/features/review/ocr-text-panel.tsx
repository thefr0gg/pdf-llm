import { Button } from "~/components/ui";
import { Bilingual } from "~/lib/i18n";
import type { viewOcrPages } from "~/lib/ocr";
import type { PdfOcrPageData } from "~/services/pdf.service";

interface Props {
  ocrData: PdfOcrPageData[];
  texts: string[];
  /** Shown when the result has no per-page data. */
  ocrText: string;
  pages: ReturnType<typeof viewOcrPages>["pages"];
  focused: number | null;
  isEditing: boolean;
  onEditingChange: (isEditing: boolean) => void;
  onTextsChange: (texts: string[]) => void;
}

/** The OCR text with its uncertain parts marked, and the editor for it. */
export function OcrTextPanel({
  ocrData,
  texts,
  ocrText,
  pages,
  focused,
  isEditing,
  onEditingChange,
  onTextsChange,
}: Props) {
  const isEdited = ocrData.some((page, index) => page.text !== texts[index]);
  const isSinglePage = texts.length === 1;
  const setText = (index: number, text: string) =>
    onTextsChange(texts.map((old, position) => (position === index ? text : old)));

  return (
    <>
      {texts.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-b border-line-soft px-3 py-2">
          {isEdited && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onTextsChange(ocrData.map((page) => page.text))}
            >
              <Bilingual fr="Rétablir l’original" en="Restore original" />
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onEditingChange(!isEditing)}
          >
            {isEditing ? (
              <Bilingual fr="Terminer" en="Done" />
            ) : (
              <Bilingual fr="Modifier le texte" en="Edit text" />
            )}
          </Button>
        </div>
      )}
      {isEditing ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto overscroll-contain bg-surface-subtle p-4">
          {texts.map((text, index) => (
            <label
              key={index}
              className={`flex flex-col gap-1 text-xs text-ink-faint ${isSinglePage ? "min-h-0 flex-1" : ""}`}
            >
              {texts.length > 1 && `Page ${ocrData[index].page}`}
              <textarea
                aria-label={`Texte OCR, page ${ocrData[index].page}`}
                value={text}
                rows={isSinglePage ? undefined : 14}
                spellCheck={false}
                onChange={(event) => setText(index, event.target.value)}
                className={`w-full resize-y rounded-md border border-line-card bg-surface p-3 font-mono text-sm leading-6 text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 ${isSinglePage ? "min-h-0 flex-1" : ""}`}
              />
            </label>
          ))}
        </div>
      ) : (
        <pre className="min-h-0 flex-1 overflow-auto overscroll-contain whitespace-pre-wrap bg-surface-subtle p-4 text-sm leading-6 text-ink-secondary">
          {pages.length === 0
            ? ocrText
            : pages.map((page) => (
                <div key={page.page} className="mb-4">
                  {pages.length > 1 && <p className="text-xs text-ink-faint">Page {page.page}</p>}
                  {page.segments.map((segment, index) =>
                    segment.uncertain ? (
                      <mark
                        key={index}
                        id={`uncertain-${segment.uncertain.id}`}
                        className={`rounded-sm border-b-2 border-highlight-line bg-highlight text-on-highlight ${focused === segment.uncertain.id ? "outline-2 outline-highlight-line" : ""}`}
                      >
                        {segment.text}
                      </mark>
                    ) : (
                      segment.text
                    ),
                  )}
                </div>
              ))}
        </pre>
      )}
    </>
  );
}
