import { AuthService } from "~/services/auth.service";

export interface User {
  matricule: string;
  first_name: string;
  family_name: string;
  is_active: boolean;
  scopes: string;
  created_at: string;
}

export async function isAuthenticated(): Promise<boolean> {
  try {
    await AuthService.getMe();
    return true;
  } catch {
    return false;
  }
}

export async function getCurrentUser(): Promise<User | null> {
  try {
    return await AuthService.getMe();
  } catch {
    return null;
  }
}
