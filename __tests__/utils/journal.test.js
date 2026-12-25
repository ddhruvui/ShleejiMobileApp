import {
  JOURNAL_SECTIONS,
  journalDateKey,
  dateFromKey,
  shiftDay,
  dayOfYear,
  isoWeek,
  monthBounds,
  pageStamp,
  pageBody,
  isPageEmpty,
  MAX_INDENT,
  splitIndent,
  joinIndent,
  lineMarkers,
  shiftIndent,
  habitDetail,
  detailFor,
  withHabitDetail,
  pageChanges,
  samePage,
  adoptLines,
} from "../../utils/journal";

const blank = { habits: [], achieved: [], notes: "" };

// Parity cases with TaskAtHandFE src/utils/journal.test.ts.
describe("journal dates", () => {
  it("journalDateKey uses the local calendar day", () => {
    expect(journalDateKey(new Date(2026, 11, 4, 23, 59))).toBe("2026-12-04");
    expect(journalDateKey(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
  });

  it("dateFromKey builds local midnight (no timezone shift)", () => {
    const d = dateFromKey("2026-12-04");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 4, 0]);
  });

  it("shiftDay crosses month and year boundaries", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("dayOfYear", () => {
    expect(dayOfYear("2026-01-01")).toBe(1);
    expect(dayOfYear("2026-12-04")).toBe(338);
    expect(dayOfYear("2028-12-31")).toBe(366);
  });

  it("isoWeek", () => {
    expect(isoWeek("2026-12-04")).toBe(49);
    expect(isoWeek("2027-01-01")).toBe(53);
    expect(isoWeek("2026-01-01")).toBe(1);
  });

  it("monthBounds", () => {
    expect(monthBounds("2026-02-14")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });

  it("pageStamp", () => {
    expect(pageStamp("2026-12-04", "2026-12-04")).toBe("Today");
    expect(pageStamp("2026-12-03", "2026-12-04")).toBe("Yesterday");
    expect(pageStamp("2026-12-05", "2026-12-04")).toBe("");
    expect(pageStamp("2026-12-01", "2026-12-04")).toBe("");
  });
});

describe("page body", () => {
  it("lists the two pointer sections in order", () => {
    expect(JOURNAL_SECTIONS.map((s) => s.key)).toEqual(["habits", "achieved"]);
    expect(JOURNAL_SECTIONS[1]).toEqual({
      key: "achieved",
      title: "Achieved Today",
      placeholder: "Something you got done",
      addLabel: "Add an achievement",
    });
  });

  it("drops blank lines and blank notes", () => {
    expect(
      pageBody({ habits: ["Walk", "", "  ** **"], achieved: ["", "Tax"], notes: "  " }),
    ).toEqual({ habits: ["Walk"], achieved: ["Tax"], notes: "" });
  });

  it("never sends the retired shortTasks / longTasks / unsorted fields", () => {
    const body = pageBody({ ...blank, shortTasks: ["Old"], longTasks: ["Old"], unsorted: [{ taskId: "t1" }] });
    expect(Object.keys(body).sort()).toEqual(["achieved", "habits", "notes"]);
  });

  it("isPageEmpty", () => {
    expect(isPageEmpty({ ...blank, habits: [""] })).toBe(true);
    expect(isPageEmpty({ ...blank, notes: "x" })).toBe(false);
    expect(isPageEmpty({ ...blank, achieved: ["Tax"] })).toBe(false);
  });
});

describe("nesting", () => {
  it("splitIndent reads leading tabs as the level, capped at MAX_INDENT", () => {
    expect(MAX_INDENT).toBe(2);
    expect(splitIndent("Walk")).toEqual({ level: 0, text: "Walk" });
    expect(splitIndent("\tWeb")).toEqual({ level: 1, text: "Web" });
    expect(splitIndent("\t\t**Dates**")).toEqual({ level: 2, text: "**Dates**" });
    expect(splitIndent("\t\t\t\tDeep")).toEqual({ level: 2, text: "Deep" });
  });

  it("joinIndent writes the level back as tabs", () => {
    expect(joinIndent(0, "Walk")).toBe("Walk");
    expect(joinIndent(2, "Dates")).toBe("\t\tDates");
    expect(joinIndent(5, "Deep")).toBe("\t\tDeep");
    expect(joinIndent(-1, "x")).toBe("x");
  });

  it("lineMarkers: – at the top, 1. 2. under it, a. b. one deeper, restarting per parent", () => {
    expect(lineMarkers([0, 1, 2, 2, 1, 0, 1, 2])).toEqual(["–", "1.", "a.", "b.", "2.", "–", "1.", "a."]);
  });

  it("lineMarkers letters past z run on as aa, ab", () => {
    const levels = [0, 1, ...Array(28).fill(2)];
    const m = lineMarkers(levels);
    expect(m[2 + 25]).toBe("z.");
    expect(m[2 + 26]).toBe("aa.");
    expect(m[2 + 27]).toBe("ab.");
  });

  it("shiftIndent stays within 0..MAX_INDENT and one below the line above", () => {
    expect(shiftIndent([0], 0, 1)).toBe(0);
    expect(shiftIndent([0, 0], 1, 1)).toBe(1);
    expect(shiftIndent([0, 1], 1, 1)).toBe(1);
    expect(shiftIndent([0, 1, 1], 2, 1)).toBe(2);
    expect(shiftIndent([0, 1, 2, 2], 3, 1)).toBe(2);
    expect(shiftIndent([0, 1], 1, -1)).toBe(0);
    expect(shiftIndent([0, 0], 1, -1)).toBe(0);
  });

  it("pageBody drops a nested line with no text", () => {
    expect(pageBody({ ...blank, achieved: ["Project", "\t", "\t\tDates"] }).achieved).toEqual([
      "Project",
      "\t\tDates",
    ]);
  });
});

describe("a detail beside a habit", () => {
  it("is read from the habit's own line, whatever dash or style it has", () => {
    expect(habitDetail("Dhun - 785", "Dhun")).toBe("785");
    expect(habitDetail("**Dhun** – 785 in 10 min", "dhun")).toBe("785 in 10 min");
    expect(habitDetail("Dhun", "Dhun")).toBe("");
    // Another habit that only starts the same way
    expect(habitDetail("Dhun evening - 5", "Dhun")).toBeNull();
    expect(detailFor(["Read", "Eat fruit - apple"], "Eat fruit")).toBe("apple");
    expect(detailFor(["Read"], "Eat fruit")).toBe("");
  });

  it("is written on that line, keeping its place, or added when there is none", () => {
    expect(withHabitDetail(["Read", "\tDhun - 700"], "Dhun", " 785 ")).toEqual([
      "Read",
      "\tDhun - 785",
    ]);
    expect(withHabitDetail(["Dhun - 700"], "Dhun", "")).toEqual(["Dhun"]);
    expect(withHabitDetail(["Read"], "Dhun", "785")).toEqual(["Read", "Dhun - 785"]);
  });
});

describe("saving a page that may have changed elsewhere", () => {
  test("sends only the parts that changed, with the list as last seen", () => {
    const seen = { habits: ["Walk"], achieved: ["Groceries"], notes: "Quiet" };
    expect(pageChanges({ ...seen, habits: ["Walk", "Dhun"] }, seen)).toEqual({
      habits: ["Walk", "Dhun"],
      base: { habits: ["Walk"] },
    });
    expect(pageChanges({ ...seen, notes: "Busy" }, seen)).toEqual({ notes: "Busy" });
    expect(pageChanges({ habits: [], achieved: [], notes: "" }, seen)).toEqual({
      habits: [],
      achieved: [],
      notes: "",
      base: { habits: ["Walk"], achieved: ["Groceries"] },
    });
  });

  test("space the server trims is not a change, a nesting level is", () => {
    const seen = { habits: ["Walk", "\tfar"], achieved: [], notes: "Quiet" };
    const spaced = { habits: ["Walk ", "\t far"], achieved: [], notes: "Quiet\n" };
    expect(pageChanges(spaced, seen)).toBeNull();
    expect(samePage(spaced, seen)).toBe(true);
    expect(samePage({ ...seen, habits: ["Walk", "far"] }, seen)).toBe(false);
  });

  test("lines on screen keep their identity when the stored list is taken over", () => {
    const line = (id, text, level = 0) => ({ id, text, level });
    let n = 0;
    const create = (text, level) => line(`new${++n}`, text, level);
    const lines = [line("a", "Walk "), line("b", "Read"), line("c", "")];
    expect(adoptLines(lines, ["Walk", "\tDhun"], create)).toEqual([
      line("a", "Walk "),
      line("new1", "Dhun", 1),
      line("c", ""),
    ]);
    // Never without a line to write on
    expect(adoptLines([line("a", "Walk")], [], create)).toEqual([line("new2", "")]);
  });
});
