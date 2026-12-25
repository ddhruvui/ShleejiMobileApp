/**
 * API functions for archive stats, AI insight reports and the day summary.
 * Endpoints: GET /insights/stats, GET /insights/latest, POST /insights/generate,
 * GET /insights/journal, POST /insights/journal, GET /insights/alltime,
 * GET /insights/history
 */

import { apiFetch } from "./client";

export async function getStats(days = 28) {
  return apiFetch(`/insights/stats?days=${days}`);
}

/** Everything ever done, month by month. */
export async function getAllTime() {
  return apiFetch("/insights/alltime");
}

/** Every kept coach report, newest first. */
export async function getHistory(limit = 60) {
  return apiFetch(`/insights/history?limit=${limit}`);
}

export async function getLatest() {
  return apiFetch("/insights/latest");
}

export async function generate(days) {
  return apiFetch("/insights/generate", {
    method: "POST",
    body: JSON.stringify(days ? { days } : {}),
  });
}

/**
 * What got done on `date` (the phone's local day), grouped by header/project,
 * with the stored AI summary if any. Never calls the model.
 */
export async function getJournal(date, timeZone) {
  return apiFetch(
    `/insights/journal?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(timeZone)}`,
  );
}

/** Write (or rewrite) the day's plain-language summary with AI. Slow. */
export async function generateJournal(date, timeZone) {
  return apiFetch("/insights/journal", {
    method: "POST",
    body: JSON.stringify({ date, tz: timeZone }),
  });
}
