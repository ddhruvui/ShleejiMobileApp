import AsyncStorage from "@react-native-async-storage/async-storage";
import * as remindersApi from "../../api/reminders";
import {
  REMINDER_DEFAULTS,
  buildReminders,
  cacheReminderSettings,
  loadReminderSettings,
} from "../../utils/reminders";

jest.mock("../../api/reminders", () => ({ get: jest.fn() }));

// Thursday, December 24, 2026, seven in the morning
const NOW = new Date(2026, 11, 24, 7, 0);
const EVERY_DAY = { type: "day_of_week", value: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };

const task = (name, over = {}) => ({
  _id: name,
  name,
  done: false,
  ecd: { type: "date", value: "2026-12-24" },
  ...over,
});
const habit = (name, over = {}) => task(name, { ecd: EVERY_DAY, ...over });
const withHabits = (habits, tasks = []) => [
  { _id: "o", name: "One Step At A Time", tasks: habits },
  { _id: "w", name: "Work", tasks },
];
const streak = (current, over = {}) => ({ current, longest: current, makeUp: null, results: [], ...over });

/** The day's reminders as [hour, title, body]. */
const on = (day, data, now = NOW) =>
  buildReminders(data, now)
    .filter((r) => r.at.getDate() === day)
    .map((r) => [r.at.getHours(), r.title, r.body]);

describe("buildReminders", () => {
  it("says what there is to gain, morning, afternoon and evening", () => {
    const data = {
      headers: withHabits([habit("Dhun"), habit("Read")], [task("Pay rent")]),
      streaks: { dhun: streak(12), read: streak(3) },
    };
    expect(on(24, data)).toEqual([
      [8, "3 small wins today", "Dhun, Read, Pay rent."],
      [16, "3 left, and the sun is up", "Dhun, Read, Pay rent."],
      [20, "One more keeps your 12-day streak", "Dhun. 1 more streak still open."],
    ]);
  });

  it("names at most three tasks", () => {
    const headers = withHabits([], ["A", "B", "C", "D", "E"].map((n) => task(n)));
    expect(on(24, { headers })[0][2]).toBe("A, B, C and 2 more.");
  });

  it("starts the morning with what the Journal picked, while it is still open", () => {
    const firstTask = (key) =>
      key === "2026-12-24" ? { name: "Read", when: "After waking" } : null;
    const headers = withHabits([habit("Dhun"), habit("Read")]);
    expect(on(24, { headers, firstTask })[0][2]).toBe("Start with Read, after waking.");
    const done = withHabits([habit("Dhun"), habit("Read", { done: true })]);
    expect(on(24, { headers: done, firstTask })[0][2]).toBe("Dhun.");
  });

  it("stays quiet in the evening once no streak is open", () => {
    const doneToday = { done: true, doneAt: new Date(2026, 11, 24, 6).toISOString() };
    const headers = withHabits([habit("Dhun", doneToday)], [task("Pay rent")]);
    const hours = on(24, { headers, streaks: { dhun: streak(12) } }).map(([h]) => h);
    expect(hours).toEqual([8, 16]);
    // Nothing left at all: no reminder either
    expect(
      on(24, { headers: withHabits([habit("Dhun", doneToday)]), streaks: { dhun: streak(12) } }),
    ).toEqual([]);
  });

  it("does not talk of a streak that is still at zero", () => {
    const headers = withHabits([habit("Dhun")]);
    expect(on(24, { headers, streaks: { dhun: streak(0) } }).map(([h]) => h)).toEqual([8, 16]);
  });

  it("says when a missed day can still be saved", () => {
    const streaks = { dhun: streak(0, { makeUp: { dueDate: "2026-12-23", restores: 9 } }) };
    expect(on(24, { headers: withHabits([habit("Dhun")]), streaks }).at(-1)).toEqual([
      20,
      "One more keeps your 9-day streak",
      "Dhun, twice today.",
    ]);
  });

  it("counts on today's tick for tomorrow evening, and never guesses beyond", () => {
    const doneToday = { done: true, doneAt: new Date(2026, 11, 24, 6).toISOString() };
    const data = {
      headers: withHabits([habit("Dhun", doneToday), habit("Read")]),
      streaks: { dhun: streak(12), read: streak(3) },
    };
    expect(on(25, data).at(-1)).toEqual([20, "One more keeps your 13-day streak", "Dhun."]);
    expect(on(26, data).map(([h]) => h)).toEqual([8, 16]);
  });

  it("says nothing during a booked trip", () => {
    const vacations = [{ startDate: "2026-12-24", endDate: "2026-12-25" }];
    const data = { headers: withHabits([habit("Dhun")]), vacations };
    expect(on(24, data)).toEqual([]);
    expect(on(25, data)).toEqual([]);
    expect(on(26, data)).toHaveLength(2);
  });

  it("follows the switches and times, and skips times already past", () => {
    const settings = {
      morning: { on: true, time: "06:15" }, // before now
      afternoon: { on: false, time: "16:00" },
      evening: { on: true, time: "21:30" },
    };
    const data = {
      headers: withHabits([habit("Dhun")]),
      streaks: { dhun: streak(4) },
      settings,
    };
    const today = buildReminders(data, NOW).filter((r) => r.at.getDate() === 24);
    expect(today.map((r) => [r.at.getHours(), r.at.getMinutes()])).toEqual([[21, 30]]);
  });
});

describe("loadReminderSettings", () => {
  const SETTINGS = { ...REMINDER_DEFAULTS, evening: { on: false, time: "21:00" } };
  beforeEach(() => AsyncStorage.clear());

  it("keeps the shared settings on the phone for when it is offline", async () => {
    remindersApi.get.mockResolvedValueOnce(SETTINGS);
    expect(await loadReminderSettings()).toEqual(SETTINGS);
    remindersApi.get.mockRejectedValueOnce(new Error("offline"));
    expect(await loadReminderSettings()).toEqual(SETTINGS);
  });

  it("uses a change made offline, and the defaults when nothing was ever read", async () => {
    remindersApi.get.mockRejectedValue(new Error("offline"));
    expect(await loadReminderSettings()).toEqual(REMINDER_DEFAULTS);
    await cacheReminderSettings(SETTINGS);
    expect(await loadReminderSettings()).toEqual(SETTINGS);
  });
});
