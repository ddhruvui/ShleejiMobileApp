/**
 * API service for reminder settings. The phone app sends the reminders; the
 * switches and times are shared, so either app can change them.
 * Mirrors TaskAtHandFE `src/api/reminders.ts`.
 */
import { apiFetch } from "./client";

export const get = () =>
  apiFetch("/reminders");

/** PUT /reminders — changes only what is sent */
export const update = (body) =>
  apiFetch("/reminders", {
    method: "PUT",
    body: JSON.stringify(body),
  });
