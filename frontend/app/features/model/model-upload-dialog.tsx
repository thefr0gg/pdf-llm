import { useRef, useState } from "react";
import { Button, Dialog } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import { UserService, type UploadedModelFile } from "~/services/user.service";

/** Stays mounted while closed, so the chosen and uploaded files are kept. */
export function ModelUploadDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const notify = useNotify();
  const [selected, setSelected] = useState<File[]>([]);
  const [uploaded, setUploaded] = useState<UploadedModelFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const upload = async () => {
    setIsUploading(true);
    notify.clear();
    try {
      const result = await UserService.uploadModelFiles(selected);
      setUploaded(result.files);
      setSelected([]);
      if (fileInput.current) fileInput.current.value = "";
      notify.success("GGUF model files uploaded. Restart llama.cpp to activate them.");
    } catch (cause) {
      notify.failure(cause);
    } finally {
      setIsUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Dialog
      id="model-upload-title"
      className="max-w-xl"
      closeButton
      locked={isUploading}
      title={<Bilingual fr="Téléverser un modèle hors ligne" en="Upload an offline model" />}
      description={
        <Bilingual
          fr="Sélectionnez les fichiers GGUF du modèle, ses parties et éventuellement un projecteur. Limite de 24 Go par fichier. Les fichiers ne sont pas activés automatiquement."
          en="Select the model GGUF file(s), shards, and optional projector. Maximum 24 GB per file. Uploads are not activated automatically."
        />
      }
      onClose={onClose}
    >
      <label htmlFor="gguf-model-files" className="mt-5 block text-sm font-medium text-ink-muted">
        <Bilingual fr="Fichiers GGUF" en="GGUF files" />
      </label>
      <input
        ref={fileInput}
        id="gguf-model-files"
        type="file"
        accept=".gguf"
        multiple
        onChange={(event) => setSelected(Array.from(event.target.files ?? []))}
        className="mt-1 block w-full text-sm text-ink-secondary file:mr-3 file:rounded-md file:border-0 file:bg-brand file:px-3 file:py-2 file:text-sm file:font-medium file:text-on-brand hover:file:bg-brand-hover"
      />
      {selected.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-ink-muted">
          {selected.map((file) => (
            <li key={`${file.name}-${file.lastModified}`}>
              {file.name} ({(file.size / 1024 ** 3).toFixed(2)} GB)
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="mt-3"
        onClick={upload}
        disabled={selected.length === 0}
        isLoading={isUploading}
      >
        <Bilingual fr="Téléverser les fichiers" en="Upload files" />
      </Button>
      <p className="mt-3 text-xs text-ink-muted">
        <Bilingual
          fr="Pour les activer, configurez LLAMA_MODEL_PATH_IN_CONTAINER et redémarrez llama.cpp. Pour un projecteur, ajoutez aussi l’option --mmproj. Ensuite, actualisez la liste des identifiants."
          en="To activate them, set LLAMA_MODEL_PATH_IN_CONTAINER and restart llama.cpp. For a projector, also configure --mmproj. Then refresh the model IDs."
        />
      </p>
      {uploaded.length > 0 && (
        <ul
          role="status"
          className="mt-3 space-y-1 border-t border-line-soft pt-3 text-xs text-ink-secondary"
        >
          {uploaded.map((file) => (
            <li key={file.filename}>
              {file.filename}: <code>{file.path}</code>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
