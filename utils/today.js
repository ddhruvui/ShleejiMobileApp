import { getEcdDateKey } from "./ecd";

/**
 * The Today view's tasks (mirrors web FE `src/utils/today.ts`): open (undone)
 * and due today or earlier — a dated task on or before `today`, or a
 * recurring one whose pattern hits today (`getEcdDateKey` returns today's key
 * for those). Undated and future tasks stay off it. Order is the todo's own
 * (header order, then task order); nothing is re-sorted. `today` is a
 * "YYYY-MM-DD" key (`todayDateKey()`).
 */
export function todayTasks(headers, today) {
  return headers.flatMap((h) =>
    h.tasks.filter((t) => {
      if (t.done) return false;
      const key = getEcdDateKey(t.ecd);
      return key !== null && key <= today;
    }),
  );
}
