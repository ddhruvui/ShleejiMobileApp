/**
 * What makes Today feel like progress: live streaks, the next streak target,
 * and the "Habits this week" strip. The sunrise itself is in `sunrise.js`.
 *
 * Everything is derived from data the app already loads — the open and done
 * tasks, and the habit streaks from GET /insights/stats. Mirrors
 * TaskAtHandFE's `src/utils/progress.ts` — change both together.
 */
import { addDaysToDateKey } from "./ecd";

/** The streaks worth marking. After the last one, every further 108 counts. */
export const MILESTONES = [3, 7, 14, 21, 30, 66, 108];
const LAST_MILESTONE = 108;

/** True when a streak of exactly `n` days is a milestone. */
export function isMilestone(n) {
  if (n > LAST_MILESTONE) return n % LAST_MILESTONE === 0;
  return MILESTONES.includes(n);
}

/** The next milestone after a streak of `n` days. */
export function nextMilestone(n) {
  return (
    MILESTONES.find((m) => m > n) ??
    (Math.floor(n / LAST_MILESTONE) + 1) * LAST_MILESTONE
  );
}

/** "3 days to 7", or "7-day milestone reached" on the day itself. */
export function nextTargetLabel(n) {
  if (n <= 0) return "Start a new streak today";
  if (isMilestone(n)) return `${n}-day milestone reached`;
  const target = nextMilestone(n);
  const left = target - n;
  return `${left} ${left === 1 ? "day" : "days"} to ${target}`;
}

/**
 * The streak as it stands right now. The archive only scores a day at the
 * following midnight, so a habit ticked today is one ahead of the archived
 * count — unless the archive already holds today (a manual cron run).
 */
export function liveStreak(streak, doneToday, today) {
  const scored = streak.results?.some((r) => r.dueDate === today) ?? false;
  return streak.current + (doneToday && !scored ? 1 : 0);
}

/**
 * The same habit with its open missed day covered — what the server returns
 * once the make-up is recorded. Shown at once, so the streak never flashes "1"
 * between the tick and the make-up.
 */
export function withMakeUp(streak) {
  const makeUp = streak.makeUp;
  if (!makeUp) return streak;
  return {
    ...streak,
    current: makeUp.restores,
    longest: Math.max(streak.longest, makeUp.restores),
    makeUp: null,
    results: streak.results?.map((r) =>
      r.dueDate === makeUp.dueDate ? { ...r, madeUp: true } : r,
    ),
  };
}

/** Every day ever kept, with today's tick counted the way `liveStreak` does. */
export function liveBeads(streak, doneToday, today) {
  const scored = streak?.results?.some((r) => r.dueDate === today) ?? false;
  return (streak?.beads ?? 0) + (doneToday && !scored ? 1 : 0);
}

const DAY_NAMES = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
];

/**
 * Monday to Sunday of the week holding `today`, each with how many habits were
 * kept. Past days come from the archive; a made-up day counts as kept, and a
 * vacation day that was not done is not counted at all. Today is live, from
 * `todayHabits`. Null when there is no habit to show a week for.
 */
export function habitWeek(streaks, todayHabits, today) {
  if (!streaks) return null;
  const habits = Object.values(streaks);
  const scored = habits.some((h) => h.results?.length);
  if (!scored && todayHabits.total === 0) return null;

  const [y, m, d] = today.split("-").map(Number);
  const todayIndex = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday = 0

  return DAY_NAMES.map((name, i) => {
    const key = addDaysToDateKey(today, i - todayIndex);
    const base = { key, letter: name[0] };
    if (i > todayIndex) {
      return {
        ...base,
        state: "future",
        done: 0,
        total: 0,
        label: `${name}, still to come`,
      };
    }
    let { done, total } = todayHabits;
    if (i < todayIndex) {
      const results = habits
        .flatMap((h) => h.results ?? [])
        .filter((r) => r.dueDate === key && (r.completed || !r.vacation));
      total = results.length;
      done = results.filter((r) => r.completed || r.madeUp).length;
    }
    const dayName = i === todayIndex ? "Today" : name;
    return {
      ...base,
      state: total === 0 ? "empty" : done === total ? "full" : "part",
      done,
      total,
      label:
        total === 0
          ? `${dayName}, no habits counted`
          : `${dayName}, ${done} of ${total} habits kept`,
    };
  });
}

/**
 * Today's rows while a ticked one lingers: a ticked task has already left
 * `open`, but its row stays where it was for a moment, checked and with its
 * new streak, before it moves to "Done today".
 */
export function withSettling(open, settling) {
  const ids = new Set(settling.map((s) => s.task._id));
  const rows = open.filter((t) => !ids.has(t._id));
  for (const { task, index } of [...settling].sort((a, b) => a.index - b.index)) {
    rows.splice(Math.min(index, rows.length), 0, task);
  }
  return rows;
}
