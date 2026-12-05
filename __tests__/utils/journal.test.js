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
} from "../../utils/journal";

const blank = { habits: [], shortTasks: [], longTasks: [], notes: "" };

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
  it("lists the three pointer sections in order", () => {
    expect(JOURNAL_SECTIONS.map((s) => s.key)).toEqual(["habits", "shortTasks", "longTasks"]);
  });

  it("drops blank lines and blank notes", () => {
    expect(
      pageBody({ habits: ["Walk", "", "  ** **"], shortTasks: [""], longTasks: ["Tax"], notes: "  " }),
    ).toEqual({ habits: ["Walk"], shortTasks: [], longTasks: ["Tax"], notes: "" });
  });

  it("isPageEmpty", () => {
    expect(isPageEmpty({ ...blank, habits: [""] })).toBe(true);
    expect(isPageEmpty({ ...blank, notes: "x" })).toBe(false);
    expect(isPageEmpty({ ...blank, longTasks: ["Tax"] })).toBe(false);
  });
});
