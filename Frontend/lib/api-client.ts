import {
  API_BASE_URL,
  API_READ_MAX_RETRIES,
  API_RETRY_BASE_MS,
  API_RETRY_MAX_MS,
  API_TIMEOUT_MS,
} from "./config";

export type ApiErrorKind = "network" | "timeout" | "unavailable" | "auth" | "client" | "server" | "config";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly retryable: boolean;

  constructor(message: string, kind: ApiErrorKind, status: number, retryable: boolean) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.retryable = retryable;
  }
}

export interface ApiRequestInit extends RequestInit {
  retries?: number;
  onRetry?: (attempt: number, maxAttempts: number, error: ApiError) => void;
}

export type BackendReachability = "online" | "waking" | "offline";

const reachabilityListeners = new Set<(state: BackendReachability) => void>();

export function subscribeBackendReachability(listener: (state: BackendReachability) => void): () => void {
  reachabilityListeners.add(listener);
  return () => {
    reachabilityListeners.delete(listener);
  };
}

function notifyReachability(state: BackendReachability) {
  for (const listener of reachabilityListeners) {
    listener(state);
  }
}

export function apiUrl(path: string): string {
  return `${API_BASE_URL}/${path.replace(/^\/+/, "")}`;
}

export function isRetryableError(error: unknown): boolean {
  return error instanceof ApiError && error.retryable;
}

function classifyHttpError(status: number, code: unknown): { kind: ApiErrorKind; cause: string; retryable: boolean } {
  if (status === 401 || code === "access_key_rejected") {
    return { kind: "auth", cause: "access key rejected", retryable: false };
  }
  if (status === 403) {
    return { kind: "auth", cause: "insufficient permissions", retryable: false };
  }
  if (status === 404) {
    return { kind: "client", cause: "requested resource unavailable", retryable: false };
  }
  if (status === 422) {
    return { kind: "client", cause: "invalid request", retryable: false };
  }
  if (status === 429) {
    return { kind: "client", cause: "rate limited", retryable: false };
  }
  if (status === 503 && code === "not_configured") {
    return { kind: "config", cause: "not configured", retryable: false };
  }
  if (code === "cannot_reach_backend" || status === 504 || status === 503 || (status === 502 && code !== "backend_error")) {
    return { kind: "unavailable", cause: "cannot reach the backend", retryable: true };
  }
  if (status >= 500 || code === "backend_error") {
    return { kind: "server", cause: "backend error", retryable: false };
  }
  return { kind: "client", cause: "request failed", retryable: false };
}

function backoffDelayMs(attempt: number): number {
  const base = Math.min(API_RETRY_MAX_MS, API_RETRY_BASE_MS * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 400);
  return base + jitter;
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function requestOnce(method: string, normalizedPath: string, init: RequestInit): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(API_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;
  try {
    const response = await fetch(apiUrl(normalizedPath), { cache: "no-store", ...init, signal });
    if (!response.ok) {
      let code: unknown;
      try {
        const body = await response.clone().json();
        code = body && typeof body === "object" ? (body as { error?: unknown }).error : undefined;
      } catch {
        code = undefined;
      }
      const { kind, cause, retryable } = classifyHttpError(response.status, code);
      throw new ApiError(`${method} /${normalizedPath}: ${cause} (HTTP ${response.status}).`, kind, response.status, retryable);
    }
    return response;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (init.signal?.aborted) {
      throw error instanceof Error ? error : new DOMException("Aborted", "AbortError");
    }
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new ApiError(
        `${method} /${normalizedPath}: cannot reach the backend (HTTP 504); request timed out after ${API_TIMEOUT_MS / 1000} seconds.`,
        "timeout",
        504,
        true
      );
    }
    throw new ApiError(`${method} /${normalizedPath}: cannot reach the backend (HTTP 502).`, "network", 502, true);
  }
}

async function request(path: string, init: ApiRequestInit = {}): Promise<Response> {
  const method = init.method?.toUpperCase() ?? "GET";
  const normalizedPath = path.replace(/^\/+/, "");
  const isSafeRead = method === "GET" || method === "HEAD";
  const maxRetries = isSafeRead ? (init.retries ?? API_READ_MAX_RETRIES) : 0;

  const { retries: _retries, onRetry, ...fetchInit } = init;
  void _retries;

  let attempt = 0;
  while (true) {
    try {
      const response = await requestOnce(method, normalizedPath, fetchInit);
      notifyReachability("online");
      return response;
    } catch (error) {
      if (fetchInit.signal?.aborted) throw error;
      if (error instanceof ApiError && error.retryable && isSafeRead && attempt < maxRetries) {
        notifyReachability("waking");
        attempt += 1;
        onRetry?.(attempt, maxRetries, error);
        await sleep(backoffDelayMs(attempt - 1), fetchInit.signal);
        continue;
      }
      if (error instanceof ApiError && error.retryable) {
        notifyReachability("offline");
      }
      throw error;
    }
  }
}

export async function apiJson<T>(path: string, init: ApiRequestInit = {}): Promise<T> {
  const response = await request(path, init);
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(`${init.method?.toUpperCase() ?? "GET"} /${path.replace(/^\/+/, "")} returned invalid JSON.`);
  }
}

export async function apiBlob(path: string, init: ApiRequestInit = {}): Promise<Blob> {
  return (await request(path, init)).blob();
}
