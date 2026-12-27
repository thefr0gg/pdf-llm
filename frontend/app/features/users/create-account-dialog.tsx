import { useState, type FormEvent } from "react";
import { Button, Dialog, Input } from "~/components/ui";
import { useNotify } from "~/features/session/notifications";
import { Bilingual } from "~/lib/i18n";
import type { CreateUserRequest } from "~/services/user.service";

const EMPTY = {
  matricule: "",
  first_name: "",
  family_name: "",
  password: "",
  confirmPassword: "",
  is_active: true,
  is_admin: false,
  is_reviewer: false,
  restore_deleted: false,
};

interface Props {
  isOpen: boolean;
  onCreate: (data: CreateUserRequest) => Promise<boolean>;
  onClose: () => void;
}

/** Stays mounted while closed, so what was typed is still there on reopening. */
export function CreateAccountDialog({ isOpen, onCreate, onClose }: Props) {
  const notify = useNotify();
  const [fields, setFields] = useState(EMPTY);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    notify.clear();
    const { confirmPassword, ...account } = fields;
    if (account.password !== confirmPassword) {
      notify.error("Les mots de passe ne correspondent pas.");
      return;
    }
    if (await onCreate(account)) {
      setFields(EMPTY);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <Dialog
      id="create-account-title"
      closeButton
      title={<Bilingual fr="Créer un compte" en="Create account" />}
      description={
        <Bilingual fr="Ajouter un nouvel utilisateur." en="Add a new user to the workspace." />
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="mt-5 space-y-4">
        <Input
          label={<Bilingual fr="Matricule" en="Matricule" />}
          type="text"
          value={fields.matricule}
          onChange={(event) => setFields({ ...fields, matricule: event.target.value })}
          required
        />
        <Input
          label={<Bilingual fr="Prénom" en="Name" />}
          type="text"
          value={fields.first_name}
          onChange={(event) => setFields({ ...fields, first_name: event.target.value })}
        />
        <Input
          label={<Bilingual fr="Nom de famille" en="Family name" />}
          type="text"
          value={fields.family_name}
          onChange={(event) => setFields({ ...fields, family_name: event.target.value })}
        />
        <Input
          label={<Bilingual fr="Mot de passe" en="Password" />}
          type="password"
          value={fields.password}
          onChange={(event) => setFields({ ...fields, password: event.target.value })}
          required
        />
        <Input
          label={<Bilingual fr="Confirmer le mot de passe" en="Confirm password" />}
          type="password"
          value={fields.confirmPassword}
          onChange={(event) => setFields({ ...fields, confirmPassword: event.target.value })}
          required
        />
        <label className="flex items-center gap-2 text-sm text-ink-secondary">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            checked={fields.is_admin}
            onChange={(event) => setFields({ ...fields, is_admin: event.target.checked })}
          />{" "}
          <Bilingual fr="Administrateur" en="Administrator" />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-secondary">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            checked={fields.is_reviewer ?? false}
            onChange={(event) => setFields({ ...fields, is_reviewer: event.target.checked })}
          />{" "}
          <Bilingual fr="Réviseur" en="Reviewer" />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-secondary">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            checked={fields.restore_deleted ?? false}
            onChange={(event) => setFields({ ...fields, restore_deleted: event.target.checked })}
          />{" "}
          <Bilingual fr="Restaurer un compte supprimé" en="Restore a deleted account" />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            <Bilingual fr="Annuler" en="Cancel" />
          </Button>
          <Button type="submit">
            <Bilingual fr="Créer le compte" en="Create account" />
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
