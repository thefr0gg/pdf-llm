const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
const BACKEND_UNAVAILABLE_MESSAGE =
  "Unable to connect to the server. Check that the backend is running and try again.";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function fetchApiResponse(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (cause) {
    if (cause instanceof TypeError) {
      throw new ApiError(BACKEND_UNAVAILABLE_MESSAGE, 0, cause);
    }
    throw cause;
  }
}

async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) return response.json();
  return response.text();
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  console.debug("[API] Request started", { method: options.method || "GET", path });
  const response = await fetchApiResponse(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  console.debug("[API] Response received", { method: options.method || "GET", path, status: response.status });
  if (response.status === 401 && retry && path !== "/api/v1/auth/refresh") {
    const refreshResponse = await fetchApiResponse(`${API_URL}/api/v1/auth/refresh`, {
      method: "POST",
      credentials: "include",
    });
    if (refreshResponse.ok) return request<T>(path, options, false);
  }

  const data = await parseResponse(response);
  if (response.status === 403 && typeof data === "object" && data !== null && "detail" in data && String((data as { detail: unknown }).detail).toLowerCase().includes("inactive")) {
    window.location.href = "/login";
  }
  if (!response.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : "Request failed";
    throw new ApiError(detail, response.status, data);
  }

  return data as T;
}

async function uploadForm<T>(
  path: string,
  form: FormData,
): Promise<T> {
  const response = await fetchApiResponse(`${API_URL}${path}`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  const data = await parseResponse(response);
  if (!response.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : "Upload failed";
    throw new ApiError(detail, response.status, data);
  }
  return data as T;
}

export const apiClient = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  upload: async <T>(path: string, file: File): Promise<T> => {
    const form = new FormData();
    form.append("file", file);
    return uploadForm<T>(path, form);
  },
  uploadFiles: async <T>(path: string, files: File[]): Promise<T> => {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    return uploadForm<T>(path, form);
  },
};
