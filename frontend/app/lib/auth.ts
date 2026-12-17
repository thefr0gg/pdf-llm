import { AuthService } from "~/services/auth.service";
import { ApiError } from "./api";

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
  } catch (cause) {
    if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      return false;
    }
    throw cause;
  }
}

export async function getCurrentUser(): Promise<User | null> {
  try {
    return await AuthService.getMe();
  } catch (cause) {
    if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      return null;
    }
    throw cause;
  }
}
