import { useState } from "react";
import { Button, Input } from "~/components/ui";
import { Bilingual } from "~/lib/i18n";

/** The PaddleOCR language codes offered as buttons. */
const OCR_LANGUAGES = [
  { code: "en", label: <Bilingual fr="Anglais" en="English" /> },
  { code: "fr", label: <Bilingual fr="Français" en="French" /> },
  { code: "ch", label: <Bilingual fr="Chinois simplifié" en="Chinese (Simplified)" /> },
  { code: "german", label: <Bilingual fr="Allemand" en="German" /> },
  { code: "korean", label: <Bilingual fr="Coréen" en="Korean" /> },
  { code: "japan", label: <Bilingual fr="Japonais" en="Japanese" /> },
];

interface Props {
  value: string;
  onChange: (code: string) => void;
}

export function OcrLanguagePicker({ value, onChange }: Props) {
  const [custom, setCustom] = useState("");

  const addCustom = () => {
    const code = custom.trim().toLowerCase();
    if (code && !OCR_LANGUAGES.some((language) => language.code === code)) {
      onChange(code);
      setCustom("");
    }
  };

  return (
    <div className="mt-4">
      <label className="block text-sm font-medium text-ink-muted mb-2">
        <Bilingual fr="Langue OCR" en="OCR language" />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {OCR_LANGUAGES.map((language) => (
          <button
            key={language.code}
            type="button"
            role="radio"
            aria-checked={value === language.code}
            onClick={() => onChange(language.code)}
            className={`cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-150 hover:shadow-sm ${value === language.code ? "bg-brand border-brand-strong text-on-brand" : "border-line-card text-ink-muted hover:border-line-hover hover:bg-surface-subtle hover:text-ink-secondary"}`}
          >
            {language.label}
          </button>
        ))}
        <div className="col-span-full flex min-w-0 items-end gap-2">
          <div className="min-w-0 w-full max-w-[240px]">
            <Input
              label={<Bilingual fr="Code personnalisé" en="Custom code" />}
              type="text"
              maxLength={10}
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              placeholder="ex. ara"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={addCustom}
            disabled={!custom.trim()}
            className="h-[42px] w-[150px] shrink-0"
          >
            <Bilingual fr="Ajouter" en="Add" />
          </Button>
        </div>
      </div>
      {custom && (
        <p className="mt-1 text-xs text-ink-faint">
          <Bilingual
            fr="Le code sera utilisé par PaddleOCR."
            en="Code will be used by PaddleOCR."
          />
        </p>
      )}
    </div>
  );
}
