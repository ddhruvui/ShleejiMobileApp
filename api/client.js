/**
 * Base HTTP client for the TaskAtHand API.
 * The base URL is chosen by the bundle (dev server -> local test backend,
 * published bundle -> production); see ./config.js. Never hardcode it here.
 */

import { BASE_URL } from "./config";

export async function apiFetch(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });

  const data = await res.json();

  if (data && typeof data === "object" && "error" in data) {
    throw new Error(data.error || `API error ${res.status}`);
  }

  if (!res.ok) {
    throw new Error(`API error ${res.status}: ${res.statusText}`);
  }

  return data;
}
