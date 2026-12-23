import { journalGroups, journalText } from "../../utils/daySummary";

// Mirrors TaskAtHandFE src/utils/daySummary.test.ts.
const DAY = {
  date: "2026-12-16",
  timeZone: "America/New_York",
  taskCount: 2,
  groups: [
    { name: "Task At Hand", tasks: [{ taskId: "t1", name: "Readable dates" }] },
    { name: "I-140", tasks: [{ taskId: "t2", name: "Email BAL" }] },
  ],
  summary: null,
  stale: false,
};

const WRITTEN = [
  { name: "Task At Hand", lines: ["Web: made dates easier to read.", "Phone app: fixed a crash."] },
  { name: "I-140", lines: ["Contacted BAL."] },
];

describe("journalGroups", () => {
  it("uses the stored write-up when there is one", () => {
    const summary = { generatedAt: "2026-12-16T22:00:00Z", model: null, groups: WRITTEN };
    expect(journalGroups({ ...DAY, summary })).toEqual(WRITTEN);
  });

  it("falls back to the task names", () => {
    expect(journalGroups(DAY)).toEqual([
      { name: "Task At Hand", lines: ["Readable dates"] },
      { name: "I-140", lines: ["Email BAL"] },
    ]);
  });

  it("is empty before the day has loaded", () => {
    expect(journalGroups(null)).toEqual([]);
  });
});

describe("journalText", () => {
  it("lays the groups out as headings with dashed lines", () => {
    expect(journalText(WRITTEN)).toBe(
      "Task At Hand:\n- Web: made dates easier to read.\n- Phone app: fixed a crash.\n\nI-140:\n- Contacted BAL.",
    );
  });
});
