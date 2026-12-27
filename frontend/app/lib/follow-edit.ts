/** A piece of one line: where it starts and ends in the whole text. */
export type Span = [start: number, end: number];

/** Longest common subsequence: for each item of `a`, its place in `b`, or -1. */
function align(a: ArrayLike<string>, b: ArrayLike<string>): number[] {
  const width = b.length + 1;
  const length = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      length[i * width + j] =
        a[i] === b[j]
          ? length[(i + 1) * width + j + 1] + 1
          : Math.max(length[(i + 1) * width + j], length[i * width + j + 1]);
    }
  }
  const places = new Array<number>(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) places[i++] = j++;
    else if (length[(i + 1) * width + j] >= length[i * width + j + 1]) i++;
    else j++;
  }
  return places;
}

/** Whether most of a line survives in another, so one is an edit of the other. */
function isEditOf(before: string, after: string): boolean {
  const kept = align(before, after).filter((place) => place >= 0).length;
  return kept * 2 >= Math.max(before.length, after.length);
}

/** For each line of the original, the line it became, or -1 if it was removed. */
function alignLines(before: string[], after: string[]): number[] {
  const places = align(before, after);
  // Between two unchanged lines, pair the edited ones in order.
  let next = 0;
  for (let i = 0; i < before.length; i++) {
    if (places[i] >= 0) {
      next = places[i] + 1;
      continue;
    }
    const unchanged = places.slice(i + 1).find((place) => place >= 0) ?? after.length;
    for (let j = next; j < unchanged; j++) {
      if (!isEditOf(before[i], after[j])) continue;
      places[i] = j;
      next = j + 1;
      break;
    }
  }
  return places;
}

const isWordAt = (text: string, index: number) => /[\p{L}\p{N}]/u.test(text[index] ?? "");

/**
 * Where each span of the original text is after an edit, or null if the edit
 * touched it. Spans are followed by position, never searched for again, so one
 * cannot move to another piece of text that reads the same.
 */
export function followEdit(original: string, edited: string, spans: Span[]): Array<Span | null> {
  if (original === edited) return spans;
  const before = original.split("\n");
  const after = edited.split("\n");
  const places = alignLines(before, after);
  const startsOf = (lines: string[]) => {
    let offset = 0;
    return lines.map((line) => {
      const start = offset;
      offset += line.length + 1;
      return start;
    });
  };
  const beforeStarts = startsOf(before);
  const afterStarts = startsOf(after);

  return spans.map(([start, end]) => {
    const row = beforeStarts.filter((offset) => offset <= start).length - 1;
    const target = places[row];
    if (target < 0) return null;
    const from = start - beforeStarts[row];
    const length = end - start;
    const columns = align(before[row], after[target]);
    const to = columns[from];
    const isIntact =
      to >= 0 &&
      columns.slice(from, from + length).every((column, index) => column === to + index) &&
      // Letters or digits added against it mean it was corrected.
      isWordAt(before[row], from - 1) === isWordAt(after[target], to - 1) &&
      isWordAt(before[row], from + length) === isWordAt(after[target], to + length);
    if (!isIntact) return null;
    const moved = afterStarts[target] + to;
    return [moved, moved + length];
  });
}
