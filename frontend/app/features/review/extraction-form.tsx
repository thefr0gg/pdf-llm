import { Plus, Trash2 } from "lucide-react";
import { Card, Input } from "~/components/ui";
import { Bilingual } from "~/lib/i18n";
import type { LlmExtractionData } from "~/services/pdf.service";
import { SCALARS, SECTIONS, type ListKey, type Row } from "./fields";

interface Props {
  data: LlmExtractionData;
  hint: (value: string | null) => string | undefined;
  onChange: (data: LlmExtractionData) => void;
}

/** The extracted fields, editable. */
export function ExtractionForm({ data, hint, onChange }: Props) {
  const setRows = (key: ListKey, rows: Row[]) =>
    onChange({ ...data, [key]: rows } as LlmExtractionData);

  return (
    <>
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
            onChange={(event) => onChange({ ...data, [key]: event.target.value || null })}
          />
        ))}
      </Card>

      {SECTIONS.map((section) => (
        <ListSection
          key={section.key}
          section={section}
          rows={data[section.key] as unknown as Row[]}
          hint={hint}
          onChange={(rows) => setRows(section.key, rows)}
        />
      ))}
    </>
  );
}

function ListSection({
  section,
  rows,
  hint,
  onChange,
}: {
  section: (typeof SECTIONS)[number];
  rows: Row[];
  hint: Props["hint"];
  onChange: (rows: Row[]) => void;
}) {
  const setCell = (index: number, column: string, value: string | null) =>
    onChange(rows.map((row, position) => (position === index ? { ...row, [column]: value } : row)));
  const addRow = () =>
    onChange([
      ...rows,
      Object.fromEntries(
        section.columns.map((column) => [column.name, column.optional ? null : ""]),
      ),
    ]);

  return (
    <Card className="p-4">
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
                    className={column.name === section.checked ? hint(row[column.name]) : undefined}
                    value={row[column.name] ?? ""}
                    onChange={(event) =>
                      setCell(
                        index,
                        column.name,
                        column.optional ? event.target.value || null : event.target.value,
                      )
                    }
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              aria-label="Supprimer la ligne"
              title="Supprimer la ligne"
              onClick={() => onChange(rows.filter((_, position) => position !== index))}
              className="shrink-0 cursor-pointer rounded-md p-2 text-ink-muted hover:bg-surface-subtle hover:text-danger"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={addRow}
        className="mt-3 inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <Bilingual fr="Ajouter une ligne" en="Add row" />
      </button>
    </Card>
  );
}
