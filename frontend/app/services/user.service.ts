/**
 * User Service
 */

import { apiClient } from "../lib/api";
import { API_ENDPOINTS } from "../lib/constants";
import type { User } from "../lib/auth";

export interface UpdateUserRequest {
  email?: string;
  is_active?: boolean;
}

export interface UserListResponse {
  items: User[];
  total: number;
  limit: number;
  offset: number;
}

export class UserService {
  static async getUsers(limit = 20, offset = 0): Promise<UserListResponse> {
    return apiClient.get<UserListResponse>(
      `${API_ENDPOINTS.USERS.LIST}?limit=${limit}&offset=${offset}`
    );
  }

  static async getUser(id: string): Promise<User> {
    return apiClient.get<User>(API_ENDPOINTS.USERS.GET(id));
  }

  static async updateUser(id: string, data: UpdateUserRequest): Promise<User> {
    return apiClient.patch<User>(API_ENDPOINTS.USERS.UPDATE(id), data);
  }

  static async deleteUser(id: string): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.USERS.DELETE(id));
  }
}
