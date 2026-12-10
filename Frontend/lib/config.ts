const configuredBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
const defaultBaseUrl = process.env.NODE_ENV === "production"
  ? "https://sentinel-axon.onrender.com"
  : "http://127.0.0.1:8000";

export const API_BASE_URL = (configuredBaseUrl || defaultBaseUrl)
  .replace(/\/+$/, "")
  .replace(/\/v1$/i, "");

export const API_TIMEOUT_MS = 10_000;
