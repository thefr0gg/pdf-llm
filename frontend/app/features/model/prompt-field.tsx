import { Bilingual } from "~/lib/i18n";

export function PromptField({
  value,
  onChange,
}: {
  value: string;
  onChange: (prompt: string) => void;
}) {
  return (
    <div className="mt-6">
      <label className="block text-sm font-medium text-ink-muted mb-2">
        <Bilingual fr="Prompt d'extraction LLM" en="LLM Extraction Prompt" />
      </label>
      <p className="text-xs text-ink-faint mb-2">
        <Bilingual
          fr="Utilisez {text} comme placeholder pour le texte extrait par l'OCR."
          en="Use {text} as placeholder for the OCR-extracted text."
        />
      </p>
      <textarea
        className="w-full px-3 py-2 border border-line-card bg-surface-raised text-ink placeholder:text-ink-faint rounded-lg transition-all duration-200 hover:border-line-hover hover:shadow-sm focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 font-mono text-sm"
        rows={8}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Entrez le prompt d'extraction personnalisé..."
      />
      <p className="mt-1 text-xs text-ink-faint">
        <Bilingual
          fr="Ce prompt est envoyé au LLM après l'OCR pour structurer les données extraites."
          en="This prompt is sent to the LLM after OCR to structure the extracted data."
        />
      </p>
    </div>
  );
}
