/**
 * API service for Tasks collection.
 *
 * Endpoints:
 *   GET    /tasks?headerId=:id  – get all tasks for a header
 *   POST   /tasks               – create new task
 *   PUT    /tasks/:id           – update task
 *   DELETE /tasks/:id           – delete task
 *   POST   /tasks/:id/makeup    – make up a habit's latest missed day
 */

import { apiFetch } from "./client";

/** GET /tasks?headerId=:id — returns all tasks for a header sorted by priority ASC */
export const getAll = (headerId) => apiFetch(`/tasks?headerId=${headerId}`);

/** POST /tasks — creates a new task, priority auto-assigned */
export const create = (body) =>
  apiFetch("/tasks", {
    method: "POST",
    body: JSON.stringify(body),
  });

/**
 * PUT /tasks/:id — updates a task.
 * When the `ecd` change is a postpone (a one-time date pushed later), include an
 * optional `reason` in the body: the backend stores it on the `task_rescheduled`
 * event so the AI insights can tell a reason-less postpone (procrastination)
 * from a valid deferral. It is ignored otherwise and never stored on the task.
 */
export const update = (id, body) =>
  apiFetch(`/tasks/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });

/**
 * POST /tasks/:id/makeup — covers a habit's latest missed day so its streak
 * survives. Returns the stored `habit_makeup` event plus `restores` (the
 * streak it brought back). The server owns every rule (only the latest day,
 * never a vacation day, never two misses in a row) and answers 400 with the
 * reason otherwise.
 */
export const makeUp = (id) =>
  apiFetch(`/tasks/${id}/makeup`, { method: "POST" });

/**
 * DELETE /tasks/:id — deletes a task.
 * When deleting an *undone* task, pass `reason`: the backend archives it as a
 * `task_deleted` event so the AI insights can analyze why tasks are abandoned.
 * Pass `noLongerRequired` instead for a valid delete — nothing is archived.
 */
export const remove = (id, reason, noLongerRequired) =>
  apiFetch(`/tasks/${id}`, {
    method: "DELETE",
    ...(noLongerRequired
      ? { body: JSON.stringify({ noLongerRequired: true }) }
      : reason !== undefined
        ? { body: JSON.stringify({ reason }) }
        : {}),
  });
