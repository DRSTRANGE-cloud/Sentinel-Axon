import { API_BASE_URL, API_TIMEOUT_MS } from "./config";

export function apiUrl(path: string): string {
  return `${API_BASE_URL}/${path.replace(/^\/+/, "")}`;
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method?.toUpperCase() ?? "GET";
  const normalizedPath = path.replace(/^\/+/, "");
  const timeoutSignal = AbortSignal.timeout(API_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;
  try {
    const response = await fetch(apiUrl(path), { cache: "no-store", ...init, signal });
    if (!response.ok) {
      const cause = response.status === 401 ? "access key rejected" : response.status === 503 ? "not configured" : response.status >= 500 ? "backend error" : "request failed";
      throw new Error(`${method} /${normalizedPath}: ${cause} (HTTP ${response.status}).`);
    }
    return response;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(`${method} /${normalizedPath}`)) throw error;
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new Error(`${method} /${normalizedPath}: cannot reach the backend (HTTP 504); request timed out after ${API_TIMEOUT_MS / 1000} seconds.`);
    }
    throw new Error(`${method} /${normalizedPath}: cannot reach the backend (HTTP 502).`);
  }
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  try {
    return await response.json() as T;
  } catch {
    throw new Error(`${init.method?.toUpperCase() ?? "GET"} /${path.replace(/^\/+/, "")} returned invalid JSON.`);
  }
}

export async function apiBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  return (await request(path, init)).blob();
}
