/**
 * API service: numbers typed in from the program that
 * does the counting. `minutes` is 10 for the average, null for a day's total.
 *
 *   GET    /counts      – every count, oldest day first
 *   POST   /counts      – save one
 *   PUT    /counts/:id  – correct one
 *   DELETE /counts/:id  – delete one
 *
 * Nothing else removes a count: not a fresh start, not the nightly job.
 * Mirrors TaskAtHandFE `src/api/counts.ts`.
 */
import { apiFetch } from "./client";

export const getAll = () => apiFetch("/counts");

export const create = (body) =>
  apiFetch("/counts", { method: "POST", body: JSON.stringify(body) });

export const update = (id, body) =>
  apiFetch(`/counts/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });

export const remove = (id) =>
  apiFetch(`/counts/${id}`, { method: "DELETE" });
