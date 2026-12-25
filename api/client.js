/**
 * Base HTTP client for the TaskAtHand API.
 * The base URL is chosen by the bundle (dev server -> local test backend,
 * published bundle -> production); see ./config.js. Never hardcode it here.
 */

import { BASE_URL } from "./config";

/** An error carrying the HTTP status, for the few callers that need it. */
function failure(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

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
    throw failure(data.error || `API error ${res.status}`, res.status);
  }

  if (!res.ok) {
    throw failure(`API error ${res.status}: ${res.statusText}`, res.status);
  }

  return data;
}
