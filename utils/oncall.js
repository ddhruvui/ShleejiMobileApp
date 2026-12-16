/**
 * On-call shift helpers — a mirror of TaskAtHandFE's `src/utils/oncall.ts`.
 * Keep the two in step.
 *
 * Everything here works in the **local** timezone: shifts are wall-clock
 * times, and "has it ended" / "is it on now" must follow the user's own clock.
 * Date keys are parsed by component, never via `new Date("YYYY-MM-DD")`.
 */

import { addDaysToDateKey } from "./ecd";

export const MINUTES_PER_DAY = 24 * 60;


const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "HH:mm" (00:00–23:59) → minutes since midnight, or null. */
export function startMinutes(value) {
  const match = TIME_PATTERN.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Like `startMinutes`, plus "24:00" (1440). */
export function endMinutes(value) {
  return value === "24:00" ? MINUTES_PER_DAY : startMinutes(value);
}

/** Whole days from one "YYYY-MM-DD" key to another (timezone safe). */
export function daysBetween(from, to) {
  const utc = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / 86400000);
}

/**
 * Shift length in minutes; 0 when it is not a shift. With `date` and
 * `endDate` it runs across the days between them (and must end after it
 * starts); without an `endDate` an end at or before the start wraps past
 * midnight. Mirrors the backend's `shiftMinutes`.
 */
export function shiftMinutes(shift) {
  const start = startMinutes(shift.start);
  const end = endMinutes(shift.end);
  if (start === null || end === null) return 0;
  if (shift.endDate && shift.date) {
    const days = daysBetween(shift.date, shift.endDate);
    return Math.max(0, days * MINUTES_PER_DAY + end - start);
  }
  if (start === end) return 0;
  return end > start ? end - start : end + MINUTES_PER_DAY - start;
}

/**
 * The "YYYY-MM-DD" day a shift ends on: its `endDate`, or for a shift stored
 * without one, `date` (the next day when it runs past midnight).
 */
export function shiftEndDate(shift) {
  if (shift.endDate) return shift.endDate;
  const start = startMinutes(shift.start);
  const end = endMinutes(shift.end);
  return start !== null && end !== null && end <= start
    ? addDaysToDateKey(shift.date, 1)
    : shift.date;
}

/** How many days after its start day a shift ends ("+1", "+3"); a "24:00" end
    is still its own day. */
export function extraDays(shift) {
  const start = startMinutes(shift.start) ?? 0;
  const minutes = shiftMinutes(shift);
  if (minutes === 0) return 0;
  return Math.floor((start + minutes - 1) / MINUTES_PER_DAY);
}

/** Whether the shift runs into a later calendar day. */
export function isOvernight(shift) {
  return extraDays(shift) > 0;
}

/**
 * The last day of the date range the add/edit sheet shows for a shift. An
 * overnight shift (ending the next morning, before its start time) reads as
 * one day — its times already say it runs past midnight.
 */
export function rangeEndOf(shift) {
  const endDay = shiftEndDate(shift);
  const start = startMinutes(shift.start);
  const end = endMinutes(shift.end);
  if (
    endDay === addDaysToDateKey(shift.date, 1) &&
    start !== null &&
    end !== null &&
    end < start
  ) {
    return shift.date;
  }
  return endDay;
}

/**
 * The `endDate` to store for a date range picked in the sheet: the range's
 * last day, except that a one-day range whose end time comes before its start
 * time is an overnight shift ending the next morning.
 */
export function endDateFor(date, rangeEnd, start, end) {
  if (rangeEnd > date) return rangeEnd;
  const s = startMinutes(start);
  const e = endMinutes(end);
  return s !== null && e !== null && e < s ? addDaysToDateKey(date, 1) : date;
}

/**
 * Where a copy of a shift starts in the add sheet: the day after the copied
 * shift's date range, keeping its length in days — a one-day shift moves to
 * the next day, a Fri–Sun one to Mon–Wed.
 */
export function copyRange(shift) {
  const last = rangeEndOf(shift);
  const span = daysBetween(shift.date, last);
  const date = addDaysToDateKey(last, 1);
  return { date, rangeEnd: addDaysToDateKey(date, span) };
}

/** The local Date a shift starts. */
export function shiftStart(shift) {
  const [y, m, d] = shift.date.split("-").map(Number);
  return new Date(y, m - 1, d, 0, startMinutes(shift.start) ?? 0);
}

/** The local Date a shift ends. */
export function shiftEnd(shift) {
  const start = shiftStart(shift);
  return new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
    start.getHours(),
    start.getMinutes() + shiftMinutes(shift),
  );
}

export const isEnded = (shift, now) =>
  shiftEnd(shift) <= now;

export const isActive = (shift, now) =>
  shiftStart(shift) <= now && now < shiftEnd(shift);

