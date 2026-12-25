// Mirrors the web FE's src/utils/patterns.test.ts.
import {
  goalOfHabit,
  habitPurpose,
  keptTotals,
  missesByWeekday,
  smallChange,
  smallerDays,
  smallerOn,
  withSmaller,
} from "../../utils/patterns";

const stat = (taskName, missedByDow) =>
  ({ taskName, missedByDow, completed: 5, scheduled: 8 });
const goal = (step = {}) =>
  ({
    _id: "g1",
    name: "Improve Health",
    steps: [{ name: "Exercise", status: "under_progress", ...step }],
  });

describe("where the week slips", () => {
  it("adds up misses, Monday first", () => {
    const week = missesByWeekday([stat("a", { Wed: 2 }), stat("b", { Wed: 1, Sun: 1 })]);
    expect(week.map((d) => d.misses)).toEqual([0, 0, 3, 0, 0, 0, 1]);
    expect(keptTotals([stat("a", {}), stat("b", {})])).toEqual({ kept: 10, possible: 16 });
  });
});

describe("smallChange", () => {
  it("picks the habit's hardest weekday, once it is a pattern", () => {
    expect(smallChange([stat("exercise", { Wed: 1 })], [goal()])).toBeNull();
    expect(smallChange([stat("exercise", { Mon: 2, Wed: 3 })], [goal()])).toMatchObject({
      goalId: "g1", stepName: "Exercise", day: "Wed", misses: 3,
    });
  });

  it("skips paused habits and days that already have a smaller version", () => {
    const habits = [stat("Exercise", { Wed: 3 })];
    expect(smallChange(habits, [goal({ status: "pending" })])).toBeNull();
    expect(smallChange(habits, [goal({ smaller: [{ day: "Wed", text: "10 min" }] })])).toBeNull();
  });
});

describe("smaller days", () => {
  it("are set, shown on their weekday, listed and undone", () => {
    const step = withSmaller(goal().steps[0], "Wed", "10 minutes is enough");
    expect(smallerOn(step, "2026-12-23")).toBe("10 minutes is enough"); // a Wednesday
    expect(smallerOn(step, "2026-12-24")).toBeNull();
    expect(smallerDays([goal(step)])).toEqual([
      { goalId: "g1", stepName: "Exercise", day: "Wed", text: "10 minutes is enough" },
    ]);
    expect(withSmaller(step, "Wed", null).smaller).toEqual([]);
  });
});

describe("why a habit is there", () => {
  it("names its goal and what it follows", () => {
    expect(goalOfHabit([goal()], " exercise ")?.goal.name).toBe("Improve Health");
    expect(habitPurpose([goal()], "Exercise")).toBe("Improve Health");
    expect(habitPurpose([goal({ cue: "after breakfast" })], "Exercise")).toBe(
      "Improve Health, after breakfast",
    );
    expect(habitPurpose([goal()], "Read")).toBeUndefined();
  });
});
