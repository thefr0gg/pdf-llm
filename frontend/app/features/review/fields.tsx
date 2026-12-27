import { Bilingual } from "~/lib/i18n";
import type { LlmExtractionData } from "~/services/pdf.service";

export type ListKey = "parties" | "dates" | "amounts" | "identifiers" | "key_values";
export type Row = Record<string, string | null>;

export const SECTIONS: Array<{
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

export const SCALARS = [
  { key: "document_type", label: <Bilingual fr="Type de document" en="Document type" /> },
  { key: "title", label: <Bilingual fr="Titre" en="Title" /> },
  { key: "summary", label: <Bilingual fr="Résumé" en="Summary" /> },
] as const;

/** The stored result, or null when it does not have the expected lists. */
export function parseExtraction(value: string): LlmExtractionData | null {
  try {
    const data = JSON.parse(value) as LlmExtractionData;
    return SECTIONS.every((section) => Array.isArray(data[section.key])) ? data : null;
  } catch {
    return null;
  }
}
