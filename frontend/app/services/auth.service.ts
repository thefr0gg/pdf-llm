/**
 * Auth API Service
 */

import { apiClient } from "../lib/api";
import { API_ENDPOINTS } from "../lib/constants";
import type { User } from "../lib/auth";

export interface LoginRequest {
  matricule: string;
  password: string;
}

export interface RegisterRequest {
  matricule: string;
  password: string;
}

export interface MessageResponse {
  message: string;
}

export interface ChangePasswordRequest {
  old_password: string;
  new_password: string;
}

export interface Session {
  token_id: string;
  device_id: string;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface SessionListResponse {
  items: Session[];
}

export class AuthService {
  static async login(credentials: LoginRequest): Promise<User> {
    return apiClient.post<User>(API_ENDPOINTS.AUTH.LOGIN, credentials);
  }

  static async register(data: RegisterRequest): Promise<User> {
    return apiClient.post<User>(API_ENDPOINTS.AUTH.REGISTER, data);
  }

  static async logout(): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>(API_ENDPOINTS.AUTH.LOGOUT);
  }

  static async getMe(): Promise<User> {
    return apiClient.get<User>(API_ENDPOINTS.AUTH.ME);
  }

  static async refreshToken(): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>(API_ENDPOINTS.AUTH.REFRESH);
  }

  static async changePassword(data: ChangePasswordRequest): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>(API_ENDPOINTS.AUTH.PASSWORD, data);
  }

  static async getSessions(): Promise<SessionListResponse> {
    return apiClient.get<SessionListResponse>(API_ENDPOINTS.AUTH.SESSIONS);
  }

  static async revokeSession(tokenId: string): Promise<MessageResponse> {
    return apiClient.delete<MessageResponse>(`${API_ENDPOINTS.AUTH.SESSIONS}/${tokenId}`);
  }

  static async revokeAllSessions(): Promise<MessageResponse> {
    return apiClient.delete<MessageResponse>(API_ENDPOINTS.AUTH.SESSIONS);
  }
}
