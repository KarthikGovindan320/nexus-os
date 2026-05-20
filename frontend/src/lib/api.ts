const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// ── MOCK MODE ──────────────────────────────────────────────
// To remove: delete this import, the `mockApiFetch` function,
// and the `isMockMode` check inside `apiFetch`.
// Then delete the entire `src/lib/mock/` directory and the
// NEXT_PUBLIC_MOCK_MODE env variable.
import { isMockMode, handleMockRequest } from "@/lib/mock";

async function mockApiFetch<T>(method: string, path: string, body?: string): Promise<T> {
  const parsed = body ? JSON.parse(body) : undefined;
  try {
    return await handleMockRequest<T>(method, path, parsed);
  } catch (err) {
    const e = err as { status?: number; message?: string };
    throw new ApiError(e.status || 500, e.message || "Mock error");
  }
}
// ── END MOCK MODE ──────────────────────────────────────────

type FetchOptions = RequestInit & {
  params?: Record<string, string>;
};

class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("access_token");
}

function setTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem("access_token", accessToken);
  localStorage.setItem("refresh_token", refreshToken);
}

function clearTokens() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem("refresh_token");
  if (!refreshToken) return null;

  // ── MOCK MODE ──
  if (isMockMode) {
    const data = await mockApiFetch<{ access_token: string; refresh_token: string }>(
      "POST", "/api/v1/auth/refresh", JSON.stringify({ refresh_token: refreshToken }),
    );
    setTokens(data.access_token, data.refresh_token);
    return data.access_token;
  }
  // ── END MOCK MODE ──

  try {
    const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) {
      clearTokens();
      return null;
    }
    const data = await res.json();
    setTokens(data.access_token, data.refresh_token);
    return data.access_token;
  } catch {
    clearTokens();
    return null;
  }
}

async function apiFetch<T = unknown>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
  const { params, headers: customHeaders, ...rest } = options;

  let url = path;
  if (params) {
    const searchParams = new URLSearchParams(params);
    url += `?${searchParams.toString()}`;
  }

  // ── MOCK MODE: short-circuit real fetch ──
  if (isMockMode) {
    return mockApiFetch<T>(rest.method || "GET", url, rest.body as string | undefined);
  }
  // ── END MOCK MODE ──

  const fullUrl = `${API_URL}${url}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...Object.fromEntries(
      Object.entries(customHeaders || {}).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
  };

  const token = getAccessToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res = await fetch(fullUrl, { ...rest, headers });

  if (res.status === 401 && token) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers["Authorization"] = `Bearer ${newToken}`;
      res = await fetch(fullUrl, { ...rest, headers });
    } else {
      clearTokens();
      if (typeof window !== "undefined") {
        window.location.href = "/login";
      }
      throw new ApiError(401, "session expired");
    }
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error || res.statusText);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  get: <T = unknown>(path: string, params?: Record<string, string>) =>
    apiFetch<T>(path, { method: "GET", params }),

  post: <T = unknown>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),

  put: <T = unknown>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "PUT", body: body ? JSON.stringify(body) : undefined }),

  patch: <T = unknown>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "PATCH", body: body ? JSON.stringify(body) : undefined }),

  delete: <T = unknown>(path: string) =>
    apiFetch<T>(path, { method: "DELETE" }),

  upload: async <T = unknown>(path: string, formData: FormData): Promise<T> => {
    if (isMockMode) {
      const file = (formData.get("file") || formData.get("audio")) as File | null;
      const payload = file
        ? { file_name: file.name, file_size: file.size, file_type: file.type }
        : { file_name: "upload.bin", file_size: 0, file_type: "application/octet-stream" };
      return mockApiFetch<T>("POST", path, JSON.stringify(payload));
    }

    const fullUrl = `${API_URL}${path}`;
    const headers: Record<string, string> = {};
    const token = getAccessToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;

    let res = await fetch(fullUrl, { method: "POST", headers, body: formData });

    if (res.status === 401 && token) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        headers["Authorization"] = `Bearer ${newToken}`;
        res = await fetch(fullUrl, { method: "POST", headers, body: formData });
      } else {
        clearTokens();
        throw new ApiError(401, "session expired");
      }
    }

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(res.status, body.error || res.statusText);
    }
    return res.json();
  },

  setTokens,
  clearTokens,
  getAccessToken,
};

export { ApiError };
