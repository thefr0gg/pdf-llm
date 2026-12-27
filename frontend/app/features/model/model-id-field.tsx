import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "~/components/ui";
import { Bilingual } from "~/lib/i18n";
import { formatError } from "~/lib/utils";
import { UserService } from "~/services/user.service";

/** The model IDs llama.cpp currently serves. */
function useInstalledModels() {
  const [ids, setIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await UserService.getInstalledModels();
      setIds(result.models);
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { ids, isLoading, error, refresh };
}

interface Props {
  value: string;
  onChange: (modelId: string) => void;
}

export function ModelIdField({ value, onChange }: Props) {
  const { ids, isLoading, error, refresh } = useInstalledModels();
  const isInstalled = ids.includes(value);

  const problem = () => {
    if (error) {
      return (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      );
    }
    if (ids.length === 0) {
      return (
        <p className="mt-1 text-xs text-ink-muted">
          <Bilingual
            fr="Aucun modèle n’est actuellement signalé par llama.cpp."
            en="llama.cpp currently reports no installed models."
          />
        </p>
      );
    }
    if (!isInstalled) {
      return (
        <p className="mt-1 text-xs text-danger">
          <Bilingual
            fr="L’identifiant enregistré ne correspond à aucun modèle installé. Choisissez un identifiant ci-dessus."
            en="The saved ID does not match an installed model. Select an ID above."
          />
        </p>
      );
    }
    return null;
  };

  return (
    <div>
      <label htmlFor="llama-model-id" className="mb-1 block text-sm font-medium text-ink-muted">
        <Bilingual fr="Identifiant installé llama.cpp" en="Installed llama.cpp model ID" />
      </label>
      <div className="flex items-center gap-2">
        <select
          id="llama-model-id"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          className="min-w-0 flex-1 rounded-lg border border-line-card bg-surface-raised px-3 py-2 text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
        >
          {value && !isInstalled && (
            <option value={value}>{`Configuré, non installé : ${value}`}</option>
          )}
          {ids.map((modelId) => (
            <option key={modelId} value={modelId}>
              {modelId}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={refresh}
          isLoading={isLoading}
          aria-label="Refresh installed llama.cpp model IDs"
          title="Refresh installed llama.cpp model IDs"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      {problem()}
    </div>
  );
}
