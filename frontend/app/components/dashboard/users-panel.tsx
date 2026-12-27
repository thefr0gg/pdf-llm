import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, Card, Input } from "~/components/common";
import type { CreateUserRequest, UserListResponse } from "~/services/user.service";
import { Bilingual } from "~/lib/i18n";

export interface EditingAccount {
  matricule: string;
  newMatricule: string;
  firstName: string;
  familyName: string;
  newPassword: string;
  confirmPassword: string;
}

export type Role = "user" | "reviewer" | "admin";

const roleOf = (scopes: string): Role => {
  const list = scopes.split(",");
  return list.includes("admin") ? "admin" : list.includes("reviewer") ? "reviewer" : "user";
};

// Reads as plain cell content; the list of choices appears only on click.
const SELECT =
  "cursor-pointer appearance-none border [field-sizing:content] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-default";

interface UsersPanelProps {
  users: UserListResponse | null;
  showCreate: boolean;
  createData: CreateUserRequest & { confirmPassword: string };
  editingAccount: EditingAccount | null;
  isSaving: boolean;
  onShowCreate: (show: boolean) => void;
  onCreateDataChange: (data: CreateUserRequest & { confirmPassword: string }) => void;
  onCreateAccount: (event: React.FormEvent) => void;
  onEditingAccountChange: (account: EditingAccount | null) => void;
  onSaveAccount: (event: React.FormEvent) => void;
  onRoleChange: (matricule: string, role: Role) => void;
  onStatusChange: (matricule: string, isActive: boolean) => void;
}

