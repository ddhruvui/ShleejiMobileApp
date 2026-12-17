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
 *   PUT    /journal/:date     – save { habits?, shortTasks?, longTasks?, notes? }
 *   POST   /journal/:date/sort – file a captured done task { taskId, to }
 *   DELETE /journal/:date     – clear the day's page
 *
 * Tasks ticked done are captured server-side (api/tasks.js sends the local
 * `journalDate` with every `done: true`): repeating / "One Step At A Time"
 * tasks land in `habits`, everything else waits in `unsorted: [{ taskId, text }]`
 * until filed with `sort`.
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

/**
 * POST /journal/:date/sort — file a captured done task waiting in `unsorted`
 * as a short or long task (`to: "shortTasks" | "longTasks"`) or drop it
 * (`to: "skip"`). Returns the page after the move (blank page, `_id: null`, if
 * it ended up empty); 404 when that task isn't waiting on the page.
 */
export const sort = (date, taskId, to) =>
  apiFetch(`/journal/${date}/sort`, {
    method: "POST",
    body: JSON.stringify({ taskId, to }),
  });

/**
 * POST /journal/:date/summary — have the AI summarise every done task waiting
 * in `unsorted`, grouped by header/project, in a few plain-language lines.
 * The server appends them to `shortTasks` (an underlined `__Header__:` line,
 * then its sentences) and takes the summarised tasks out of the tray.
 * Returns `{ page, lines }`. Rejects when nothing is waiting (400) or the
 * model is unavailable (503) — the page is unchanged in both cases. Slow:
 * 45 s–2 min as a rule, ~3.5 min at worst.
 */
export const summarise = (date) => apiFetch(`/journal/${date}/summary`, { method: "POST" });

/** DELETE /journal/:date — clear the day's page, returns { deleted: date } */
export const remove = (date) => apiFetch(`/journal/${date}`, { method: "DELETE" });
