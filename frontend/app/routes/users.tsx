import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, PageHeader } from "~/components/ui";
import { useSession } from "~/features/session/session";
import { CreateAccountDialog } from "~/features/users/create-account-dialog";
import { EditAccountDialog } from "~/features/users/edit-account-dialog";
import { useUsers } from "~/features/users/use-users";
import { UsersTable } from "~/features/users/users-table";
import { Bilingual } from "~/lib/i18n";
import type { User } from "~/lib/auth";
import { pageTitle } from "~/lib/page-title";

export const meta = () => pageTitle("Utilisateurs");

export default function UsersRoute() {
  const { isAdmin } = useSession();
  return isAdmin ? <UserManagement /> : null;
}

function UserManagement() {
  const { users, create, update, remove, setRole, setStatus } = useUsers();
  const [isCreating, setIsCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);

  return (
    <>
      <PageHeader
        title={<Bilingual fr="Gestion des utilisateurs" en="User management" />}
        action={
          <Button type="button" onClick={() => setIsCreating(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            <Bilingual fr="Créer un compte" en="Create account" />
          </Button>
        }
      />
      <div className="grid items-start gap-6">
        <UsersTable
          users={users}
          onEdit={setEditing}
          onDelete={remove}
          onRoleChange={(matricule, role) => void setRole(matricule, role)}
          onStatusChange={(matricule, isActive) => void setStatus(matricule, isActive)}
        />
      </div>
      {editing && (
        <EditAccountDialog
          account={editing}
          onSave={(data) => update(editing.matricule, data)}
          onClose={() => setEditing(null)}
        />
      )}
      <CreateAccountDialog
        isOpen={isCreating}
        onCreate={create}
        onClose={() => setIsCreating(false)}
      />
    </>
  );
}
