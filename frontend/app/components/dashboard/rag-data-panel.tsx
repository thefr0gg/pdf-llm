import { useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button, Card } from "~/components/common";
import { ApiError } from "~/lib/api";
import { Bilingual } from "~/lib/i18n";
import { formatError } from "~/lib/utils";
import { RagService, type ImportedSummary } from "~/services/rag.service";

interface RagDataPanelProps {
  onMessage: (message: string) => void;
  onError: (error: string) => void;
}

/** Move verified RAG records from one deployment to another. */
export function RagDataPanel({ onMessage, onError }: RagDataPanelProps) {
  const [imported, setImported] = useState<ImportedSummary | null>(null);
  const [busy, setBusy] = useState<"export" | "import" | "remove" | null>(null);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadImported = () => RagService.getImported().then(setImported);

  useEffect(() => {
    loadImported().catch((cause) => onError(formatError(cause)));
  }, []);

  const run = async (action: "export" | "import" | "remove", task: () => Promise<string>) => {
    setBusy(action);
    onError("");
    try {
      onMessage(await task());
      await loadImported();
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : 0;
      onError(
        status === 422
          ? "Ce fichier n’est pas un export RAG valide. Rien n’a été modifié."
          : status === 413
            ? "Ce fichier est trop volumineux (50 Mo au maximum)."
            : formatError(cause),
      );
    } finally {
      setBusy(null);
    }
  };

  const exportRecords = () =>
    run("export", async () => {
      const { records, skipped } = await RagService.exportRecords();
      const left = skipped ? ` ${skipped} document(s) vérifié(s) n’ont pas pu être inclus.` : "";
      return records
        ? `${records} document(s) vérifié(s) exporté(s).${left}`
        : `Aucun document vérifié à exporter.${left}`;
    });

  const importFile = (file: File) =>
    run("import", async () => {
      const { added, replaced } = await RagService.importRecords(file);
      return `Import terminé : ${added} document(s) ajouté(s), ${replaced} remplacé(s).`;
    });

  const remove = () =>
    run("remove", async () => {
      await RagService.removeImported();
      setConfirmingRemoval(false);
      return "Les données importées ont été supprimées.";
    });

  return (
    <Card className="mt-6">
      <h2 className="text-base font-semibold">
        <Bilingual fr="Données RAG" en="RAG data" />
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        <Bilingual
          fr="Transférez les données des documents vérifiés d’un déploiement à un autre. Le fichier contient des noms de fichiers et des valeurs extraites : traitez-le comme les documents eux-mêmes."
          en="Move the data of verified documents from one deployment to another. The file holds file names and extracted values: treat it like the documents themselves."
        />
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={busy !== null}
          isLoading={busy === "export"}
          onClick={exportRecords}
        >
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Exporter les données vérifiées" en="Export verified data" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy !== null}
          isLoading={busy === "import"}
          onClick={() => fileInput.current?.click()}
        >
          <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Importer un fichier" en="Import a file" />
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importFile(file);
          }}
        />
      </div>
      <p className="mt-2 text-xs text-ink-faint">
        <Bilingual
          fr="N’importez que des fichiers issus de vos propres déploiements : leur contenu est transmis au modèle."
          en="Only import files from your own deployments: their content is given to the model."
        />
      </p>

      {imported && imported.documents > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
          <p className="text-sm text-ink-secondary">
            {imported.documents} document(s) importé(s)
            {imported.last_imported_at &&
              `, dernier import le ${new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" }).format(new Date(imported.last_imported_at))}`}
          </p>
          {confirmingRemoval ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink">
                <Bilingual
                  fr="Supprimer toutes les données importées ?"
                  en="Remove all imported data?"
                />
              </span>
              <Button
                type="button"
                size="sm"
                variant="danger"
                isLoading={busy === "remove"}
                disabled={busy !== null}
                onClick={remove}
              >
                <Bilingual fr="Supprimer" en="Remove" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                onClick={() => setConfirmingRemoval(false)}
              >
                <Bilingual fr="Annuler" en="Cancel" />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="danger"
              disabled={busy !== null}
              onClick={() => setConfirmingRemoval(true)}
            >
              <Bilingual fr="Supprimer les données importées" en="Remove imported data" />
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
