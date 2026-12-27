import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Button, Card, Input, Loader } from "~/components/common";
import { Stamp } from "~/components/stamp";
import { PageViewer } from "~/components/dashboard/page-viewer";
import { Bilingual } from "~/lib/i18n";
import { viewOcrPages, type OcrPageView, type UncertainText } from "~/lib/ocr";
import { formatError } from "~/lib/utils";
import {
  PdfService,
  type LlmExtractionData,
  type PdfOcrPageData,
  type PdfReviewQueueItem,
} from "~/services/pdf.service";

type ListKey = "parties" | "dates" | "amounts" | "identifiers" | "key_values";
type Row = Record<string, string | null>;

const SECTIONS: Array<{
  key: ListKey;
  title: React.ReactNode;
  columns: Array<{ name: string; label: string; optional?: boolean }>;
  /** The column copied from the document, checked against the OCR text. */
  checked: string;
}> = [
  {
    key: "parties",
    title: <Bilingual fr="Parties" en="Parties" />,
    checked: "name",
    columns: [
      { name: "name", label: "Nom" },
      { name: "role", label: "Rôle", optional: true },
    ],
  },
  {
    key: "dates",
    title: <Bilingual fr="Dates" en="Dates" />,
    checked: "value",
    columns: [
      { name: "label", label: "Libellé" },
      { name: "value", label: "Valeur" },
    ],
  },
  {
    key: "amounts",
    title: <Bilingual fr="Montants" en="Amounts" />,
    checked: "value",
    columns: [
      { name: "label", label: "Libellé" },
      { name: "value", label: "Valeur" },
      { name: "currency", label: "Devise", optional: true },
    ],
  },
  {
    key: "identifiers",
    title: <Bilingual fr="Identifiants" en="Identifiers" />,
    checked: "value",
    columns: [
      { name: "type", label: "Type" },
      { name: "value", label: "Valeur" },
    ],
  },
  {
    key: "key_values",
    title: <Bilingual fr="Autres informations" en="Other details" />,
    checked: "value",
    columns: [
      { name: "label", label: "Libellé" },
      { name: "value", label: "Valeur" },
    ],
  },
];

const SCALARS = [
  { key: "document_type", label: <Bilingual fr="Type de document" en="Document type" /> },
  { key: "title", label: <Bilingual fr="Titre" en="Title" /> },
  { key: "summary", label: <Bilingual fr="Résumé" en="Summary" /> },
] as const;

const fold = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function parseExtraction(value: string): LlmExtractionData | null {
  try {
    const data = JSON.parse(value) as LlmExtractionData;
    return SECTIONS.every((section) => Array.isArray(data[section.key])) ? data : null;
  } catch {
    return null;
  }
}

interface Selected {
  item: PdfReviewQueueItem;
  data: LlmExtractionData;
  pageCount: number;
  ocrText: string;
  /** The pages as the OCR read them. */
  ocrData: PdfOcrPageData[];
  /** Their text as it now stands, one string per page. */
  texts: string[];
}

