/**
 * Journal page dates and section model (mirrors TaskAtHandFE
 * src/utils/journal.ts — change both together).
 *
 * A journal page is keyed by the user's local calendar day ("YYYY-MM-DD").
 * Dates are built from local components and parsed manually — never
 * `new Date("YYYY-MM-DD")`, which would shift across timezones.
 */

import { isBlankMarkup } from "./journalMarkup";

export const JOURNAL_SECTIONS = [
  { key: "habits", title: "Habits", placeholder: "e.g. Dhun - 100ct", addLabel: "Add a habit" },
  { key: "achieved", title: "Achieved Today", placeholder: "Something you got done", addLabel: "Add an achievement" },
];

const pad = (n) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for a Date's local calendar day. */
export function journalDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A local Date (midnight) for a "YYYY-MM-DD" key. */
export function dateFromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** The key `days` days after (or before, when negative) `key`. */
export function shiftDay(key, days) {
  const d = dateFromKey(key);
  d.setDate(d.getDate() + days);
  return journalDateKey(d);
}

/** 1-based day of the year. */
export function dayOfYear(key) {
  const d = dateFromKey(key);
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.round((d.getTime() - start.getTime()) / 86400000) + 1;
}

/** ISO 8601 week number (weeks start Monday; week 1 holds the first Thursday). */
export function isoWeek(key) {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/** First and last day keys of the month containing `key`. */
export function monthBounds(key) {
  const d = dateFromKey(key);
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { from: journalDateKey(first), to: journalDateKey(last) };
}

/** "Today" / "Yesterday" / "" (any other day, future included) for the page stamp. */
export function pageStamp(key, todayKey) {
  if (key === todayKey) return "Today";
  if (key === shiftDay(todayKey, -1)) return "Yesterday";
  return "";
}

/** The fields a save sends: blank lines dropped, notes as written. */
export function pageBody(page) {
  const lines = (list) => (list || []).filter((l) => !isBlankMarkup(l));
  return {
    habits: lines(page.habits),
    achieved: lines(page.achieved),
    notes: isBlankMarkup(page.notes || "") ? "" : page.notes,
  };
}

/** True when a page has nothing written on it. */
export function isPageEmpty(page) {
  const b = pageBody(page);
  return !b.habits.length && !b.achieved.length && !b.notes;
}

/* ── Nesting ─────────────────────────────────────────────────────────── */

/**
 * Deepest nesting a pointer line can have. A line's level is stored as that
 * many leading tab characters ("\tWeb" is level 1); the backend keeps them.
 * Level 0 shows "–", level 1 is numbered "1.", "2." and level 2 lettered
 * "a.", "b." — numbering restarts under each parent, like a book's outline.
 */
export const MAX_INDENT = 2;

/** A stored line split into its nesting level and its text. */
export function splitIndent(line) {
  const tabs = /^\t*/.exec(line)[0].length;
  return { level: Math.min(tabs, MAX_INDENT), text: line.slice(tabs) };
}

/** A line's text stored at a nesting level. */
export function joinIndent(level, text) {
  return "\t".repeat(Math.max(0, Math.min(level, MAX_INDENT))) + text;
}

/** 1 → "a", 26 → "z", 27 → "aa". */
function letters(n) {
  let s = "";
  while (n > 0) {
    n -= 1;
    s = String.fromCharCode(97 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

/** The pointer each line shows, from the levels of a section's lines in order. */
export function lineMarkers(levels) {
  return levels.map((level, i) => {
    if (level <= 0) return "–";
    let n = 1;
    for (let j = i - 1; j >= 0 && levels[j] >= level; j--) if (levels[j] === level) n++;
    return level === 1 ? `${n}.` : `${letters(n)}.`;
  });
}

/**
 * The level line `i` gets when moved one step in (`delta` 1) or out (-1): never
 * below 0, past MAX_INDENT, or more than one deeper than the line above it
 * (so the first line of a section always stays a "–").
 */
export function shiftIndent(levels, i, delta) {
  const ceiling = i === 0 ? 0 : Math.min(MAX_INDENT, levels[i - 1] + 1);
  return Math.max(0, Math.min(levels[i] + delta, ceiling));
}

/* ── Saving a page that may have changed elsewhere ───────────────────── */

/** A line as the server stores it: its text trimmed, its level kept. */
const storedLine = (line) => {
  const { level, text } = splitIndent(line);
  return joinIndent(level, text.trim());
};

const sameLines = (a, b) =>
  a.length === b.length && a.every((l, i) => storedLine(l) === storedLine(b[i]));

/** Whether two page bodies are stored as the same page. */
export function samePage(a, b) {
  return (
    JOURNAL_SECTIONS.every(({ key }) => sameLines(a[key], b[key])) &&
    a.notes.trimEnd() === b.notes.trimEnd()
  );
}

/**
 * What to send for a page: only the parts that differ from the page as last
 * seen on the server, and for a list also what was seen (`base`). The server
 * then keeps lines added to it since, such as a habit ticked on another
 * device. Null when there is nothing to save.
 */
export function pageChanges(body, seen) {
  const changes = {};
  for (const { key } of JOURNAL_SECTIONS) {
    if (sameLines(body[key], seen[key])) continue;
    changes[key] = body[key];
    changes.base = { ...changes.base, [key]: seen[key] };
  }
  if (body.notes.trimEnd() !== seen.notes.trimEnd()) changes.notes = body.notes;
  return Object.keys(changes).length > 0 ? changes : null;
}

/**
 * The lines on screen brought up to date with the stored list. Lines that
 * stay keep their identity, so the caret stays where it is, and so do blank
 * ones, which are never stored.
 */
export function adoptLines(lines, stored, create) {
  const rest = [...lines];
  const next = [];
  for (const line of stored) {
    const at = rest.findIndex((l) => storedLine(joinIndent(l.level, l.text)) === line);
    if (at < 0) {
      const { level, text } = splitIndent(line);
      next.push(create(text, level));
      continue;
    }
    const passed = rest.splice(0, at + 1);
    next.push(...passed.filter((l, i) => i === at || isBlankMarkup(l.text)));
  }
  next.push(...rest.filter((l) => isBlankMarkup(l.text)));
  return next.length > 0 ? next : [create("", 0)];
}

/* ── A detail beside a habit ─────────────────────────────────────────── */

const plainText = (line) =>
  splitIndent(line)
    .text.replace(/\*\*|__|~~/g, "")
    .trim();

/**
 * What is written beside a habit on its Journal line ("Dhun - 785" → "785"),
 * "" when the line is the bare name, null when the line is another habit's.
 * The backend reads the same shape (`utils/journalHabits.js`).
 */
export function habitDetail(line, habitName) {
  const text = plainText(line);
  const name = habitName.trim();
  if (text.toLowerCase() === name.toLowerCase()) return "";
  if (!text.toLowerCase().startsWith(name.toLowerCase())) return null;
  const rest = /^\s*[-–—:]\s*(.*)$/.exec(text.slice(name.length));
  return rest ? rest[1].trim() : null;
}

/** The detail beside a habit anywhere in a day's lines; "" when there is none. */
export function detailFor(lines, habitName) {
  for (const line of lines) {
    const detail = habitDetail(line, habitName);
    if (detail) return detail;
  }
  return "";
}

/**
 * A day's habit lines with `detail` beside the habit: its line is rewritten,
 * or added when the day has none. An empty detail leaves the bare name.
 */
export function withHabitDetail(lines, habitName, detail) {
  const text = detail.trim()
    ? `${habitName.trim()} - ${detail.trim()}`
    : habitName.trim();
  const at = lines.findIndex((l) => habitDetail(l, habitName) !== null);
  if (at < 0) return [...lines, text];
  const { level } = splitIndent(lines[at]);
  return lines.map((l, i) => (i === at ? joinIndent(level, text) : l));
}
