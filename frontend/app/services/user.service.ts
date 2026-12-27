/**
 * User Service
 */

import { apiClient } from "../lib/api";
import { API_ENDPOINTS } from "../lib/constants";
import type { User } from "../lib/auth";

export interface CreateUserRequest {
  matricule: string;
  first_name: string;
  family_name: string;
  password: string;
  is_active?: boolean;
  is_admin?: boolean;
  is_reviewer?: boolean;
  restore_deleted?: boolean;
}

export interface UpdateUserRequest {
  matricule?: string;
  first_name?: string;
  family_name?: string;
  is_active?: boolean;
  is_reviewer?: boolean;
  is_admin?: boolean;
  new_password?: string;
}

export interface LLMConfig {
  model_path: string;
  model_name: string;
  max_memory_mb: number;
  ocr_language: string;
  extraction_prompt: string;
  max_pdf_files_per_upload: number;
}

export interface HfTokenResponse {
  hf_token: string;
}

export interface InstalledModelsResponse {
  models: string[];
}

export interface UploadedModelFile {
  filename: string;
  path: string;
  size_bytes: number;
}

export interface UploadedModelsResponse {
  files: UploadedModelFile[];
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
      `${API_ENDPOINTS.USERS.LIST}?limit=${limit}&offset=${offset}`,
    );
  }

  static async getUser(matricule: string): Promise<User> {
    return apiClient.get<User>(API_ENDPOINTS.USERS.GET(matricule));
  }

  static async updateUser(matricule: string, data: UpdateUserRequest): Promise<User> {
    return apiClient.patch<User>(API_ENDPOINTS.USERS.UPDATE(matricule), data);
  }

  static async getLLMConfig(): Promise<LLMConfig> {
    return apiClient.get<LLMConfig>(API_ENDPOINTS.LLM.CONFIG);
  }

  static async updateLLMConfig(data: LLMConfig): Promise<LLMConfig> {
    return apiClient.put<LLMConfig>(API_ENDPOINTS.LLM.CONFIG, data);
  }

  static async getInstalledModels(): Promise<InstalledModelsResponse> {
    return apiClient.get<InstalledModelsResponse>(API_ENDPOINTS.LLM.INSTALLED_MODELS);
  }

  static async uploadModelFiles(files: File[]): Promise<UploadedModelsResponse> {
    return apiClient.uploadFiles<UploadedModelsResponse>(API_ENDPOINTS.LLM.MODEL_FILES, files);
  }

  static async getHfToken(): Promise<HfTokenResponse> {
    return apiClient.get<HfTokenResponse>(API_ENDPOINTS.LLM.HF_TOKEN);
  }

  static async updateHfToken(hf_token: string): Promise<HfTokenResponse> {
    return apiClient.put<HfTokenResponse>(API_ENDPOINTS.LLM.HF_TOKEN, { hf_token });
  }

  static async deleteUser(matricule: string): Promise<void> {
    return apiClient.delete<void>(API_ENDPOINTS.USERS.DELETE(matricule));
  }
}
