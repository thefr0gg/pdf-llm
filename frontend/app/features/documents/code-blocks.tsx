import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Bilingual } from "~/lib/i18n";
import { createLogger } from "~/lib/logger";

const log = createLogger("PDF");

type MaxHeight = "max-h-64" | "max-h-96";

export function CopyButton({ text, contentType }: { text: string; contentType: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    setStatus("idle");
  }, [text]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch (cause) {
      log.error(`Failed to copy ${contentType}`, cause);
      setStatus("failed");
    }
  };

  return (
    <div className="mb-1 flex items-center justify-end gap-2">
      {status === "failed" && (
        <span role="alert" className="text-xs text-danger">
          <Bilingual
            fr="Échec de la copie dans le presse-papiers."
            en="Could not copy to clipboard."
          />
        </span>
      )}
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-ink-muted hover:bg-surface-track focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {status === "copied" ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {status === "copied" ? (
          <Bilingual fr="Copié" en="Copied" />
        ) : (
          <Bilingual fr="Copier" en="Copy" />
        )}
      </button>
    </div>
  );
}

// Strings, the three literals, numbers and punctuation.
const JSON_TOKEN = /"(?:\\.|[^"\\])*"|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:]/g;

function tokenClass(token: string, nextCharacter: string | undefined): string {
  if (token.startsWith('"')) {
    return nextCharacter === ":" ? "font-semibold text-code-key" : "text-ink-secondary";
  }
  if (token === "true" || token === "false" || token === "null") {
    return "font-semibold text-code-literal";
  }
  return /[0-9-]/.test(token[0]) ? "text-code-key" : "text-ink-muted";
}

/** Split JSON text into coloured spans, keeping the whitespace between them. */
function highlightJson(source: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of source.matchAll(JSON_TOKEN)) {
    const token = match[0];
    if (match.index > cursor) parts.push(source.slice(cursor, match.index));
    const next = source.slice(match.index + token.length).match(/\S/)?.[0];
    parts.push(
      <span key={match.index} className={tokenClass(token, next)}>
        {token}
      </span>,
    );
    cursor = match.index + token.length;
  }
  if (cursor < source.length) parts.push(source.slice(cursor));
  return parts;
}

export function JsonCodeBlock({
  value,
  maxHeight = "max-h-64",
}: {
  value: unknown;
  maxHeight?: MaxHeight;
}) {
  const source = JSON.stringify(value, null, 2);
  if (source === undefined) return null;

  return (
    <div className="mt-2">
      <CopyButton text={source} contentType="OCR JSON" />
      <pre
        className={`${maxHeight} overflow-auto whitespace-pre rounded-md bg-surface-subtle p-3 text-xs leading-5`}
      >
        <code className="font-mono">{highlightJson(source)}</code>
      </pre>
    </div>
  );
}

export function LlmResponseBlock({ value, maxHeight }: { value: string; maxHeight: MaxHeight }) {
  return (
    <div className="mt-3">
      <CopyButton text={value} contentType="LLM response" />
      <pre
        className={`${maxHeight} overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-subtle p-3 text-xs leading-5 text-ink-secondary`}
      >
        {value}
      </pre>
    </div>
  );
}
