/**
 * API service for restarts — the "start fresh" wipe (mirrors web FE
 * `src/api/restart.ts`).
 *
 * A restart empties the history (TaskArchive, ArchiveSummary, Insights,
 * InsightStats) so streaks, rates and reports start over from zero. Tasks,
 * headers, goals, projects and everything else are untouched. The Today view
 * reads the latest restart to show "Restarted from …".
 *
 * Endpoints:
 *   GET  /restart  – the latest restart, or null if there has never been one
 *   POST /restart  – wipe the history ({ confirm: true } required; irreversible)
 */

import { apiFetch } from "./client";

/** GET /restart — the latest restart, or null when the history was never wiped */
export const getLatest = () => apiFetch("/restart");

/** POST /restart — wipes the history and records today as the restart date. Irreversible. */
export const restart = () =>
  apiFetch("/restart", {
    method: "POST",
    body: JSON.stringify({ confirm: true }),
  });
