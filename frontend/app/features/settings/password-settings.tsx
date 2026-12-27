import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Button, Card, Input } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import { AuthService } from "~/services/auth.service";

const EMPTY = { oldPassword: "", newPassword: "", confirmPassword: "" };

/** Changing the password signs the account out everywhere. */
export function PasswordSettings() {
  const notify = useNotify();
  const navigate = useNavigate();
  const [fields, setFields] = useState(EMPTY);
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    notify.clear();
    if (fields.newPassword !== fields.confirmPassword) {
      notify.error("Les mots de passe ne correspondent pas.");
      return;
    }
    setIsSaving(true);
    try {
      await AuthService.changePassword({
        old_password: fields.oldPassword,
        new_password: fields.newPassword,
      });
      setFields(EMPTY);
      notify.success("Mot de passe mis à jour. Reconnectez-vous pour continuer.");
      navigate("/login");
    } catch (cause) {
      notify.failure(cause);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="w-full">
      <h2 className="text-base font-semibold">
        <Bilingual fr="Mot de passe" en="Password" />
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        <Bilingual
          fr="Modifier votre mot de passe déconnectera toutes les sessions actives."
          en="Changing your password signs out all active sessions."
        />
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div className="max-w-md space-y-4">
          <Input
            label={<Bilingual fr="Mot de passe actuel" en="Current password" />}
            type="password"
            value={fields.oldPassword}
            onChange={(event) => setFields({ ...fields, oldPassword: event.target.value })}
            required
          />
          <Input
            label={<Bilingual fr="Nouveau mot de passe" en="New password" />}
            type="password"
            value={fields.newPassword}
            onChange={(event) => setFields({ ...fields, newPassword: event.target.value })}
            required
          />
          <Input
            label={<Bilingual fr="Confirmer le nouveau mot de passe" en="Confirm new password" />}
            type="password"
            value={fields.confirmPassword}
            onChange={(event) => setFields({ ...fields, confirmPassword: event.target.value })}
            required
          />
        </div>
        <Button type="submit" isLoading={isSaving}>
          <Bilingual fr="Réinitialiser le mot de passe" en="Reset password" />
        </Button>
      </form>
    </Card>
  );
}
