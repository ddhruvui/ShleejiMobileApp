/**
 * API service for a fresh start (mirrors web FE `src/api/restart.ts`).
 *
 * It records a date from which current streaks count again. Nothing is
 * deleted: beads, best streaks, counts, finished work and reports all stay.
 * Today reads the latest one to show "Restarted from …".
 *
 * Endpoints:
 *   GET  /restart  – the latest restart, or null if there has never been one
 *   POST /restart  – start fresh from today ({ confirm: true } required)
 */

import { apiFetch } from "./client";

/** GET /restart — the latest restart, or null when there has never been one */
export const getLatest = () => apiFetch("/restart");

/** POST /restart — current streaks begin again from today; deletes nothing */
export const restart = () =>
  apiFetch("/restart", {
    method: "POST",
    body: JSON.stringify({ confirm: true }),
  });