/** Shifts that have not ended yet, in start order. */
export function upcomingShifts(shifts, now) {
  return shifts
    .filter((s) => !isEnded(s, now))
    .sort((a, b) => shiftStart(a).getTime() - shiftStart(b).getTime());
}

/** The shift running right now (primary wins a tie), or null. */
export function activeShift(shifts, now) {
  const running = shifts.filter((s) => isActive(s, now));
  return running.find((s) => s.type === "primary") ?? running[0] ?? null;
}

/** 780 → "13h", 510 → "8h 30m", 45 → "45m". */
export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * When a running shift ends, as the "on call now" banner words it: just the
 * time ("22:00", "midnight") when that is today, else the day too
 * ("Tomorrow 06:00", "Mon 12/21 09:00").
 */
export function untilLabel(shift, now) {
  const end = shiftEnd(shift);
  const lastMinute = new Date(end.getTime() - 60000);
  if (dateKeyOf(lastMinute) === dateKeyOf(now)) {
    return shift.end === "24:00" || shift.end === "00:00"
      ? "midnight"
      : formatTime(shift.end);
  }
  return formatMoment(end, now);
}

/** Minutes from `now` until a shift ends (floored at 0). */
export function minutesLeft(shift, now) {
  return Math.max(
    0,
    Math.floor((shiftEnd(shift).getTime() - now.getTime()) / 60000),
  );
}

const pad = (n) => String(n).padStart(2, "0");

