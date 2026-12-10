import { Plus, X } from "lucide-react";
import { Button, Card, Input } from "~/components/common";
import type { CreateUserRequest, UserListResponse } from "~/services/user.service";
import { Bilingual } from "~/lib/i18n";

export interface EditingAccount {
  matricule: string;
  newMatricule: string;
  firstName: string;
  familyName: string;
  isActive: boolean;
  newPassword: string;
  confirmPassword: string;
}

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
  onToggleAccountStatus: (matricule: string, isActive: boolean) => void;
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
  onToggleAccountStatus,
}: UsersPanelProps) {
  return (
    <>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#202939]"><Bilingual fr="Gestion des utilisateurs" en="User management" /></h1>
        </div>
        <Button type="button" onClick={() => onShowCreate(true)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          <Bilingual fr="Créer un compte" en="Create account" />
        </Button>
      </div>

      <div className="grid items-start gap-6">
        <Card className="rounded-lg shadow-none">
          <h2 className="text-base font-semibold"><Bilingual fr="Comptes" en="Accounts" /></h2>
          <div className="mt-5">
            <table className="w-full table-fixed text-left text-sm">
              <thead>
                <tr className="border-b border-[#edf0f3] text-xs font-semibold uppercase tracking-[0.06em] text-[#98a2b3]">
                  <th className="w-[18%] pb-3">Matricule</th>
                  <th className="w-[24%] pb-3"><Bilingual fr="Nom" en="Name" /></th>
                  <th className="w-[14%] pb-3"><Bilingual fr="Rôle" en="Role" /></th>
                  <th className="w-[16%] pb-3"><Bilingual fr="Statut" en="Status" /></th>
                  <th className="w-[28%] pb-3 text-right"><Bilingual fr="Actions" en="Actions" /></th>
                </tr>
              </thead>
              <tbody>
                {users?.items.map((item) => (
                  <tr key={item.matricule} className="border-b border-[#edf0f3] last:border-0">
                    <td className="truncate py-4 pr-3 font-medium text-[#344054]">{item.matricule}</td>
                    <td className="truncate py-4 pr-3 text-[#667085]">{[item.first_name, item.family_name].filter(Boolean).join(" ") || "-"}</td>
                    <td className="py-4 text-[#667085]">{item.scopes.split(",").includes("admin") ? "Admin" : "User"}</td>
                    <td className="py-4">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${item.is_active ? "border-[#abefc6] bg-[#dcfae6] text-[#067647]" : "border-[#fda29b] bg-[#fee4e2] text-[#b42318]"}`}>
                        <Bilingual fr={item.is_active ? "Actif" : "Inactif"} en={item.is_active ? "Active" : "Inactive"} enClassName="ml-1 inline text-[10px]" />
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="secondary" onClick={() => onEditingAccountChange({ matricule: item.matricule, newMatricule: item.matricule, firstName: item.first_name || "", familyName: item.family_name || "", isActive: item.is_active, newPassword: "", confirmPassword: "" })}><Bilingual fr="Modifier" en="Edit" /></Button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={item.is_active}
                          aria-disabled={item.scopes.split(",").includes("admin")}
                          aria-label={item.scopes.split(",").includes("admin") ? `${item.matricule} is an administrator` : item.is_active ? `Disable ${item.matricule}` : `Enable ${item.matricule}`}
                          title={item.scopes.split(",").includes("admin") ? "Administrator accounts cannot be disabled" : item.is_active ? "Disable account" : "Enable account"}
                          disabled={item.scopes.split(",").includes("admin")}
                          onClick={() => onToggleAccountStatus(item.matricule, item.is_active)}
                          className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full border border-[#817a79] transition-all duration-200 hover:shadow-md active:scale-95 focus:outline-none focus:ring-2 focus:ring-[#b1a7a6] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${item.is_active ? "bg-[#817a79]" : "bg-[#d3d3d3]"}`}
                        >
                          <span className={`absolute bottom-0 left-0.5 top-0 m-auto h-5 w-5 rounded-full bg-[#f5f3f4] shadow-sm ring-1 ring-[#817a79]/30 transition-transform duration-200 ${item.is_active ? "translate-x-5" : "translate-x-0"}`} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

      </div>

      {editingAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#101828]/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onEditingAccountChange(null);
          }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="edit-account-title" className="w-full max-w-md rounded-lg border border-[#b3b5b7] bg-[#d3d3d3] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="edit-account-title" className="text-base font-semibold text-[#202939]"><Bilingual fr="Modifier le compte" en="Edit account" /></h2>
                <p className="mt-1 text-sm text-[#667085]"><Bilingual fr="Mettre à jour les informations du compte." en="Update this account's information." /></p>
              </div>
              <button type="button" onClick={() => onEditingAccountChange(null)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#667085] hover:bg-[#f7f8fa]" aria-label="Fermer" title="Fermer">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={onSaveAccount} className="mt-5 space-y-4">
              <Input label={<Bilingual fr="Matricule" en="Matricule" />} type="text" value={editingAccount.newMatricule} onChange={(event) => onEditingAccountChange({ ...editingAccount, newMatricule: event.target.value })} required />
              <Input label={<Bilingual fr="Prénom" en="Name" />} type="text" value={editingAccount.firstName} onChange={(event) => onEditingAccountChange({ ...editingAccount, firstName: event.target.value })} />
              <Input label={<Bilingual fr="Nom de famille" en="Family name" />} type="text" value={editingAccount.familyName} onChange={(event) => onEditingAccountChange({ ...editingAccount, familyName: event.target.value })} />
              <div className="border-t border-[#edf0f3] pt-4">
                <p className="mb-3 text-sm font-medium text-[#344054]"><Bilingual fr="Modifier le mot de passe" en="Change password" /></p>
              </div>
              <Input label={<Bilingual fr="Nouveau mot de passe" en="New password" />} type="password" value={editingAccount.newPassword} onChange={(event) => onEditingAccountChange({ ...editingAccount, newPassword: event.target.value })} />
              <Input label={<Bilingual fr="Confirmer le nouveau mot de passe" en="Confirm new password" />} type="password" value={editingAccount.confirmPassword} onChange={(event) => onEditingAccountChange({ ...editingAccount, confirmPassword: event.target.value })} />
              <label className="flex items-center gap-2 text-sm text-[#344054]">
                <input type="checkbox" checked={editingAccount.isActive} onChange={(event) => onEditingAccountChange({ ...editingAccount, isActive: event.target.checked })} />
                <Bilingual fr="Actif" en="Active" />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => onEditingAccountChange(null)}><Bilingual fr="Annuler" en="Cancel" /></Button>
                <Button type="submit" isLoading={isSaving}><Bilingual fr="Enregistrer les modifications" en="Save changes" /></Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101828]/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onShowCreate(false); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="create-account-title" className="w-full max-w-md rounded-lg border border-[#b3b5b7] bg-[#d3d3d3] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="create-account-title" className="text-base font-semibold text-[#202939]"><Bilingual fr="Créer un compte" en="Create account" /></h2>
                <p className="mt-1 text-sm text-[#667085]"><Bilingual fr="Ajouter un nouvel utilisateur." en="Add a new user to the workspace." /></p>
              </div>
              <button type="button" onClick={() => onShowCreate(false)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#667085] hover:bg-[#f7f8fa]" aria-label="Fermer" title="Fermer">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={onCreateAccount} className="mt-5 space-y-4">
              <Input label={<Bilingual fr="Matricule" en="Matricule" />} type="text" value={createData.matricule} onChange={(event) => onCreateDataChange({ ...createData, matricule: event.target.value })} required />
              <Input label={<Bilingual fr="Prénom" en="Name" />} type="text" value={createData.first_name} onChange={(event) => onCreateDataChange({ ...createData, first_name: event.target.value })} />
              <Input label={<Bilingual fr="Nom de famille" en="Family name" />} type="text" value={createData.family_name} onChange={(event) => onCreateDataChange({ ...createData, family_name: event.target.value })} />
              <Input label={<Bilingual fr="Mot de passe" en="Password" />} type="password" value={createData.password} onChange={(event) => onCreateDataChange({ ...createData, password: event.target.value })} required />
              <Input label={<Bilingual fr="Confirmer le mot de passe" en="Confirm password" />} type="password" value={createData.confirmPassword} onChange={(event) => onCreateDataChange({ ...createData, confirmPassword: event.target.value })} required />
              <label className="flex items-center gap-2 text-sm text-[#344054]">
                <input type="checkbox" checked={createData.is_active} onChange={(event) => onCreateDataChange({ ...createData, is_active: event.target.checked })} /> <Bilingual fr="Actif" en="Active" />
              </label>
              <label className="flex items-center gap-2 text-sm text-[#344054]">
                <input type="checkbox" checked={createData.is_admin} onChange={(event) => onCreateDataChange({ ...createData, is_admin: event.target.checked })} /> <Bilingual fr="Administrateur" en="Administrator" />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => onShowCreate(false)}><Bilingual fr="Annuler" en="Cancel" /></Button>
                <Button type="submit"><Bilingual fr="Créer le compte" en="Create account" /></Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
