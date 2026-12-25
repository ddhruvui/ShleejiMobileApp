// Mirrors the web FE's src/utils/today.test.ts.
import { doneDateKey, doneTodayTasks, todayTasks, firstTaskChoices } from "../../utils/today";
// Fixed system time: Wednesday, June 17, 2026 at noon local time.
const FAKE_NOW = new Date(2026, 5, 17, 12, 0, 0);
const TODAY = "2026-06-17";

function task(name, ecd, done = false) {
  return {
    _id: name,
    name,
    headerId: "h",
    notes: "",
    done,
    priority: 0,
    ecd,
  };
}

describe("todayTasks", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(FAKE_NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const names = (headers) =>
    todayTasks(headers, TODAY).map((t) => t.name);

  it("keeps open tasks dated today or earlier", () => {
    expect(
      names([
        {
          tasks: [
            task("today", { type: "date", value: "2026-06-17" }),
            task("overdue", { type: "date", value: "2026-06-01" }),
            task("last year", { type: "date", value: "2025-12-31" }),
          ],
        },
      ]),
    ).toEqual(["today", "overdue", "last year"]);
  });

  it("drops future, undated and done tasks", () => {
    expect(
      names([
        {
          tasks: [
            task("tomorrow", { type: "date", value: "2026-06-18" }),
            task("no date", null),
            task("done today", { type: "date", value: "2026-06-17" }, true),
            task("done overdue", { type: "date", value: "2026-06-01" }, true),
          ],
        },
      ]),
    ).toEqual([]);
  });

  it("includes recurring tasks only when their pattern hits today", () => {
    expect(
      names([
        {
          tasks: [
            task("weekly due", { type: "day_of_week", value: ["Wed"] }),
            task("weekly not due", { type: "day_of_week", value: ["Thu"] }),
            task("monthly due", { type: "day_of_month", value: [17] }),
            task("monthly not due", { type: "day_of_month", value: [18] }),
            task("yearly due", { type: "day_of_year", value: "17/6/2026" }),
            task("yearly later", { type: "day_of_year", value: "18/6/2026" }),
          ],
        },
      ]),
    ).toEqual(["weekly due", "monthly due", "yearly due"]);
  });

  it("keeps header order then task order, without re-sorting by date", () => {
    expect(
      names([
        {
          tasks: [
            task("A1 today", { type: "date", value: "2026-06-17" }),
            task("A2 older", { type: "date", value: "2026-05-01" }),
          ],
        },
        { tasks: [task("B1 older", { type: "date", value: "2026-01-01" })] },
      ]),
    ).toEqual(["A1 today", "A2 older", "B1 older"]);
  });
});

describe("doneTodayTasks", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(FAKE_NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // Local wall-clock times, so the suite holds in any timezone
  const doneAt = (t, day, hour) => ({
    ...t,
    done: true,
    doneAt: new Date(2026, 5, day, hour).toISOString(),
  });
  const names = (tasks) =>
    doneTodayTasks([{ tasks }], TODAY).map((t) => t.name);

  it("lists what was due and ticked today, oldest tick first", () => {
    expect(
      names([
        doneAt(task("late", { type: "date", value: "2026-06-17" }), 17, 23),
        doneAt(task("early", { type: "day_of_week", value: ["Wed"] }), 17, 0),
        doneAt(task("overdue", { type: "date", value: "2026-06-01" }), 17, 9),
      ]),
    ).toEqual(["early", "overdue", "late"]);
  });

  it("counts work finished early or without a date, but no other day's", () => {
    expect(
      names([
        task("open", { type: "date", value: "2026-06-17" }),
        doneAt(task("yesterday", { type: "date", value: "2026-06-16" }), 16, 23),
        doneAt(task("tomorrow's", { type: "date", value: "2026-06-18" }), 17, 9),
        doneAt(task("undated", null), 17, 9),
      ]),
    ).toEqual(["tomorrow's", "undated"]);
  });

  it("reads a missing doneAt as not done today", () => {
    expect(doneDateKey(task("legacy", null, true))).toBeNull();
  });
});

describe("firstTaskChoices", () => {
  it("offers what is due tomorrow, each name once, up to the limit", () => {
    const headers = [
      {
        tasks: [
          task("Dhun", { type: "day_of_week", value: ["Thu"] }),
          task("later", { type: "date", value: "2026-06-19" }),
          task("tomorrow", { type: "date", value: "2026-06-18" }),
        ],
      },
      { tasks: [task("Dhun", { type: "date", value: "2026-06-18" })] },
    ];
    expect(firstTaskChoices(headers, "2026-06-18")).toEqual(["Dhun", "tomorrow"]);
    expect(firstTaskChoices(headers, "2026-06-18", 1)).toEqual(["Dhun"]);
  });
});