/** Minutes since midnight → "HH:mm" (1440 → "24:00"). */
export function toTime(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** A Date → its local "YYYY-MM-DD" key. */
export function dateKeyOf(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * An "HH:mm" time on the 12-hour clock the app shows: "22:00" → "10 PM",
 * "09:30" → "9:30 AM", "12:00" → "12 PM", and both "00:00" and "24:00"
 * (midnight) → "12 AM". Shifts are still stored as "HH:mm".
 */
export function formatTime(value) {
  const minutes = endMinutes(value);
  if (minutes === null) return value;
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const period = h24 < 12 ? "AM" : "PM";
  return m === 0 ? `${h12} ${period}` : `${h12}:${pad(m)} ${period}`;
}

/** Hours, minutes and an optional am/pm as typed → minutes since midnight. */
function clockMinutes(hours, minutes, period, isEnd) {
  if (minutes > 59) return null;
  if (period) {
    if (hours < 1 || hours > 12) return null;
    const pm = period.toLowerCase().startsWith("p");
    return ((hours % 12) + (pm ? 12 : 0)) * 60 + minutes;
  }
  if (hours === 24 && minutes === 0 && isEnd) return MINUTES_PER_DAY;
  return hours > 23 ? null : hours * 60 + minutes;
}

const TIME_INPUT = /^(\d{1,2})(?::(\d{2}))?\s*(am?|pm?|a\.m\.|p\.m\.)?$/i;

/**
 * A time typed in the form → "HH:mm", or null when it can't be read. Takes
 * the 12-hour clock ("10 PM", "9:30am", "10p") and, for anyone used to it,
 * the 24-hour one ("22:00", "9"). "12 AM" is midnight ("00:00"); an end of
 * "24:00" stays "24:00".
 */
export function parseTimeInput(text, isEnd = false) {
  const match = TIME_INPUT.exec(text.trim());
  if (!match) return null;
  const [, h, m = "0", period] = match;
  const minutes = clockMinutes(Number(h), Number(m), period, isEnd);
  return minutes === null ? null : toTime(minutes);
}

const QUICK_PATTERN =
  /^(\d{1,2})\/(\d{1,2})(?:\s*-\s*(\d{1,2})\/(\d{1,2}))?\s+(\d{1,2})(?::(\d{2}))?(am?|pm?)?\s*-\s*(\d{1,2})(?::(\d{2}))?(am?|pm?)?(?:\s+(p|primary|s|sec|secondary))?$/i;

/** The first M/D on or after a "YYYY-MM-DD" key, or null for e.g. 2/30. */
function nextOccurrence(month, day, from) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let year = Number(from.slice(0, 4));
  for (let i = 0; i < 2; i++, year++) {
    const candidate = new Date(year, month - 1, day);
    if (candidate.getMonth() !== month - 1) return null;
    if (dateKeyOf(candidate) >= from) return dateKeyOf(candidate);
  }
  return null;
}

/**
 * Parse the quick-add shorthand: "11/16 10am-10pm", "11/16 9-22" (24-hour),
 * "11/12 22:30-6", "11/16 9-22 s",
 * or a multi-day shift "12/18-12/21 18-9" (Fri 18:00 → Mon 09:00).
 *
 * Month/day with no year picks the next occurrence on or after yesterday
 * (yesterday so an overnight shift that started then can still be logged); a
 * range's second day is the next occurrence on or after the first. Hours are
 * 0–24 on the 24-hour clock ("24" is only an end), or 1–12 with an attached
 * "am"/"pm" ("a"/"p"). A trailing `s`/`sec`/`secondary` makes it
 * secondary; anything else is primary.
 *
 * @returns { date, rangeEnd, start, end, type } — `rangeEnd` is the last day
 *   typed (else `date`) — or null when the text doesn't parse or it never runs
 */
export function parseQuickAdd(text, now) {
  const match = QUICK_PATTERN.exec(text.trim());
  if (!match) return null;
  const [, mo, d, mo2, d2, sh, sm = "0", sp, eh, em = "0", ep, kind] = match;
  const startMin = clockMinutes(Number(sh), Number(sm), sp, false);
  const endMin = clockMinutes(Number(eh), Number(em), ep, true);
  if (startMin === null || endMin === null) return null;

  const yesterday = addDaysToDateKey(dateKeyOf(now), -1);
  const date = nextOccurrence(Number(mo), Number(d), yesterday);
  if (!date) return null;
  const rangeEnd = mo2 ? nextOccurrence(Number(mo2), Number(d2), date) : date;
  if (!rangeEnd) return null;

  const start = toTime(startMin);
  const end = toTime(endMin);
  const endDate = endDateFor(date, rangeEnd, start, end);
  if (shiftMinutes({ date, endDate, start, end }) === 0) return null;

  const type =
    kind && kind.toLowerCase().startsWith("s") ? "secondary" : "primary";
  return { date, rangeEnd, start, end, type };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * A long span the way people say it: under a day reads like
 * `formatDuration` ("8h 30m"), a day or more drops the minutes
 * ("2d 11h", "7d").
 */
export function formatSpan(minutes) {
  const total = Math.max(0, Math.round(minutes));
  if (total < MINUTES_PER_DAY) return formatDuration(total);
  const days = Math.floor(total / MINUTES_PER_DAY);
  const hours = Math.floor((total % MINUTES_PER_DAY) / 60);
  return hours === 0 ? `${days}d` : `${days}d ${hours}h`;
}

/**
 * A moment as the on-call agenda words it, on the local clock: "Today 22:00",
 * "Tomorrow 09:00", otherwise "Tue 11/24 09:00" — the todo's MM/DD, plus
 * "/YY" outside the current year.
 */
export function formatMoment(date, now) {
  const time = formatTime(`${pad(date.getHours())}:${pad(date.getMinutes())}`);
  const key = dateKeyOf(date);
  const today = dateKeyOf(now);
  if (key === today) return `Today ${time}`;
  if (key === addDaysToDateKey(today, 1)) return `Tomorrow ${time}`;
  const year =
    date.getFullYear() === now.getFullYear()
      ? ""
      : `/${String(date.getFullYear()).slice(-2)}`;
  return `${WEEKDAYS[date.getDay()]} ${pad(date.getMonth() + 1)}/${pad(date.getDate())}${year} ${time}`;
}

/**
 * Whether a gap from the end of one stretch of cover to the next shift only
 * spans the night between two consecutive dates: the cover's last minute is
 * on one day and the next shift starts on the day after. A "24:00" end counts
 * as its own day.
 */
export function bridgesNight(coverEnd, nextStart) {
  const lastDay = dateKeyOf(new Date(coverEnd.getTime() - 60000));
  return dateKeyOf(nextStart) === addDaysToDateKey(lastDay, 1);
}

/**
 * The on-call agenda: upcoming shifts in start order, with the off-call gaps
 * between them — "Not on call from Mon 11/16 22:00 to Tue 11/24 09:00"
 * instead of paging through weeks.
 *
 * Overlapping or back-to-back shifts (one ending as the next starts) are one
 * stretch of cover, so no gap opens inside it. Nor does one between shifts on
 * **consecutive dates** — on call Mon 09:00–22:00 and Tue 09:00–22:00 reads
 * as on call both days, without a "Not on call" row for the night between
 * (see `bridgesNight`). A gap inside one day, or over a day or more, still
 * shows. When `now` isn't covered, the agenda opens with the gap from now to
 * the first shift (`fromNow`).
 *
 * @returns `items` — `{ kind: "shift", shift }` and
 *   `{ kind: "gap", from, to, minutes, fromNow }` in time order — and
 *   `freeAfter`, the Date the last stretch of cover ends (null with no
 *   upcoming shifts).
 */
export function onCallAgenda(shifts, now) {
  const items = [];
  let coverEnd = null;
  for (const shift of upcomingShifts(shifts, now)) {
    const start = shiftStart(shift);
    const from = coverEnd ?? now;
    if (start > from && !(coverEnd && bridgesNight(coverEnd, start))) {
      items.push({
        kind: "gap",
        from,
        to: start,
        minutes: Math.round((start.getTime() - from.getTime()) / 60000),
        fromNow: coverEnd === null,
      });
    }
    items.push({ kind: "shift", shift });
    const end = shiftEnd(shift);
    if (!coverEnd || end > coverEnd) coverEnd = end;
  }
  return { items, freeAfter: coverEnd };
}