export function UsersPanel({
  users,
  showCreate,
  createData,
  editingAccount,
  isSaving,
  onShowCreate,
  onCreateDataChange,
  onCreateAccount,
  onEditingAccountChange,
  onSaveAccount,
  onRoleChange,
  onStatusChange,
}: UsersPanelProps) {
  // Granting or removing admin is confirmed first; a slip in a list is easy.
  const [pending, setPending] = useState<{ matricule: string; role: Role } | null>(null);
  const activeAdmins =
    users?.items.filter((item) => item.is_active && roleOf(item.scopes) === "admin").length ?? 0;
  // With only part of the list loaded, the server alone can tell who is last.
  const isOnlyAdmin = (role: Role, isActive: boolean) =>
    role === "admin" &&
    isActive &&
    activeAdmins === 1 &&
    (users?.total ?? 0) <= (users?.items.length ?? 0);

  return (
    <>
      <div className="title-rule mb-8 flex flex-wrap items-end justify-between gap-3 pb-3">
        <div>
          <h1 className="text-3xl font-bold text-ink">
            <Bilingual fr="Gestion des utilisateurs" en="User management" />
          </h1>
        </div>
        <Button type="button" onClick={() => onShowCreate(true)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Créer un compte" en="Create account" />
        </Button>
      </div>

      <div className="grid items-start gap-6">
        <Card className="min-w-0">
          <h2 className="text-base font-semibold">
            <Bilingual fr="Comptes" en="Accounts" />
          </h2>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[40rem] table-fixed text-left text-sm">
              <thead>
                <tr className="border-b border-line-soft text-xs font-semibold text-ink-muted">
                  <th className="w-[20%] pb-3">Matricule</th>
                  <th className="w-[28%] pb-3">
                    <Bilingual fr="Nom" en="Name" />
                  </th>
                  <th className="w-[20%] pb-3">
                    <Bilingual fr="Rôle" en="Role" />
                  </th>
                  <th className="w-[18%] pb-3">
                    <Bilingual fr="Statut" en="Status" />
                  </th>
                  <th className="w-[14%] pb-3 text-right">
                    <Bilingual fr="Actions" en="Actions" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {users?.items.map((item) => {
                  const role = roleOf(item.scopes);
                  // An active administrator cannot be disabled.
                  const statusLocked = role === "admin" && item.is_active;
                  return (
                    <tr key={item.matricule} className="border-b border-line-soft last:border-0">
                      <td className="truncate py-4 pr-3 font-medium text-ink-secondary">
                        {item.matricule}
                      </td>
                      <td className="truncate py-4 pr-3 text-ink-muted">
                        {[item.first_name, item.family_name].filter(Boolean).join(" ") || "-"}
                      </td>
                      <td className="py-4 pr-3">
                        <select
                          aria-label={`Rôle de ${item.matricule}`}
                          title={
                            isOnlyAdmin(role, item.is_active)
                              ? "Le seul administrateur ne peut pas perdre ce rôle"
                              : undefined
                          }
                          disabled={isOnlyAdmin(role, item.is_active)}
                          value={role}
                          onChange={(event) => {
                            const next = event.target.value as Role;
                            if (next === "admin" || role === "admin")
                              setPending({ matricule: item.matricule, role: next });
                            else onRoleChange(item.matricule, next);
                          }}
                          className={`${SELECT} -ml-2 rounded-md border-transparent bg-transparent px-2 py-1 text-sm text-ink-muted enabled:hover:border-line-card`}
                        >
                          <option className="bg-surface text-ink" value="user">
                            Utilisateur
                          </option>
                          <option className="bg-surface text-ink" value="reviewer">
                            Réviseur
                          </option>
                          <option className="bg-surface text-ink" value="admin">
                            Admin
                          </option>
                        </select>
                      </td>
                      <td className="py-4 pr-3">
                        <select
                          aria-label={`Statut de ${item.matricule}`}
                          title={
                            statusLocked
                              ? "Un compte administrateur ne peut pas être désactivé"
                              : undefined
                          }
                          disabled={statusLocked}
                          value={item.is_active ? "active" : "inactive"}
                          onChange={(event) =>
                            onStatusChange(item.matricule, event.target.value === "active")
                          }
                          className={`${SELECT} rounded-[2px] px-2 py-0.5 text-xs font-medium ${item.is_active ? "border-success-line bg-success-badge text-success" : "border-danger-line bg-danger-bg text-danger"}`}
                        >
                          <option className="bg-surface text-ink" value="active">
                            Actif
                          </option>
                          <option className="bg-surface text-ink" value="inactive">
                            Inactif
                          </option>
                        </select>
                      </td>
                      <td className="py-4 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            onEditingAccountChange({
                              matricule: item.matricule,
                              newMatricule: item.matricule,
                              firstName: item.first_name || "",
                              familyName: item.family_name || "",
                              newPassword: "",
                              confirmPassword: "",
                            })
                          }
                        >
                          <Bilingual fr="Modifier" en="Edit" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {pending && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPending(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="role-title"
            className="w-full max-w-md sheet animate-rise p-6 shadow-xl"
          >
            <h2 id="role-title" className="text-base font-semibold text-ink">
              <Bilingual fr="Changer le rôle" en="Change role" />
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              {pending.role === "admin" ? (
                <Bilingual
                  fr={`${pending.matricule} pourra gérer les comptes, le modèle et tous les documents.`}
                  en={`${pending.matricule} will manage accounts, the model and every document.`}
                />
              ) : (
                <Bilingual
                  fr={`${pending.matricule} ne sera plus administrateur.`}
                  en={`${pending.matricule} will no longer be an administrator.`}
                />
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setPending(null)}>
                <Bilingual fr="Annuler" en="Cancel" />
              </Button>
              <Button
                type="button"
                onClick={() => {
                  onRoleChange(pending.matricule, pending.role);
                  setPending(null);
                }}
              >
                <Bilingual fr="Confirmer" en="Confirm" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {editingAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onEditingAccountChange(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-account-title"
            className="w-full max-w-md sheet animate-rise p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="edit-account-title" className="text-base font-semibold text-ink">
                  <Bilingual fr="Modifier le compte" en="Edit account" />
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  <Bilingual
                    fr="Mettre à jour les informations du compte."
                    en="Update this account's information."
                  />
                </p>
              </div>
              <button
                type="button"
                onClick={() => onEditingAccountChange(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle"
                aria-label="Fermer"
                title="Fermer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={onSaveAccount} className="mt-5 space-y-4">
              <Input
                label={<Bilingual fr="Matricule" en="Matricule" />}
                type="text"
                value={editingAccount.newMatricule}
                onChange={(event) =>
                  onEditingAccountChange({ ...editingAccount, newMatricule: event.target.value })
                }
                required
              />
              <Input
                label={<Bilingual fr="Prénom" en="Name" />}
                type="text"
                value={editingAccount.firstName}
                onChange={(event) =>
                  onEditingAccountChange({ ...editingAccount, firstName: event.target.value })
                }
              />
              <Input
                label={<Bilingual fr="Nom de famille" en="Family name" />}
                type="text"
                value={editingAccount.familyName}
                onChange={(event) =>
                  onEditingAccountChange({ ...editingAccount, familyName: event.target.value })
                }
              />
              <div className="border-t border-line-soft pt-4">
                <p className="mb-3 text-sm font-medium text-ink-secondary">
                  <Bilingual fr="Modifier le mot de passe" en="Change password" />
                </p>
              </div>
              <Input
                label={<Bilingual fr="Nouveau mot de passe" en="New password" />}
                type="password"
                value={editingAccount.newPassword}
                onChange={(event) =>
                  onEditingAccountChange({ ...editingAccount, newPassword: event.target.value })
                }
              />
              <Input
                label={
                  <Bilingual fr="Confirmer le nouveau mot de passe" en="Confirm new password" />
                }
                type="password"
                value={editingAccount.confirmPassword}
                onChange={(event) =>
                  onEditingAccountChange({ ...editingAccount, confirmPassword: event.target.value })
                }
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onEditingAccountChange(null)}
                >
                  <Bilingual fr="Annuler" en="Cancel" />
                </Button>
                <Button type="submit" isLoading={isSaving}>
                  <Bilingual fr="Enregistrer les modifications" en="Save changes" />
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onShowCreate(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-account-title"
            className="w-full max-w-md sheet animate-rise p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="create-account-title" className="text-base font-semibold text-ink">
                  <Bilingual fr="Créer un compte" en="Create account" />
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  <Bilingual
                    fr="Ajouter un nouvel utilisateur."
                    en="Add a new user to the workspace."
                  />
                </p>
              </div>
              <button
                type="button"
                onClick={() => onShowCreate(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle"
                aria-label="Fermer"
                title="Fermer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={onCreateAccount} className="mt-5 space-y-4">
              <Input
                label={<Bilingual fr="Matricule" en="Matricule" />}
                type="text"
                value={createData.matricule}
                onChange={(event) =>
                  onCreateDataChange({ ...createData, matricule: event.target.value })
                }
                required
              />
              <Input
                label={<Bilingual fr="Prénom" en="Name" />}
                type="text"
                value={createData.first_name}
                onChange={(event) =>
                  onCreateDataChange({ ...createData, first_name: event.target.value })
                }
              />
              <Input
                label={<Bilingual fr="Nom de famille" en="Family name" />}
                type="text"
                value={createData.family_name}
                onChange={(event) =>
                  onCreateDataChange({ ...createData, family_name: event.target.value })
                }
              />
              <Input
                label={<Bilingual fr="Mot de passe" en="Password" />}
                type="password"
                value={createData.password}
                onChange={(event) =>
                  onCreateDataChange({ ...createData, password: event.target.value })
                }
                required
              />
              <Input
                label={<Bilingual fr="Confirmer le mot de passe" en="Confirm password" />}
                type="password"
                value={createData.confirmPassword}
                onChange={(event) =>
                  onCreateDataChange({ ...createData, confirmPassword: event.target.value })
                }
                required
              />
              <label className="flex items-center gap-2 text-sm text-ink-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  checked={createData.is_admin}
                  onChange={(event) =>
                    onCreateDataChange({ ...createData, is_admin: event.target.checked })
                  }
                />{" "}
                <Bilingual fr="Administrateur" en="Administrator" />
              </label>
              <label className="flex items-center gap-2 text-sm text-ink-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  checked={createData.is_reviewer ?? false}
                  onChange={(event) =>
                    onCreateDataChange({ ...createData, is_reviewer: event.target.checked })
                  }
                />{" "}
                <Bilingual fr="Réviseur" en="Reviewer" />
              </label>
              <label className="flex items-center gap-2 text-sm text-ink-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  checked={createData.restore_deleted ?? false}
                  onChange={(event) =>
                    onCreateDataChange({ ...createData, restore_deleted: event.target.checked })
                  }
                />{" "}
                <Bilingual fr="Restaurer un compte supprimé" en="Restore a deleted account" />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => onShowCreate(false)}>
                  <Bilingual fr="Annuler" en="Cancel" />
                </Button>
                <Button type="submit">
                  <Bilingual fr="Créer le compte" en="Create account" />
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
