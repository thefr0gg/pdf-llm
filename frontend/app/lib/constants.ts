const API_V1 = "/api/v1";

export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: `${API_V1}/auth/login`,
    LOGOUT: `${API_V1}/auth/logout`,
    ME: `${API_V1}/auth/me`,
    REFRESH: `${API_V1}/auth/refresh`,
    PASSWORD: `${API_V1}/auth/password`,
    SESSIONS: `${API_V1}/auth/sessions`,
  },
  USERS: {
    LIST: `${API_V1}/users/`,
    CREATE: `${API_V1}/users/`,
    GET: (id: string) => `${API_V1}/users/${id}`,
    UPDATE: (id: string) => `${API_V1}/users/${id}`,
    DELETE: (id: string) => `${API_V1}/users/${id}`,
  },
  LLM: {
    CONFIG: `${API_V1}/llm/config`,
    HF_TOKEN: `${API_V1}/llm/hf-token`,
    INSTALLED_MODELS: `${API_V1}/llm/installed-models`,
    MODEL_FILES: `${API_V1}/llm/model-files`,
  },
  RAG: {
    EXPORT: `${API_V1}/rag/export`,
    IMPORT: `${API_V1}/rag/import`,
    IMPORTED: `${API_V1}/rag/imported`,
  },
  PDFS: {
    LIST: `${API_V1}/pdfs`,
    UPLOAD: `${API_V1}/pdfs`,
    BATCH_UPLOAD: `${API_V1}/pdfs/batch`,
    UPLOAD_LIMIT: `${API_V1}/pdfs/upload-limit`,
    EXTRACTION_PROGRESS_WS: (id: string) => `${API_V1}/pdfs/${id}/extraction-progress/ws`,
    DOWNLOAD: (id: string) => `${API_V1}/pdfs/${id}`,
    DELETE: (id: string) => `${API_V1}/pdfs/${id}`,
    EXTRACT: (id: string) => `${API_V1}/pdfs/${id}/extract`,
    EXTRACTIONS: (id: string) => `${API_V1}/pdfs/${id}/extractions`,
    OVERVIEW: `${API_V1}/pdfs/overview`,
    PAGE_COUNT: (id: string) => `${API_V1}/pdfs/${id}/pages`,
    PAGE_IMAGE: (id: string, page: number) => `${API_V1}/pdfs/${id}/pages/${page}`,
    REVIEW_QUEUE: `${API_V1}/pdfs/review-queue`,
    REVIEW_OVERVIEW: `${API_V1}/pdfs/review-overview`,
    REVIEW: (id: string, extractionId: string) =>
      `${API_V1}/pdfs/${id}/extractions/${extractionId}/review`,
  },
};
