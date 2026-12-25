/**
 * What the phone's reminders say, and when. Each one names what there is to
 * gain and stays quiet once there is nothing left to gain:
 *  - morning: how many small wins the day holds, and what was picked last
 *    night to start with
 *  - afternoon: what is left
 *  - evening: only while a streak is still open
 * None arrive during a booked trip. Switches and times come from the backend
 * (`/reminders`, shared with the web app), with the last known ones kept on
 * the phone for when it can't be reached. `notifications.js` schedules them.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as remindersApi from "../api/reminders";
import { addDaysToDateKey } from "./ecd";
import { isOneStepHeaderName, streakFor } from "./goalSync";
import { journalDateKey } from "./journal";
import { tripOn } from "./planner";
import { liveStreak } from "./progress";
import { plural } from "./sunrise";
import { doneDateKey, isDueOn } from "./today";

const CACHE_KEY = "reminderSettings";

export const REMINDER_DEFAULTS = {
  morning: { on: true, time: "08:30" },
  afternoon: { on: true, time: "16:00" },
  evening: { on: true, time: "20:00" },
};

/** Keep settings on the phone, so reminders still work offline. */
export const cacheReminderSettings = (settings) =>
  AsyncStorage.setItem(CACHE_KEY, JSON.stringify(settings)).catch(() => {});

/** The shared settings; offline, the last known ones, else the defaults. */
export async function loadReminderSettings() {
  try {
    const settings = await remindersApi.get();
    await cacheReminderSettings(settings);
    return settings;
  } catch {
    try {
      const cached = JSON.parse(await AsyncStorage.getItem(CACHE_KEY));
      return { ...REMINDER_DEFAULTS, ...cached };
    } catch {
      return REMINDER_DEFAULTS;
    }
  }
}

/** The app is likely opened again within this many days, which reschedules. */
const DAYS_AHEAD = 3;
const MAX_NAMES = 3;

function listNames(names) {
  const more = names.length - MAX_NAMES;
  return names.slice(0, MAX_NAMES).join(", ") + (more > 0 ? ` and ${more} more` : "");
}

/** "08:30" on the local day `key`. */
function at(key, time) {
  const [y, m, d] = key.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
}

/** Every day streak a habit still open on the day could keep, longest first. */
function openStreaks(open, streaks, key, today) {
  return open
    .filter((t) => t.habit)
    .flatMap((task) => {
      const streak = streakFor(streaks, task.name);
      if (!streak) return [];
      if (key === today) {
        return streak.makeUp
          ? [{ name: task.name, days: streak.makeUp.restores, twice: true }]
          : [{ name: task.name, days: liveStreak(streak, false, today) }];
      }
      // Tomorrow's streak is known only once today's part is done
      const doneToday = doneDateKey(task) === today;
      if (!doneToday && isDueOn(task, today)) return [];
      return [{ name: task.name, days: liveStreak(streak, doneToday, today) }];
    })
    .filter((s) => s.days > 0)
    .sort((a, b) => b.days - a.days);
}

/**
 * The reminders to schedule from `now`: [{ at, title, body }].
 * `firstTask(key)` is the Journal's pick for that day ({ name, when }) or null.
 */
export function buildReminders(
  { headers, vacations = [], streaks = null, firstTask = () => null, settings = REMINDER_DEFAULTS },
  now = new Date(),
) {
  const today = journalDateKey(now);
  const tasks = headers.flatMap((h) =>
    (h.tasks || []).map((t) => ({ ...t, habit: isOneStepHeaderName(h.name) })),
  );
  const reminders = [];

  for (let ahead = 0; ahead < DAYS_AHEAD; ahead++) {
    const key = addDaysToDateKey(today, ahead);
    if (tripOn(vacations, key)) continue;
    // On a later day a repeating task is open again, ticked today or not
    const open = tasks.filter((t) => isDueOn(t, key) && (ahead > 0 || !t.done));
    if (open.length === 0) continue;
    const names = open.map((t) => t.name);
    const add = (slot, title, body) => {
      const when = at(key, settings[slot].time);
      if (settings[slot].on && when > now) reminders.push({ at: when, title, body });
    };

    const pick = firstTask(key);
    const start = pick && names.find((n) => n.trim() === pick.name.trim());
    add(
      "morning",
      `${plural(open.length, "small win")} today`,
      start
        ? `Start with ${start}${pick.when ? `, ${pick.when.toLowerCase()}` : ""}.`
        : `${listNames(names)}.`,
    );
    add(
      "afternoon",
      ahead === 0
        ? `${open.length} left, and the sun is up`
        : `${plural(open.length, "small win")} waiting`,
      `${listNames(names)}.`,
    );
    const [best, ...others] = ahead < 2 ? openStreaks(open, streaks, key, today) : [];
    if (best) {
      add(
        "evening",
        `One more keeps your ${best.days}-day streak`,
        `${best.name}${best.twice ? ", twice today" : ""}.${
          others.length > 0 ? ` ${plural(others.length, "more streak")} still open.` : ""
        }`,
      );
    }
  }
  return reminders;
}
