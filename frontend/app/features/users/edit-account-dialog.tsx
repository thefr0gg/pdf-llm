import { useState, type FormEvent } from "react";
import { Button, Dialog, Input } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import type { User } from "~/lib/auth";
import type { UpdateUserRequest } from "~/services/user.service";

const MIN_PASSWORD_LENGTH = 8;

interface Props {
  account: User;
  onSave: (data: UpdateUserRequest) => Promise<boolean>;
  onClose: () => void;
}

export function EditAccountDialog({ account, onSave, onClose }: Props) {
  const notify = useNotify();
  const [isSaving, setIsSaving] = useState(false);
  const [fields, setFields] = useState({
    matricule: account.matricule,
    firstName: account.first_name || "",
    familyName: account.family_name || "",
    newPassword: "",
    confirmPassword: "",
  });
  const set = (name: keyof typeof fields) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setFields({ ...fields, [name]: event.target.value });

  /** A new password is optional; when given it has to be typed twice. */
  const passwordProblem = () => {
    if (!fields.newPassword && !fields.confirmPassword) return null;
    if (fields.newPassword !== fields.confirmPassword)
      return "Les mots de passe ne correspondent pas.";
    if (fields.newPassword.length < MIN_PASSWORD_LENGTH) {
      return "Le mot de passe doit contenir au moins 8 caractères.";
    }
    return null;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    notify.clear();
    const problem = passwordProblem();
    if (problem) {
      notify.error(problem);
      return;
    }
    setIsSaving(true);
    const saved = await onSave({
      matricule: fields.matricule,
      first_name: fields.firstName,
      family_name: fields.familyName,
      new_password: fields.newPassword || undefined,
    });
    if (saved) onClose();
    else setIsSaving(false);
  };

  return (
    <Dialog
      id="edit-account-title"
      closeButton
      title={<Bilingual fr="Modifier le compte" en="Edit account" />}
      description={
        <Bilingual
          fr="Mettre à jour les informations du compte."
          en="Update this account's information."
        />
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="mt-5 space-y-4">
        <Input
          label={<Bilingual fr="Matricule" en="Matricule" />}
          type="text"
          value={fields.matricule}
          onChange={set("matricule")}
          required
        />
        <Input
          label={<Bilingual fr="Prénom" en="Name" />}
          type="text"
          value={fields.firstName}
          onChange={set("firstName")}
        />
        <Input
          label={<Bilingual fr="Nom de famille" en="Family name" />}
          type="text"
          value={fields.familyName}
          onChange={set("familyName")}
        />
        <div className="border-t border-line-soft pt-4">
          <p className="mb-3 text-sm font-medium text-ink-secondary">
            <Bilingual fr="Modifier le mot de passe" en="Change password" />
          </p>
        </div>
        <Input
          label={<Bilingual fr="Nouveau mot de passe" en="New password" />}
          type="password"
          value={fields.newPassword}
          onChange={set("newPassword")}
        />
        <Input
          label={<Bilingual fr="Confirmer le nouveau mot de passe" en="Confirm new password" />}
          type="password"
          value={fields.confirmPassword}
          onChange={set("confirmPassword")}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            <Bilingual fr="Annuler" en="Cancel" />
          </Button>
          <Button type="submit" isLoading={isSaving}>
            <Bilingual fr="Enregistrer les modifications" en="Save changes" />
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
