// Mirrors the web FE's src/utils/progress.test.ts.
import {
  habitWeek,
  isMilestone,
  liveBeads,
  liveStreak,
  nextMilestone,
  nextTargetLabel,
  withMakeUp,
  withSettling,
} from "../../utils/progress";
// Thursday, December 24, 2026: the week is Mon Dec 21 – Sun Dec 27.
const TODAY = "2026-12-24";

const habit = (over = {}) => ({
  current: 0,
  longest: 0,
  makeUp: null,
  results: [],
  ...over,
});
const kept = (dueDate) => ({ dueDate, completed: true });
const missed = (dueDate) => ({ dueDate, completed: false });

describe("milestones", () => {
  it("finds the next target, then every further 108", () => {
    expect([0, 3, 6, 7, 66, 107, 108, 216].map(nextMilestone)).toEqual([
      3, 7, 7, 14, 108, 108, 216, 324,
    ]);
  });

  it("knows a milestone from an ordinary day", () => {
    expect([1, 7, 8, 108, 109, 216].map(isMilestone)).toEqual([
      false, true, false, true, false, true,
    ]);
  });

  it("words the distance to the next target", () => {
    expect(nextTargetLabel(4)).toBe("3 days to 7");
    expect(nextTargetLabel(6)).toBe("1 day to 7");
    expect(nextTargetLabel(7)).toBe("7-day milestone reached");
    expect(nextTargetLabel(0)).toBe("Start a new streak today");
  });
});

describe("liveStreak", () => {
  it("adds today's tick, which the archive has not scored yet", () => {
    const streak = habit({ current: 6, results: [kept("2026-12-23")] });
    expect(liveStreak(streak, false, TODAY)).toBe(6);
    expect(liveStreak(streak, true, TODAY)).toBe(7);
  });

  it("does not count today twice once the archive holds it", () => {
    const streak = habit({ current: 7, results: [kept(TODAY)] });
    expect(liveStreak(streak, true, TODAY)).toBe(7);
  });
});

describe("withMakeUp", () => {
  it("brings the streak back and marks the missed day as made up", () => {
    const covered = withMakeUp(
      habit({
        longest: 6,
        makeUp: { dueDate: "2026-12-23", restores: 7 },
        results: [kept("2026-12-22"), missed("2026-12-23")],
      }),
    );
    expect(covered).toMatchObject({ current: 7, longest: 7, makeUp: null });
    expect(covered.results[1]).toEqual({ ...missed("2026-12-23"), madeUp: true });
  });

  it("leaves a habit with nothing to cover alone", () => {
    const streak = habit({ current: 3 });
    expect(withMakeUp(streak)).toBe(streak);
  });
});

describe("habitWeek", () => {
  const states = (week) =>
    week.map((d) => d.state);

  it("scores past days from the archive, today live and the rest as future", () => {
    const week = habitWeek(
      {
        a: habit({ results: [kept("2026-12-20"), kept("2026-12-21"), kept("2026-12-23")] }),
        b: habit({ results: [kept("2026-12-21"), missed("2026-12-23")] }),
      },
      { done: 1, total: 2 },
      TODAY,
    );
    expect(states(week)).toEqual([
      "full", "empty", "part", "part", "future", "future", "future",
    ]);
    expect(week[0].key).toBe("2026-12-21");
    expect(week[2].label).toBe("Wednesday, 1 of 2 habits kept");
    expect(week[3].label).toBe("Today, 1 of 2 habits kept");
  });

  it("counts a made-up day as kept", () => {
    const week = habitWeek(
      { a: habit({ results: [{ ...missed("2026-12-23"), madeUp: true }] }) },
      { done: 0, total: 1 },
      TODAY,
    );
    expect(week[2].state).toBe("full");
  });

  it("leaves out a vacation day unless it was done anyway", () => {
    const week = habitWeek(
      {
        a: habit({ results: [{ ...missed("2026-12-22"), vacation: true }] }),
        b: habit({ results: [{ ...kept("2026-12-23"), vacation: true }] }),
      },
      { done: 0, total: 0 },
      TODAY,
    );
    expect(states(week).slice(1, 4)).toEqual(["empty", "full", "empty"]);
  });

  it("puts Sunday at the end of its week", () => {
    const week = habitWeek({ a: habit() }, { done: 1, total: 1 }, "2026-12-27");
    expect(week[6]).toMatchObject({ key: "2026-12-27", state: "full" });
  });

  it("is hidden without streaks or habits", () => {
    expect(habitWeek(null, { done: 0, total: 1 }, TODAY)).toBeNull();
    expect(habitWeek({}, { done: 0, total: 0 }, TODAY)).toBeNull();
  });
});

describe("withSettling", () => {
  const [a, b, c] = ["a", "b", "c"].map((_id) => ({ _id }));

  it("keeps ticked rows where they were, and drops them once settled", () => {
    const both = [
      { task: b, index: 1 },
      { task: c, index: 2 },
    ];
    expect(withSettling([a], both)).toEqual([a, b, c]);
    expect(withSettling([a], both.slice(1))).toEqual([a, c]);
    expect(withSettling([a], [])).toEqual([a]);
  });

  it("shows a row once while the tick has not reached the task list", () => {
    expect(withSettling([a, b], [{ task: a, index: 0 }])).toEqual([a, b]);
  });
});

describe("liveBeads", () => {
  it("adds today's tick to every day ever kept, once", () => {
    expect(liveBeads(undefined, true, TODAY)).toBe(1);
    const streak = habit({ beads: 9, results: [kept("2026-12-23")] });
    expect(liveBeads(streak, false, TODAY)).toBe(9);
    expect(liveBeads(streak, true, TODAY)).toBe(10);
    const scored = habit({ beads: 10, results: [kept(TODAY)] });
    expect(liveBeads(scored, true, TODAY)).toBe(10);
  });
});
