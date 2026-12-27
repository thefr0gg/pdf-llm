import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Input } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import { UserService, type LLMConfig } from "~/services/user.service";
import { HfTokenField } from "./hf-token-field";
import { ModelIdField } from "./model-id-field";
import { OcrLanguagePicker } from "./ocr-language-picker";
import { PromptField } from "./prompt-field";

/** Shown until the saved configuration arrives. */
const DEFAULT_CONFIG: LLMConfig = {
  model_path: "",
  model_name: "qwen3.5-4b",
  max_memory_mb: 8192,
  ocr_language: "fr",
  extraction_prompt: "",
  max_pdf_files_per_upload: 10,
};

/** The saved model settings, and saving them. */
function useModelConfig() {
  const notify = useNotify();
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    UserService.getLLMConfig().then(setConfig).catch(notify.failure);
  }, [notify]);

  const update = <K extends keyof LLMConfig>(key: K, value: LLMConfig[K]) =>
    setConfig((current) => ({ ...current, [key]: value }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    notify.clear();
    try {
      setConfig(await UserService.updateLLMConfig(config));
      notify.success("Configuration du modèle enregistrée.");
    } catch (cause) {
      notify.failure(cause);
    } finally {
      setIsSaving(false);
    }
  };

  return { config, update, save, isSaving };
}

export function ModelForm() {
  const { config, update, save, isSaving } = useModelConfig();

  return (
    <Card>
      <h2 className="text-base font-semibold">
        <Bilingual fr="Modèle LLM local" en="Local LLM model" />
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        <Bilingual
          fr="Sélectionnez un identifiant réellement servi par llama.cpp ou téléversez des fichiers GGUF pour une activation manuelle."
          en="Select a model ID currently served by llama.cpp, or upload GGUF files for manual activation."
        />
      </p>
      <form onSubmit={save} className="mt-6 space-y-4">
        <Input
          label={<Bilingual fr="Chemin ou dépôt du modèle" en="Model path or repository" />}
          type="text"
          value={config.model_path}
          onChange={(event) => update("model_path", event.target.value)}
          placeholder="Qwen/Qwen3.5-4B or models/Qwen3.5-4B"
          required
        />
        <ModelIdField
          value={config.model_name}
          onChange={(modelId) => update("model_name", modelId)}
        />
        <Input
          label={<Bilingual fr="Mémoire maximale (Mo)" en="Maximum memory (MB)" />}
          type="number"
          min={256}
          max={1048576}
          value={config.max_memory_mb}
          onChange={(event) => update("max_memory_mb", Number(event.target.value))}
          required
        />
        <Input
          label={
            <Bilingual
              fr="Nombre maximal de PDF par utilisateur (par envoi et en cours d'extraction)"
              en="Maximum PDFs per user (per upload and in extraction)"
            />
          }
          type="number"
          min={1}
          max={100}
          value={config.max_pdf_files_per_upload}
          onChange={(event) => update("max_pdf_files_per_upload", Number(event.target.value))}
          required
        />
        <OcrLanguagePicker
          value={config.ocr_language}
          onChange={(code) => update("ocr_language", code)}
        />
        <HfTokenField />
        <PromptField
          value={config.extraction_prompt}
          onChange={(prompt) => update("extraction_prompt", prompt)}
        />
        <Button type="submit" isLoading={isSaving}>
          <Bilingual fr="Enregistrer la configuration du modèle" en="Save model configuration" />
        </Button>
      </form>
    </Card>
  );
}
