/** How values are shown everywhere in the app. Missing values show as a dash. */

const DASH = "—";

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return DASH;
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export function formatDuration(milliseconds: number | null): string {
  if (milliseconds == null) return DASH;
  if (milliseconds < 1000) return `${milliseconds} ms`;
  if (milliseconds < 60_000) return `${(milliseconds / 1000).toFixed(2)} s`;
  return `${Math.floor(milliseconds / 60_000)} min ${((milliseconds % 60_000) / 1000).toFixed(1)} s`;
}

export function formatConfidence(value: number | null): string {
  return value == null ? DASH : `${(value * 100).toFixed(1)}%`;
}

export function formatCount(value: number | null): string {
  return value == null ? DASH : new Intl.NumberFormat().format(value);
}

/** "First Family", or an empty string when neither is set. */
export function fullName(person: { first_name: string; family_name: string }): string {
  return [person.first_name, person.family_name].filter(Boolean).join(" ");
}
