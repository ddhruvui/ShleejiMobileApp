/**
 * Keeps goals in sync with the "One Step At A Time" todo header.
 *
 * A goal step is under progress exactly while its daily task lives under
 * that header. Starting a step creates the task on the weekdays the step is
 * set to (`days`); pausing removes it. When the task (or the whole header) is
 * deleted from the todo instead, these helpers flip the matching steps back
 * to pending so the two views agree.
 *
 * Mirrors TaskAtHandFE's src/utils/goalSync.ts.
 */

import * as goalsApi from "../api/goals";
import * as insightsApi from "../api/insights";

/** Todo header that holds the habits currently under progress. */
export const ONE_STEP_HEADER = "One Step At A Time";

/**
 * Canonical week order. The backend stores a step's `days` sorted into it, so
 * building the ECD in the same order keeps the goal row and the todo card
 * showing the identical day list.
 */
export const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Case-insensitive check for the "One Step At A Time" header. */
export function isOneStepHeaderName(name) {
  return name.trim().toLowerCase() === ONE_STEP_HEADER.toLowerCase();
}

/**
 * The weekdays a step's habit runs on, in week order. A step saved before
 * `days` existed carries none, and back then every started step became a
 * seven-day task — so an absent list means the whole week, not "no days".
 */
export function stepDays(step) {
  if (!step.days || step.days.length === 0) return [...WEEK_DAYS];
  return WEEK_DAYS.filter((day) => step.days.includes(day));
}

/** The recurring ECD a started step's daily task carries. */
export function daysToEcd(days) {
  return {
    type: "day_of_week",
    value: WEEK_DAYS.filter((d) => days.includes(d)),
  };
}

/**
 * Badge text for a step's schedule: the full week collapses to "Daily",
 * anything narrower lists the days it is actually expected on — which is also
 * the set its streak is counted over.
 */
export function daysLabel(days) {
  return days.length === WEEK_DAYS.length ? "Daily" : days.join(", ");
}

/**
 * Habit streaks for everything under "One Step At A Time", from the same
 * archive stats the Insights view reads, keyed by lower-cased task name. The
 * archive only records a result on days the task's ECD covers, so a streak
 * counts scheduled days: a Mon/Wed/Fri habit survives an untouched Tuesday.
 *
 * Habits are keyed by name — the same case-insensitive link the rest of the
 * goal↔todo sync uses — so the Goals view and the todo look the same streak
 * up from either side. Returns null on failure: streaks are decoration on
 * both views, never a reason to show an error.
 */
/**
 * The weekday a make-up covers, for menu and dialog copy ("Mon"). Parsed
 * component-wise: `new Date("YYYY-MM-DD")` would shift a day west of UTC.
 */
export function makeUpDayLabel(dueDate) {
  const [y, m, d] = dueDate.split("-").map(Number);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][
    new Date(y, m - 1, d).getDay()
  ];
}

/**
 * How a make-up question names the missed day (mirrors web FE): "yesterday"
 * when it was — which for a daily habit it always is — else its weekday.
 * `now` is the local date to measure from (tests pin it).
 */
export function makeUpDayPhrase(dueDate, now = new Date()) {
  const [y, m, d] = dueDate.split("-").map(Number);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return yesterday.getFullYear() === y &&
    yesterday.getMonth() === m - 1 &&
    yesterday.getDate() === d
    ? "yesterday"
    : makeUpDayLabel(dueDate);
}

export async function fetchOneStepStreaks() {
  try {
    const stats = await insightsApi.getStats();
    const map = {};
    for (const habit of stats.habits) {
      if (!habit.headerName || !isOneStepHeaderName(habit.headerName)) continue;
      map[habit.taskName.trim().toLowerCase()] = {
        current: habit.currentStreak,
        longest: habit.longestStreak,
        // { dueDate, restores } while the latest missed day can still be
        // covered (POST /tasks/:id/makeup); null otherwise or on an older
        // backend. The todo card offers the make-up only when it is set.
        makeUp: habit.makeUp ?? null,
        // The last 28 scheduled days, oldest first — Today's week strip
        // reads them
        results: habit.recentResults ?? [],
        // Every day ever kept, up to yesterday; nothing takes one away
        beads: habit.beads,
      };
    }
    // Beads outlive the stats window: a habit resting for months keeps its own
    for (const total of stats.habitTotals ?? []) {
      const key = total.taskName.trim().toLowerCase();
      map[key] = {
        ...(map[key] ?? { current: 0, longest: total.bestStreak }),
        beads: total.beads,
      };
    }
    return map;
  } catch {
    return null;
  }
}

/** A habit's entry in a streak map, looked up the way the map is keyed. */
export function streakFor(streaks, name) {
  return streaks ? streaks[name.trim().toLowerCase()] : undefined;
}

function asPending(step) {
  return { ...step, status: "pending" };
}

/**
 * After a daily task was deleted from the "One Step At A Time" header,
 * move every started step with that name (any goal) back to pending.
 */
export async function pauseStepsMatchingTask(taskName) {
  const key = taskName.trim().toLowerCase();
  const goals = await goalsApi.getAll();
  for (const goal of goals) {
    let changed = false;
    const steps = goal.steps.map((step) => {
      if (step.status !== "pending" && step.name.trim().toLowerCase() === key) {
        changed = true;
        return asPending(step);
      }
      return step;
    });
    if (changed) await goalsApi.update(goal._id, { steps });
  }
}

/**
 * After the "One Step At A Time" header itself was deleted (taking all
 * daily tasks with it), move every started step in every goal back to
 * pending.
 */
export async function pauseAllStartedSteps() {
  const goals = await goalsApi.getAll();
  for (const goal of goals) {
    if (goal.steps.some((step) => step.status !== "pending")) {
      await goalsApi.update(goal._id, { steps: goal.steps.map(asPending) });
    }
  }
}
