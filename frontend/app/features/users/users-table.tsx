import { useState } from "react";
import { Button, Card, ConfirmDialog } from "~/components/ui";
import { fullName } from "~/lib/format";
import { Bilingual } from "~/lib/i18n";
import { roleOf, type Role } from "~/lib/roles";
import type { User } from "~/lib/auth";
import type { UserListResponse } from "~/services/user.service";

// Sized to the chosen word, so it sits in the cell like content.
const SELECT = "[field-sizing:content] min-h-0";

interface Props {
  users: UserListResponse | null;
  onEdit: (account: User) => void;
  onRoleChange: (matricule: string, role: Role) => void;
  onStatusChange: (matricule: string, isActive: boolean) => void;
}

export function UsersTable({ users, onEdit, onRoleChange, onStatusChange }: Props) {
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
                    <td className="truncate py-4 pr-3 text-ink-muted">{fullName(item) || "-"}</td>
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
                        className={`${SELECT} -ml-2 border-transparent bg-transparent px-2 py-1 text-ink-muted enabled:hover:border-line-strong`}
                      >
                        <option value="user">Utilisateur</option>
                        <option value="reviewer">Réviseur</option>
                        <option value="admin">Admin</option>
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
                        <option value="active">Actif</option>
                        <option value="inactive">Inactif</option>
                      </select>
                    </td>
                    <td className="py-4 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => onEdit(item)}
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

      {pending && (
        <ConfirmDialog
          id="role-title"
          role="alertdialog"
          variant="primary"
          title={<Bilingual fr="Changer le rôle" en="Change role" />}
          description={
            pending.role === "admin" ? (
              <Bilingual
                fr={`${pending.matricule} pourra gérer les comptes, le modèle et tous les documents.`}
                en={`${pending.matricule} will manage accounts, the model and every document.`}
              />
            ) : (
              <Bilingual
                fr={`${pending.matricule} ne sera plus administrateur.`}
                en={`${pending.matricule} will no longer be an administrator.`}
              />
            )
          }
          confirmLabel={<Bilingual fr="Confirmer" en="Confirm" />}
          onConfirm={() => {
            onRoleChange(pending.matricule, pending.role);
            setPending(null);
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </>
  );
}
