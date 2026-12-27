import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button, Input } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import { UserService } from "~/services/user.service";

/** The Hugging Face token, saved on its own after a confirmation. */
export function HfTokenField() {
  const notify = useNotify();
  const [saved, setSaved] = useState("");
  const [draft, setDraft] = useState("");
  const [isVisible, setIsVisible] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    UserService.getHfToken()
      .then((result) => {
        setSaved(result.hf_token);
        setDraft(result.hf_token);
      })
      .catch(notify.failure);
  }, [notify]);

  const save = async () => {
    setIsSaving(true);
    notify.clear();
    try {
      const result = await UserService.updateHfToken(draft);
      setSaved(result.hf_token);
      setIsConfirming(false);
      notify.success("Token Hugging Face enregistré.");
    } catch (cause) {
      notify.failure(cause);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mt-6">
      <label className="block text-sm font-medium text-ink-muted mb-2">
        <Bilingual fr="Token Hugging Face" en="Hugging Face Token" />
      </label>
      <div className="flex w-full max-w-[440px] items-end gap-2">
        <div className="relative min-w-0 max-w-[300px] flex-1">
          <Input
            type={isVisible ? "text" : "password"}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={isVisible ? "hf_..." : ""}
            className="pr-12"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setIsVisible((current) => !current)}
            aria-label={isVisible ? "Hide Hugging Face token" : "Show Hugging Face token"}
            aria-pressed={isVisible}
            className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 border-0 bg-transparent px-0 py-0 shadow-none hover:bg-transparent hover:shadow-none"
          >
            {isVisible ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>
        {!isConfirming && draft !== saved && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="h-[42px] w-[150px] shrink-0 whitespace-nowrap"
            onClick={() => setIsConfirming(true)}
          >
            <Bilingual fr="Modifier le token" en="Change token" />
          </Button>
        )}
      </div>
      {saved && (
        <p className="mt-1 text-xs text-ink-faint">
          <Bilingual
            fr="Token déjà configuré. Modifier nécessite une confirmation."
            en="Token already configured. Editing requires confirmation."
          />
        </p>
      )}
      {isConfirming && (
        <div className="mt-3 p-3 rounded-lg border border-danger-line bg-danger-bg">
          <p className="text-sm text-danger">
            <Bilingual
              fr="Êtes-vous sûr de vouloir modifier le token Hugging Face ?"
              en="Are you sure you want to change the Hugging Face token?"
            />
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setIsConfirming(false)}
            >
              <Bilingual fr="Annuler" en="Cancel" />
            </Button>
            <Button type="button" size="sm" variant="danger" onClick={save} isLoading={isSaving}>
              <Bilingual fr="Confirmer et enregistrer" en="Confirm and save" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
