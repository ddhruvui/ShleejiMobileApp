// Mirrors the web FE's src/utils/planner.test.ts.
import {
  callDueDate,
  comingUp,
  daysAway,
  longDate,
  monthGrid,
  nextOccurrence,
  planAlerts,
  shiftMonth,
  shiftOn,
  shortDate,
  soonestFirst,
  spreadDates,
  tripOn,
} from "../../utils/planner";

const TODAY = "2026-12-24";
const NOW = new Date(2026, 11, 24, 9, 0);

const step = (id, date, over = {}) =>
  ({ _id: id, name: id, done: false, ecd: { type: "date", value: date }, ...over });
const header = (name, tasks, projectId = null) =>
  ({ _id: name, name, projectId, tasks });
const trip = (startDate, endDate, note = "Pune") =>
  ({ _id: "v", startDate, endDate, note });
const shift = (date) =>
  ({ _id: `s${date}`, date, start: "22:00", end: "22:00", type: "primary" });

describe("dates in words", () => {
  it("reads them without shifting a day", () => {
    expect(shortDate("2026-12-29")).toBe("Dec 29");
    expect(longDate("2026-12-29")).toBe("Tuesday, December 29");
    expect(
      ["2026-12-24", "2026-12-25", "2026-12-23", "2027-01-01", "2026-12-20"].map((d) =>
        daysAway(d, TODAY),
      ),
    ).toEqual(["Today", "Tomorrow", "Yesterday", "In 8 days", "4 days ago"]);
  });
});

describe("yearly dates", () => {
  it("finds the next one, today included, into next year", () => {
    expect(nextOccurrence("24/12", TODAY)).toBe("2026-12-24");
    expect(nextOccurrence("23/12", TODAY)).toBe("2027-12-23");
    expect(nextOccurrence("29/2", TODAY)).toBe("2027-02-28");
  });

  it("keeps February 29 in a year that has one, and uses the 28th otherwise", () => {
    expect(nextOccurrence("29/2", "2028-01-10")).toBe("2028-02-29");
    expect(nextOccurrence("29/2", "2028-02-28")).toBe("2028-02-29");
    expect(nextOccurrence("29/2", "2028-02-29")).toBe("2028-02-29");
    expect(nextOccurrence("29/2", "2028-03-01")).toBe("2029-02-28");
    expect(nextOccurrence("29/2", "2027-03-01")).toBe("2028-02-29");
  });

  it("sorts soonest first whatever the stored order", () => {
    const events = [
      { name: "May", date: "28/5", priority: 0 },
      { name: "Dec", date: "29/12", priority: 1 },
    ];
    expect(soonestFirst(events, TODAY).map((e) => e.name)).toEqual(["Dec", "May"]);
  });
});

describe("callDueDate", () => {
  it("splits the month for twice-a-month calls", () => {
    expect(callDueDate("biweekly", "2026-12-14")).toBe("2026-12-14");
    expect(callDueDate("biweekly", "2026-12-15")).toBe("2026-12-31");
    expect(callDueDate("monthly", "2027-02-03")).toBe("2027-02-28");
  });
});

describe("months", () => {
  it("starts weeks on Monday and crosses years", () => {
    const grid = monthGrid("2026-12"); // December 1, 2026 is a Tuesday
    expect(grid[0]).toBeNull();
    expect(grid[1]).toEqual({ key: "2026-12-01", day: 1 });
    expect(grid.at(-1)?.day).toBe(31);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });

  it("knows which days are a trip or on call", () => {
    expect(tripOn([trip("2026-12-26", "2026-12-28")], "2026-12-28")).toBeTruthy();
    expect(tripOn([trip("2026-12-26", "2026-12-28")], "2026-12-29")).toBeUndefined();
    expect(shiftOn([shift("2026-12-26")], "2026-12-27")).toBeTruthy();
  });
});

describe("plan alerts", () => {
  const pile = Array.from({ length: 5 }, (_, i) => step(`t${i}`, "2027-01-08"));

  it("spreads a pile one step a day, never into the past", () => {
    expect(spreadDates(3, "2026-12-25", TODAY)).toEqual([TODAY, TODAY, "2026-12-25"]);
    const [alert] = planAlerts([header("Shelves", pile, "p")], [], [], NOW, TODAY);
    expect(alert.text).toBe("5 steps of Shelves all land on Jan 8.");
    expect(alert.moves.map((m) => m.date)).toEqual([
      "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07",
    ]);
    expect(alert.vacationMove).toBe(false);
  });

  it("finishes before a trip the pile falls in, without blame", () => {
    const [alert] = planAlerts(
      [header("Shelves", pile, "p")], [trip("2027-01-06", "2027-01-10")], [], NOW, TODAY,
    );
    expect(alert.text).toContain("during Pune");
    expect(alert.moves.at(-1)?.date).toBe("2027-01-05");
    expect(alert.vacationMove).toBe(true);
  });

  it("leaves small groups and ordinary headers alone", () => {
    expect(
      planAlerts([header("Home", pile), header("P", pile.slice(0, 4), "p")], [], [], NOW, TODAY),
    ).toEqual([]);
  });

  it("offers the day before a shift for work due on it", () => {
    const office = header("Office", [step("a", "2026-12-31"), step("b", "2026-12-31")]);
    const [alert] = planAlerts([office], [], [shift("2026-12-30")], NOW, TODAY);
    expect(alert.text).toBe("2 work tasks due Dec 31, when you are on call.");
    expect(alert.moves.map((m) => m.date)).toEqual(["2026-12-29", "2026-12-29"]);
    expect(planAlerts([header("Home", office.tasks)], [], [shift("2026-12-30")], NOW, TODAY)).toEqual([]);
  });

  it("gathers what is coming, each with its page", () => {
    const items = comingUp(
      {
        shifts: [shift("2026-12-26")],
        lifeEvents: [{ name: "Anniversary", date: "29/12", priority: 0 }],
        vacations: [trip("2027-01-06", "2027-01-10")],
        alerts: planAlerts([header("Shelves", pile, "p")], [], [], NOW, TODAY),
      },
      NOW,
      TODAY,
    );
    expect(items.map((i) => i.page)).toEqual(["away", "people", "away", "tasks"]);
    expect(items[1].detail).toBe("In 5 days, Tuesday, December 29");
  });
});
