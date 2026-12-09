/**
 * User Service
 */

import { apiClient } from "../lib/api";
import { API_ENDPOINTS } from "../lib/constants";
import type { User } from "../lib/auth";

export interface CreateUserRequest {
  matricule: string;
  password: string;
  is_active?: boolean;
  is_admin?: boolean;
}

export interface UpdateUserRequest {
  matricule?: string;
  is_active?: boolean;
}

export interface UserListResponse {
  items: User[];
  total: number;
  limit: number;
  offset: number;
}

export class UserService {
  static async createUser(data: CreateUserRequest): Promise<User> {
    return apiClient.post<User>(API_ENDPOINTS.USERS.CREATE, data);
  }

  static async getUsers(limit = 20, offset = 0): Promise<UserListResponse> {
    return apiClient.get<UserListResponse>(
      `${API_ENDPOINTS.USERS.LIST}?limit=${limit}&offset=${offset}`
    );
  }

  static async getUser(matricule: string): Promise<User> {
    return apiClient.get<User>(API_ENDPOINTS.USERS.GET(matricule));
  }

  static async updateUser(matricule: string, data: UpdateUserRequest): Promise<User> {
    return apiClient.patch<User>(API_ENDPOINTS.USERS.UPDATE(matricule), data);
  }

  static async deleteUser(matricule: string): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.USERS.DELETE(matricule));
  }
}
