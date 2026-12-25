/**
 * What Insights points out: each habit's last days as a strand, which weekday
 * things slip on, and one small change to try.
 * Mirrors TaskAtHandFE's `src/utils/patterns.ts` — change both together.
 */

/** Monday first, the way the week is shown everywhere. */
export const WEEK_FROM_MONDAY = [
  "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun",
];

const FULL_DAY = {
  Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday",
  Fri: "Friday", Sat: "Saturday", Sun: "Sunday",
};
export const fullDay = (day) => FULL_DAY[day];

/** Misses per weekday over all habits, Monday first. */
export function missesByWeekday(habits) {
  return WEEK_FROM_MONDAY.map((day) => ({
    day,
    misses: habits.reduce((sum, h) => sum + (h.missedByDow[day] ?? 0), 0),
  }));
}

/** One miss is a bad day; from two on the same weekday it is a pattern. */
const PATTERN = 2;

/**
 * The one change worth trying: the habit and weekday missed most often, if the
 * habit is under way in a goal and that day has no smaller version yet. Null
 * when nothing slips on a pattern.
 */
export function smallChange(habits, goals) {
  let best = null;
  for (const goal of goals) {
    for (const step of goal.steps) {
      if (step.status === "pending") continue;
      const stat = habits.find(
        (h) =>
          h.taskName.trim().toLowerCase() === step.name.trim().toLowerCase(),
      );
      if (!stat) continue;
      for (const day of WEEK_FROM_MONDAY) {
        const misses = stat.missedByDow[day] ?? 0;
        if (misses < PATTERN || misses <= (best?.misses ?? 0)) continue;
        if (step.smaller?.some((s) => s.day === day)) continue;
        best = {
          goalId: goal._id,
          goalName: goal.name,
          stepName: step.name,
          day,
          misses,
        };
      }
    }
  }
  return best;
}

/** Every smaller day already set, so it can be seen and undone. */
export function smallerDays(goals) {
  return goals.flatMap((goal) =>
    goal.steps.flatMap((step) =>
      (step.smaller ?? []).map((s) => ({
        goalId: goal._id,
        stepName: step.name,
        ...s,
      })),
    ),
  );
}

/** A step with its smaller version for one weekday set, or taken away (null). */
export function withSmaller(step, day, text) {
  const rest = (step.smaller ?? []).filter((s) => s.day !== day);
  return { ...step, smaller: text ? [...rest, { day, text }] : rest };
}

const JS_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The lighter version a habit has on the day `key` falls on, if any. */
export function smallerOn(step, key) {
  if (!step?.smaller?.length) return null;
  const [y, m, d] = key.split("-").map(Number);
  const day = JS_DAYS[new Date(y, m - 1, d).getDay()];
  return step.smaller.find((s) => s.day === day)?.text ?? null;
}

/** The goal and step behind a habit, matched by name as the rest of the app does. */
export function goalOfHabit(goals, habitName) {
  const key = habitName.trim().toLowerCase();
  for (const goal of goals) {
    const step = goal.steps.find((s) => s.name.trim().toLowerCase() === key);
    if (step) return { goal, step };
  }
  return null;
}

/** "Dhun for 10 minutes" kept days over possible days in the window. */
export function keptTotals(habits) {
  return {
    kept: habits.reduce((sum, h) => sum + h.completed, 0),
    possible: habits.reduce((sum, h) => sum + h.scheduled, 0),
  };
}

/** "Improve Health, after breakfast": why a habit is there, and its cue. */
export function habitPurpose(goals, habitName) {
  const found = goalOfHabit(goals, habitName);
  if (!found) return undefined;
  return found.step.cue
    ? `${found.goal.name}, ${found.step.cue}`
    : found.goal.name;
}
