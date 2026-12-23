export const TOKEN_KEY = "deepseek_token";
export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export async function parseErrorResponse(response: Response): Promise<ApiError> {
  let message = `请求失败（${response.status}）`;
  try {
    const data = (await response.json()) as { detail?: unknown };
    if (typeof data.detail === "string") {
      message = data.detail;
    } else if (Array.isArray(data.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: unknown };
      if (typeof first?.msg === "string") message = first.msg;
    }
  } catch {
    // Non-JSON error body: keep fallback message.
  }
  return new ApiError(response.status, message);
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, "网络连接失败，请稍后重试");
  }

  if (!response.ok) {
    if (response.status === 401 && token) {
      window.dispatchEvent(new Event("deepseek:unauthorized"));
    }
    throw await parseErrorResponse(response);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
