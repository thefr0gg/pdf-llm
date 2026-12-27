import type { PdfOcrPageData } from "~/services/pdf.service";
import { followEdit, type Span } from "./follow-edit";

/** Used for results saved before pages listed their own uncertain text. */
const LOW_CONFIDENCE = 0.85;

/** Left, top, right, bottom, in pixels of the page image. */
export type Box = [number, number, number, number];

interface RecognizedLine {
  text: string;
  score: number | null;
  box: Box | null;
}

export interface UncertainText extends RecognizedLine {
  id: number;
  page: number;
}

export interface OcrSegment {
  text: string;
  uncertain?: UncertainText;
}

export interface OcrPageView {
  page: number;
  segments: OcrSegment[];
}

function recognizedLines(page: PdfOcrPageData): RecognizedLine[] {
  return (page.predictions ?? []).flatMap((prediction) => {
    const result = (prediction.res ?? prediction) as {
      rec_texts?: unknown[];
      rec_scores?: unknown[];
      rec_boxes?: unknown[];
    };
    return (result.rec_texts ?? []).flatMap((value, index) => {
      const text = typeof value === "string" ? value.trim() : "";
      const score = result.rec_scores?.[index];
      const box = result.rec_boxes?.[index];
      const isBox =
        Array.isArray(box) && box.length === 4 && box.every((value) => typeof value === "number");
      return text
        ? [
            {
              text,
              score: typeof score === "number" ? score : null,
              box: isBox ? (box as Box) : null,
            },
          ]
        : [];
    });
  });
}

/** Find a box's text, preferring a match delimited like a box in a row. */
function locate(source: string, text: string, taken: Array<[number, number]>): number {
  let fallback = -1;
  for (let start = source.indexOf(text); start >= 0; start = source.indexOf(text, start + 1)) {
    const end = start + text.length;
    if (taken.some(([from, to]) => start < to && end > from)) continue;
    const startsBox =
      start === 0 || source[start - 1] === "\n" || source.slice(start - 2, start) === "  ";
    const endsBox =
      end === source.length || source[end] === "\n" || source.slice(end, end + 2) === "  ";
    if (startsBox && endsBox) return start;
    if (fallback < 0) fallback = start;
  }
  return fallback;
}

/**
 * Split each page's text into plain and low-confidence segments. `texts` is the
 * reviewer's version of the pages: marks are placed on what the OCR read, then
 * follow the edits, and go once their text is changed.
 */
export function viewOcrPages(
  pages: PdfOcrPageData[],
  texts: string[] = [],
): {
  pages: OcrPageView[];
  uncertain: UncertainText[];
} {
  const uncertain: UncertainText[] = [];
  const views = pages.map((page, index) => {
    const lines = recognizedLines(page);
    // The same text can be read twice on a page; the uncertain one scores lowest.
    const unused = [...lines].sort((a, b) => (a.score ?? 1) - (b.score ?? 1));
    const wanted: RecognizedLine[] = page.low_confidence
      ? page.low_confidence.map((text) => {
          const index = unused.findIndex((line) => line.text === text);
          return index < 0 ? { text, score: null, box: null } : unused.splice(index, 1)[0];
        })
      : lines.filter(
          (line) =>
            line.score !== null && line.score < LOW_CONFIDENCE && /[\p{L}\p{N}]/u.test(line.text),
        );

    const taken: Array<[number, number]> = [];
    const found: Array<{ start: number; item: UncertainText }> = [];
    for (const { text, score, box } of wanted) {
      const start = locate(page.text, text, taken);
      if (start < 0) continue;
      taken.push([start, start + text.length]);
      found.push({ start, item: { id: 0, page: page.page, text, score, box } });
    }

    found.sort((a, b) => a.start - b.start);
    const text = texts[index] ?? page.text;
    const moved = followEdit(
      page.text,
      text,
      found.map(({ start, item }): Span => [start, start + item.text.length]),
    );

    const segments: OcrSegment[] = [];
    let cursor = 0;
    found.forEach(({ item }, position) => {
      const span = moved[position];
      if (!span) return;
      const [start, end] = span;
      item.id = uncertain.push(item) - 1;
      if (start > cursor) segments.push({ text: text.slice(cursor, start) });
      segments.push({ text: item.text, uncertain: item });
      cursor = end;
    });
    if (cursor < text.length) segments.push({ text: text.slice(cursor) });
    return { page: page.page, segments };
  });
  return { pages: views, uncertain };
}
