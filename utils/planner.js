/**
 * What is coming, and what does not fit: the next date of a birthday, the
 * month grid behind the calendars, project steps piled onto one day, and work
 * due while on call. All dates are local "YYYY-MM-DD" keys, compared as text
 * and parsed by hand.
 * Mirrors TaskAtHandFE's `src/utils/planner.ts` — change both together.
 */
import { addDaysToDateKey, getEcdDateKey } from "./ecd";
import { daysBetween, formatTime, shiftEndDate, upcomingShifts } from "./oncall";
import { plural } from "./sunrise";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

const parts = (key) => key.split("-").map(Number);
const keyOf = (y, m, d) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** "2026-12-29" → "Dec 29" */
export function shortDate(key) {
  const [, m, d] = parts(key);
  return `${MONTHS[m - 1].slice(0, 3)} ${d}`;
}

/** "2026-12-29" → "Tuesday, December 29" */
export function longDate(key) {
  const [y, m, d] = parts(key);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${MONTHS[m - 1]} ${d}`;
}

/** "Today", "Tomorrow", "In 5 days"; past days read "3 days ago". */
export function daysAway(key, today) {
  const n = daysBetween(today, key);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}

/**
 * The next time a yearly "D/M" date comes round, today included. February 29
 * falls on February 28 in a year without one, as the backend does.
 */
export function nextOccurrence(date, today) {
  const [d, m] = date.split("/").map(Number);
  const [year] = parts(today);
  const inYear = (y) =>
    keyOf(y, m, Math.min(d, new Date(y, m, 0).getDate()));
  const thisYear = inYear(year);
  return thisYear >= today ? thisYear : inYear(year + 1);
}

/** Life events with their next date, soonest first. */
export function soonestFirst(events, today) {
  return events
    .map((e) => ({ ...e, next: nextOccurrence(e.date, today) }))
    .sort((a, b) => a.next.localeCompare(b.next) || a.priority - b.priority);
}

/**
 * The last day a call can still be made: twice-a-month calls run 1st–14th and
 * 15th–month end, monthly ones to month end (backend cron step 8).
 */
export function callDueDate(frequency, today) {
  const [y, m, d] = parts(today);
  if (frequency === "biweekly" && d <= 14) return keyOf(y, m, 14);
  return keyOf(y, m, new Date(y, m, 0).getDate());
}

/** A month's days, Monday first, with nulls padding the first week. */
export function monthGrid(month) {
  const [y, m] = parts(month);
  const pad = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const count = new Date(y, m, 0).getDate();
  return [
    ...Array.from({ length: pad }, () => null),
    ...Array.from({ length: count }, (_, i) => ({
      key: keyOf(y, m, i + 1),
      day: i + 1,
    })),
  ];
}

/** "2026-12" moved by whole months. */
export function shiftMonth(month, by) {
  const [y, m] = parts(month);
  const at = new Date(y, m - 1 + by, 1);
  return keyOf(at.getFullYear(), at.getMonth() + 1, 1).slice(0, 7);
}

/** "December 2026" */
export function monthTitle(month) {
  const [y, m] = parts(month);
  return `${MONTHS[m - 1]} ${y}`;
}

export const tripOn = (vacations, key) =>
  vacations.find((v) => v.startDate <= key && key <= v.endDate);

export const shiftOn = (shifts, key) =>
  shifts.find((s) => s.date <= key && key <= shiftEndDate(s));

/* ── What does not fit ── */

/** More dated steps than this on one day is a pile, not a plan. */
export const PILE_SIZE = 4;

/** Open one-time tasks with a date; repeating ones can't be moved. */
const movable = (header) =>
  header.tasks.filter((t) => !t.done && t.ecd?.type === "date");

/**
 * One step a day ending on `end`, in list order. When there are fewer days
 * than steps, the first ones share today, so nothing is dated in the past.
 */
export function spreadDates(count, end, today) {
  return Array.from({ length: count }, (_, i) => {
    const day = addDaysToDateKey(end, i - count + 1);
    return day < today ? today : day;
  });
}

/** Headers whose tasks belong to the job that the on-call shifts are for. */
export const isWorkHeader = (name) => /\b(work|office|job)\b/i.test(name);

/**
 * Plans that will not survive contact with the calendar, each with one move
 * that fixes it: many steps of a project on one day (worse, during a trip),
 * and work due while on call.
 */
export function planAlerts(headers, vacations, shifts, now, today) {
  const alerts = [];

  for (const header of headers.filter((h) => h.projectId)) {
    const byDate = new Map();
    for (const task of movable(header)) {
      const key = getEcdDateKey(task.ecd);
      if (key > today) byDate.set(key, [...(byDate.get(key) ?? []), task]);
    }
    for (const [date, tasks] of byDate) {
      if (tasks.length <= PILE_SIZE) continue;
      const trip = tripOn(vacations, date);
      const beforeTrip = trip ? addDaysToDateKey(trip.startDate, -1) : date;
      const end = beforeTrip < today ? today : beforeTrip;
      const dates = spreadDates(tasks.length, end, today);
      const moves = tasks
        .map((t, i) => ({ taskId: t._id, headerId: header._id, date: dates[i] }))
        .filter((move) => move.date !== date);
      if (moves.length === 0) continue;
      alerts.push({
        key: `pile-${header._id}-${date}`,
        text: `${tasks.length} steps of ${header.name} all land on ${shortDate(date)}${trip ? `, during ${trip.note || "your time away"}` : ""}.`,
        button: "Spread them out",
        done: `Spread out, done by ${shortDate(end)}`,
        moves,
        vacationMove: Boolean(trip),
      });
    }
  }

  for (const shift of upcomingShifts(shifts, now)) {
    // Work due on the days covered; a day before the shift is where it fits
    const before = addDaysToDateKey(shift.date, -1);
    if (before < today) continue;
    const clash = headers
      .filter((h) => isWorkHeader(h.name))
      .flatMap((h) => movable(h).map((task) => ({ task, headerId: h._id })))
      .filter(({ task }) => {
        const key = getEcdDateKey(task.ecd);
        return shift.date <= key && key <= shiftEndDate(shift);
      });
    if (clash.length < 2) continue;
    const days = [...new Set(clash.map(({ task }) => getEcdDateKey(task.ecd)))];
    const when =
      days.length === 1
        ? `due ${shortDate(days[0])}, when you are on call`
        : `due while you are on call from ${shortDate(shift.date)}`;
    // Two shifts can touch the same day: say it once
    if (
      alerts.some((a) =>
        a.moves.some((m) => m.taskId === clash[0].task._id && !a.vacationMove),
      )
    )
      continue;
    alerts.push({
      key: `oncall-${shift._id}`,
      text: `${plural(clash.length, "work task")} ${when}.`,
      button: `Move to ${shortDate(before)}`,
      done: `Moved to ${shortDate(before)}`,
      moves: clash.map(({ task, headerId }) => ({
        taskId: task._id,
        headerId,
        date: before,
      })),
      vacationMove: false,
    });
  }
  return alerts;
}

/** Today's "Coming up": the next shift, family date, trip and plan problem. */
export function comingUp(
  {
    shifts,
    lifeEvents,
    vacations,
    alerts,
  },
  now,
  today,
) {
  const items = [];
  const shift = upcomingShifts(shifts, now)[0];
  if (shift) {
    const n = daysBetween(today, shift.date);
    const when =
      n < 0 ? "now" : n === 0 ? "today" : n === 1 ? "tomorrow" : shortDate(shift.date);
    items.push({
      key: "shift",
      name: `On call ${when}${n >= 0 ? ` at ${formatTime(shift.start)}` : ""}`,
      detail: `${shift.type === "primary" ? "Primary" : "Secondary"}, until ${shortDate(shiftEndDate(shift))} at ${formatTime(shift.end)}`,
      page: "away",
    });
  }
  const event = soonestFirst(lifeEvents, today)[0];
  if (event) {
    items.push({
      key: "event",
      name: event.name,
      detail: `${daysAway(event.next, today)}, ${longDate(event.next)}`,
      page: "people",
    });
  }
  const trip = vacations
    .filter((v) => v.startDate > today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  if (trip) {
    items.push({
      key: "trip",
      name: trip.note || "Time away",
      detail: `${daysAway(trip.startDate, today)}, ${shortDate(trip.startDate)} to ${shortDate(trip.endDate)}`,
      page: "away",
    });
  }
  if (alerts[0]) {
    items.push({
      key: "alert",
      name: alerts[0].text,
      detail: "Fix it in Tasks",
      page: "tasks",
    });
  }
  return items;
}
