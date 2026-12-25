/**
 * API service for Dreams: things to try one day, kept on the Dream Board until
 * one becomes a project. Ordered by a contiguous `priority`, like goals.
 * Mirrors TaskAtHandFE `src/api/dreams.ts`.
 */
import { apiFetch } from "./client";

export const getAll = () => apiFetch("/dreams");

export const create = (name) =>
  apiFetch("/dreams", {
    method: "POST",
    body: JSON.stringify({ name }),
  });

export const update = (id, body) =>
  apiFetch(`/dreams/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });

export const remove = (id) =>
  apiFetch(`/dreams/${id}`, { method: "DELETE" });
