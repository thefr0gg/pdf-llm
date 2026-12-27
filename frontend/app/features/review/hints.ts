import type { UncertainText } from "~/lib/ocr";

/** Letters and digits only, so spacing and punctuation do not count. */
const fold = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Whether a field was taken from text the OCR was unsure about. */
function isFromUncertain(value: string | null, uncertain: UncertainText[]): boolean {
  const wanted = fold(value ?? "");
  return (
    wanted.length >= 2 &&
    uncertain.some((item) => {
      const read = fold(item.text);
      return read.includes(wanted) || (read.length >= 3 && wanted.includes(read));
    })
  );
}

/**
 * The classes that flag a doubtful field: highlighted when it comes from
 * uncertain text, outlined when the OCR text does not contain it. Only a hint,
 * since the model may have reworded a date or restored characters.
 */
export function fieldHints(ocrText: string, uncertain: UncertainText[]) {
  const foldedOcr = fold(ocrText);
  return (value: string | null): string | undefined => {
    if (isFromUncertain(value, uncertain)) {
      return "border-highlight-line bg-highlight text-on-highlight";
    }
    if (value && !foldedOcr.includes(fold(value))) return "border-danger";
    return undefined;
  };
}
