import { Card } from "~/components/ui";
import { Bilingual } from "~/lib/i18n";
import type { UncertainText } from "~/lib/ocr";

interface Props {
  uncertain: UncertainText[];
  showPageNumbers: boolean;
  onLocate: (id: number) => void;
}

/** What the OCR was unsure about; choosing an entry shows where it is. */
export function UncertainList({ uncertain, showPageNumbers, onLocate }: Props) {
  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold">
        <Bilingual fr={`À contrôler (${uncertain.length})`} en={`To check (${uncertain.length})`} />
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
                  onClick={() => onLocate(item.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded px-2 py-2 text-left hover:bg-surface-subtle"
                >
                  <span className="min-w-0 flex-1 break-all font-mono text-sm text-ink">
                    <span className="mr-2 font-sans text-xs font-semibold text-ink-muted">
                      {item.id + 1}.
                    </span>
                    <span
                      className="marker-swipe px-1"
                      style={
                        { "--delay": `${Math.min(item.id, 8) * 90 + 200}ms` } as React.CSSProperties
                      }
                    >
                      {item.text}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">
                    {showPageNumbers && `p. ${item.page} · `}
                    {item.score === null ? "—" : `${Math.round(item.score * 100)} %`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