export function ReviewPanel({
  onMessage,
  onError,
  initialItem,
}: {
  onMessage: (message: string) => void;
  onError: (message: string) => void;
  /** A document chosen elsewhere, opened straight away. */
  initialItem?: PdfReviewQueueItem;
}) {
  const [showReviewed, setShowReviewed] = useState(false);
  const [queue, setQueue] = useState<PdfReviewQueueItem[] | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isStamped, setIsStamped] = useState(false);
  const [preview, setPreview] = useState<"pdf" | "ocr">("pdf");
  const [focused, setFocused] = useState<number | null>(null);
  const [isEditingText, setIsEditingText] = useState(false);

  useEffect(() => {
    if (focused === null) return;
    const target = preview === "pdf" ? `box-${focused}` : `uncertain-${focused}`;
    document
      .getElementById(target)
      ?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, [preview, focused]);

  const loadQueue = useCallback(() => {
    setQueue(null);
    PdfService.getReviewQueue(showReviewed)
      .then(setQueue)
      .catch((cause) => {
        setQueue([]);
        onError(formatError(cause));
      });
    // onError is a state setter and does not change between renders.
  }, [showReviewed, onError]);

  useEffect(loadQueue, [loadQueue]);

  const open = async (item: PdfReviewQueueItem) => {
    try {
      const history = await PdfService.listExtractions(item.pdf_id);
      const extraction = history.find((entry) => entry.id === item.extraction_id);
      const data =
        extraction && parseExtraction(extraction.corrected_analysis ?? extraction.analysis);
      if (!extraction || !data) {
        onError("Ce résultat ne peut pas être modifié. Relancez l’extraction.");
        return;
      }
      setPreview("pdf");
      setFocused(null);
      setIsEditingText(false);
      const ocrData = extraction.ocr_data ?? [];
      const texts = ocrData.map((page, index) => extraction.corrected_pages?.[index] ?? page.text);
      setSelected({
        item,
        data,
        pageCount: extraction.page_count,
        ocrText: extraction.extracted_text,
        ocrData,
        texts,
      });
    } catch (cause) {
      onError(formatError(cause));
    }
  };

  useEffect(() => {
    if (initialItem) void open(initialItem);
    // Only on arrival; going back to the list must not reopen it.
  }, []);

  const change = (data: LlmExtractionData) =>
    setSelected((current) => current && { ...current, data });

  const setRows = (key: ListKey, rows: Row[]) => {
    if (selected) change({ ...selected.data, [key]: rows } as LlmExtractionData);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setIsSaving(true);
    try {
      await PdfService.review(selected.item.pdf_id, selected.item.extraction_id, {
        ...selected.data,
        // Results saved without per-page data have no text to edit.
        ...(selected.texts.length ? { corrected_pages: selected.texts } : {}),
      });
      // Leave the stamp on the page long enough to be seen.
      setIsStamped(true);
      await new Promise((resolve) => window.setTimeout(resolve, 900));
      setSelected(null);
      setIsStamped(false);
      onMessage("Extraction vérifiée.");
      loadQueue();
    } catch (cause) {
      onError(formatError(cause));
    } finally {
      setIsSaving(false);
    }
  };

  if (!selected) {
    return (
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            {showReviewed ? (
              <Bilingual fr="Extractions vérifiées" en="Verified extractions" />
            ) : (
              <Bilingual fr="À vérifier" en="Awaiting review" />
            )}
          </h2>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setShowReviewed((current) => !current)}
          >
            {showReviewed ? (
              <Bilingual fr="Voir la file d’attente" en="Show queue" />
            ) : (
              <Bilingual fr="Voir les vérifiées" en="Show verified" />
            )}
          </Button>
        </div>
        {queue === null ? (
          <div className="mt-6 flex justify-center">
            <Loader />
          </div>
        ) : queue.length === 0 ? (
          <p className="mt-4 text-sm text-ink-muted">
            <Bilingual fr="Aucune extraction." en="No extractions." />
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line-soft border-t border-line-soft">
            {queue.map((item) => (
              <li key={item.extraction_id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink-secondary">
                    {item.original_name}
                  </p>
                  <p className="text-xs text-ink-faint">
                    {item.uploader_name} ·{" "}
                    {new Intl.DateTimeFormat("fr", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(item.extracted_at))}
                    {item.reviewed_by && ` · vérifié par ${item.reviewed_by}`}
                  </p>
                </div>
                {item.reviewed_at && (
                  <Stamp tone="success" className="hidden sm:inline-block">
                    Vérifiée
                  </Stamp>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={item.reviewed_at ? "secondary" : "primary"}
                  onClick={() => void open(item)}
                >
                  {item.reviewed_at ? (
                    <Bilingual fr="Modifier" en="Edit" />
                  ) : (
                    <Bilingual fr="Vérifier" en="Review" />
                  )}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  }

  const { data, pageCount, ocrData, texts } = selected;
  const ocrText = texts.length ? texts.join("\n\n") : selected.ocrText;
  // Recomputed from the current text, so removed gibberish leaves the list.
  const { pages: ocrPages, uncertain } = viewOcrPages(
    ocrData.map((page, index) => ({ ...page, text: texts[index] })),
  );
  const isTextEdited = ocrData.some((page, index) => page.text !== texts[index]);
  const setText = (index: number, text: string) =>
    setSelected(
      (current) =>
        current && {
          ...current,
          texts: current.texts.map((old, position) => (position === index ? text : old)),
        },
    );
  const foldedOcr = fold(ocrText);
  // A hint only: the model may have reworded a date or restored characters.
  const notInOcr = (value: string | null) => !!value && !foldedOcr.includes(fold(value));
  // Whether a field was taken from text the OCR was unsure about.
  const fromUncertain = (value: string | null) => {
    const wanted = fold(value ?? "");
    return (
      wanted.length >= 2 &&
      uncertain.some((item) => {
        const read = fold(item.text);
        return read.includes(wanted) || (read.length >= 3 && wanted.includes(read));
      })
    );
  };
  const fieldHint = (value: string | null) =>
    fromUncertain(value)
      ? "border-highlight-line bg-highlight text-on-highlight"
      : notInOcr(value)
        ? "border-danger"
        : undefined;
  // Show the item on the page, or in the OCR text if its position is unknown.
  const locateItem = (id: number) => {
    setIsEditingText(false);
    setPreview(uncertain[id].box ? "pdf" : "ocr");
    // Reset first so choosing the same entry again scrolls to it again.
    setFocused(null);
    window.requestAnimationFrame(() => setFocused(id));
  };

  return (
    // On wide screens the two panes fill the window and scroll on their own,
    // so the page itself does not scroll while reviewing.
    <div className="flex flex-col gap-3 lg:h-[calc(100dvh-11rem)] lg:min-h-[32rem]">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Retour à la liste" en="Back to list" />
        </button>
        <h2
          className="min-w-0 flex-1 truncate text-base font-semibold"
          title={selected.item.original_name}
        >
          {selected.item.original_name}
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
            {(
              [
                ["pdf", "PDF"],
                ["ocr", "Texte OCR"],
              ] as const
            ).map(([id, label]) => (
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
              key={selected.item.pdf_id}
              pdfId={selected.item.pdf_id}
              name={selected.item.original_name}
              pageCount={pageCount}
              uncertain={uncertain}
              focused={focused}
              onSelect={setFocused}
              onError={onError}
            />
          </div>
          {preview === "ocr" && (
            <>
              {texts.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-b border-line-soft px-3 py-2">
                  {isTextEdited && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setSelected({ ...selected, texts: ocrData.map((page) => page.text) })
                      }
                    >
                      <Bilingual fr="Rétablir l’original" en="Restore original" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setIsEditingText((current) => !current)}
                  >
                    {isEditingText ? (
                      <Bilingual fr="Terminer" en="Done" />
                    ) : (
                      <Bilingual fr="Modifier le texte" en="Edit text" />
                    )}
                  </Button>
                </div>
              )}
              {isEditingText ? (
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto overscroll-contain bg-surface-subtle p-4">
                  {texts.map((text, index) => (
                    <label
                      key={index}
                      className={`flex flex-col gap-1 text-xs text-ink-faint ${texts.length === 1 ? "min-h-0 flex-1" : ""}`}
                    >
                      {texts.length > 1 && `Page ${ocrData[index].page}`}
                      <textarea
                        aria-label={`Texte OCR, page ${ocrData[index].page}`}
                        value={text}
                        rows={texts.length === 1 ? undefined : 14}
                        spellCheck={false}
                        onChange={(event) => setText(index, event.target.value)}
                        className={`w-full resize-y rounded-md border border-line-card bg-surface p-3 font-mono text-sm leading-6 text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 ${texts.length === 1 ? "min-h-0 flex-1" : ""}`}
                      />
                    </label>
                  ))}
                </div>
              ) : (
                <pre className="min-h-0 flex-1 overflow-auto overscroll-contain whitespace-pre-wrap bg-surface-subtle p-4 text-sm leading-6 text-ink-secondary">
                  {ocrPages.length === 0
                    ? ocrText
                    : ocrPages.map((page) => (
                        <div key={page.page} className="mb-4">
                          {ocrPages.length > 1 && (
                            <p className="text-xs text-ink-faint">Page {page.page}</p>
                          )}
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
          )}
        </section>

        <form
          id="review-form"
          onSubmit={save}
          className="min-h-0 space-y-4 lg:overflow-y-auto lg:overscroll-contain lg:pr-2"
        >
          <Card className="p-4">
            <h3 className="text-sm font-semibold">
              <Bilingual
                fr={`À contrôler (${uncertain.length})`}
                en={`To check (${uncertain.length})`}
              />
            </h3>
            {uncertain.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">
                <Bilingual
                  fr="L’OCR n’a signalé aucun texte incertain. Vérifiez tout de même les montants."
                  en="OCR flagged no uncertain text. Still check the amounts."
                />
              </p>
            ) : (
              <>
                <p className="mt-1 text-xs text-ink-muted">
                  <Bilingual
                    fr="Texte que l’OCR a lu avec peu de certitude, encadré sur le PDF. Cliquez pour le situer."
                    en="Text OCR was unsure about, boxed on the PDF. Click to locate it."
                  />
                </p>
                <ul className="mt-3 max-h-48 divide-y divide-line-soft overflow-auto">
                  {uncertain.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => locateItem(item.id)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded px-2 py-2 text-left hover:bg-surface-subtle"
                      >
                        <span className="min-w-0 flex-1 break-all font-mono text-sm text-ink">
                          <span className="mr-2 font-sans text-xs font-semibold text-ink-muted">
                            {item.id + 1}.
                          </span>
                          <span
                            className="marker-swipe px-1"
                            style={
                              {
                                "--delay": `${Math.min(item.id, 8) * 90 + 200}ms`,
                              } as React.CSSProperties
                            }
                          >
                            {item.text}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-ink-muted">
                          {ocrPages.length > 1 && `p. ${item.page} · `}
                          {item.score === null ? "—" : `${Math.round(item.score * 100)} %`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          <p className="text-xs text-ink-muted">
            <Bilingual
              fr="Champ surligné : issu d’un texte incertain. Encadré rouge : introuvable tel quel dans le texte OCR."
              en="Highlighted field: taken from uncertain text. Red outline: not found as such in the OCR text."
            />
          </p>
          <Card className="space-y-3 p-4">
            {SCALARS.map(({ key, label }) => (
              <Input
                key={key}
                label={label}
                value={data[key] ?? ""}
                onChange={(event) => change({ ...data, [key]: event.target.value || null })}
              />
            ))}
          </Card>

          {SECTIONS.map((section) => {
            const rows = data[section.key] as unknown as Row[];
            return (
              <Card key={section.key} className="p-4">
                <h3 className="text-sm font-semibold">{section.title}</h3>
                <div className="mt-3 space-y-2">
                  {rows.map((row, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
                        {section.columns.map((column) => (
                          <div key={column.name} className="min-w-[8rem] flex-1">
                            <Input
                              aria-label={column.label}
                              placeholder={column.label}
                              required={!column.optional}
                              className={
                                column.name === section.checked
                                  ? fieldHint(row[column.name])
                                  : undefined
                              }
                              value={row[column.name] ?? ""}
                              onChange={(event) => {
                                const value = column.optional
                                  ? event.target.value || null
                                  : event.target.value;
                                setRows(
                                  section.key,
                                  rows.map((item, position) =>
                                    position === index ? { ...item, [column.name]: value } : item,
                                  ),
                                );
                              }}
                            />
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        aria-label="Supprimer la ligne"
                        title="Supprimer la ligne"
                        onClick={() =>
                          setRows(
                            section.key,
                            rows.filter((_, position) => position !== index),
                          )
                        }
                        className="shrink-0 cursor-pointer rounded-md p-2 text-ink-muted hover:bg-surface-subtle hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRows(section.key, [
                      ...rows,
                      Object.fromEntries(
                        section.columns.map((column) => [column.name, column.optional ? null : ""]),
                      ),
                    ])
                  }
                  className="mt-3 inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <Bilingual fr="Ajouter une ligne" en="Add row" />
                </button>
              </Card>
            );
          })}
        </form>
      </div>
    </div>
  );
}
