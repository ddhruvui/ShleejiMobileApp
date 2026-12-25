/**
 * API service for the Journal — one page per day (mirrors TaskAtHandFE
 * src/api/journal.ts).
 *
 * Pages are keyed by the user's local day ("YYYY-MM-DD"), not by id. Lines
 * and notes carry inline markers (see utils/journalMarkup.js). A day nothing
 * was written on comes back blank (`_id: null`), and saving a page empty
 * deletes it on the server.
 *
 * Endpoints:
 *   GET    /journal?from&to   – pages with something written, oldest first
 *   GET    /journal/:date     – the day's page (blank if none)
 *   PUT    /journal/:date     – save { habits?, achieved?, notes?, worked?,
 *                               tomorrow?: { name, when } | null, base? };
 *                               `base` = the lists as last seen, so lines
 *                               added since are kept
 *   DELETE /journal/:date     – clear the day's page
 *
 * Habits ticked done are captured server-side (api/tasks.js sends the local
 * `journalDate` with every `done: true`): repeating / "One Step At A Time"
 * tasks land in `habits`. For everything else the nightly cron adds the day's
 * summary to `achieved`, below what is already there.
 * (`capturedTaskIds` on the page keeps anything from being added twice.)
 */

import { apiFetch } from "./client";

/** GET /journal — stored pages in [from, to] (both optional, inclusive) */
export const getRange = (from, to) => {
  const params = [];
  if (from) params.push(`from=${encodeURIComponent(from)}`);
  if (to) params.push(`to=${encodeURIComponent(to)}`);
  return apiFetch(`/journal${params.length ? `?${params.join("&")}` : ""}`);
};

/** GET /journal/:date — the page, or a blank one for an empty day */
export const get = (date) => apiFetch(`/journal/${date}`);

/** PUT /journal/:date — upsert the fields sent; empty → deleted */
export const save = (date, body) =>
  apiFetch(`/journal/${date}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });

/** DELETE /journal/:date — clear the day's page, returns { deleted: date } */
export const remove = (date) => apiFetch(`/journal/${date}`, { method: "DELETE" });
