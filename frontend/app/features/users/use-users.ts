import { useCallback, useEffect, useState } from "react";
import { useNotify } from "~/features/session/notifications";
import { useSession } from "~/features/session/session";
import type { Role } from "~/lib/roles";
import {
  UserService,
  type CreateUserRequest,
  type UpdateUserRequest,
  type UserListResponse,
} from "~/services/user.service";

/** The accounts and everything an administrator can do to them. */
export function useUsers() {
  const notify = useNotify();
  const { user } = useSession();
  const [users, setUsers] = useState<UserListResponse | null>(null);

  const refresh = useCallback(async () => {
    setUsers(await UserService.getUsers(50, 0));
  }, []);

  useEffect(() => {
    refresh().catch(notify.failure);
  }, [refresh, notify]);

  /** Run one change, then reload the list. Returns whether it worked. */
  const change = async (action: () => Promise<unknown>, done: string): Promise<boolean> => {
    notify.clear();
    try {
      await action();
      await refresh();
      notify.success(done);
      return true;
    } catch (cause) {
      notify.failure(cause);
      return false;
    }
  };

  return {
    users,
    create: (data: CreateUserRequest) => change(() => UserService.createUser(data), "Compte créé."),
    update: (matricule: string, data: UpdateUserRequest) =>
      change(() => UserService.updateUser(matricule, data), "Compte mis à jour."),
    remove: (matricule: string) =>
      change(
        () => UserService.deleteUser(matricule),
        "Compte supprimé. Ses documents sont conservés.",
      ),
    setStatus: (matricule: string, isActive: boolean) =>
      change(
        () => UserService.updateUser(matricule, { is_active: isActive }),
        isActive ? "Compte activé." : "Compte désactivé. Ses sessions sont fermées.",
      ),
    setRole: async (matricule: string, role: Role) => {
      const roles = { is_admin: role === "admin", is_reviewer: role === "reviewer" };
      // Having given up your own admin role, start again with the new one.
      if (matricule === user.matricule && role !== "admin") {
        notify.clear();
        try {
          await UserService.updateUser(matricule, roles);
          window.location.assign("/overview");
        } catch (cause) {
          notify.failure(cause);
        }
        return;
      }
      await change(() => UserService.updateUser(matricule, roles), "Rôle mis à jour.");
    },
  };
}
