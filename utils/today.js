import { getEcdDateKey } from "./ecd";

/**
 * The Today view's tasks: open (undone) and due today or earlier — a dated
 * task on or before `today`, or a recurring one whose pattern hits today
 * (`getEcdDateKey` returns today's key for those). Undated and future tasks
 * stay off it. Order is the todo's own (header order, then task order);
 * nothing is re-sorted. `today` is a "YYYY-MM-DD" key (`todayDateKey()`).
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

/** The local "YYYY-MM-DD" day a task was ticked done, or null when undone. */
export function doneDateKey(task) {
  if (!task.done || !task.doneAt) return null;
  const at = new Date(task.doneAt);
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  return `${at.getFullYear()}-${m}-${d}`;
}

/**
 * The other half of Today: everything ticked done today, whatever its date.
 * A project step finished two weeks early is today's work, so it lights a bead
 * today. Oldest tick first, so the list grows downwards as the day goes on. A
 * task finished on an earlier day belongs to that day.
 */
export function doneTodayTasks(headers, today) {
  return headers
    .flatMap((h) => h.tasks.filter((t) => doneDateKey(t) === today))
    .sort((a, b) => a.doneAt.localeCompare(b.doneAt));
}

const JS_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Whether an open task will be waiting on the day `key`: its date has come,
 *  or its pattern falls on that day. */
export function isDueOn(task, key) {
  const { ecd } = task;
  if (!ecd) return false;
  const [y, m, d] = key.split("-").map(Number);
  switch (ecd.type) {
    case "date":
      return !task.done && ecd.value <= key;
    case "day_of_week":
      return (ecd.value).includes(
        JS_DAYS[new Date(y, m - 1, d).getDay()],
      );
    case "day_of_month":
      return ecd.value.includes(d);
    case "day_of_year": {
      const [day, month] = ecd.value.split("/").map(Number);
      return day === d && month === m;
    }
  }
}

/** Names to pick tomorrow's first task from, in the list's own order. */
export function firstTaskChoices(headers, tomorrow, limit = 6) {
  const names = headers
    .flatMap((h) => h.tasks)
    .filter((t) => isDueOn(t, tomorrow))
    .map((t) => t.name);
  return [...new Set(names)].slice(0, limit);
}
