// Mirrors the web FE's src/utils/counts.test.ts.
import {
  afterCountDeleted,
  averageLine,
  countText,
  countsFor,
  isCountable,
  malaText,
  parseCount,
  plotRange,
  summarizeCounts,
  totalOn,
  withCountText,
} from "../../utils/counts";

const DAY = "2026-12-24";
let id = 0;
const count = (n, minutes, over = {}) => ({
  _id: `c${++id}`,
  date: DAY,
  habitName: "Dhun",
  count: n,
  minutes,
  source: "app",
  createdAt: "",
  updatedAt: "",
  ...over,
});

describe("the ten-minute average", () => {
  it("never sees a day's total, however long it took", () => {
    const counts = [count(780, 10), count(790, 10), count(9000, null)];
    expect(summarizeCounts(countsFor(counts, "dhun "))).toEqual({
      counted: 2,
      average: 785,
      lowest: 780,
      highest: 790,
    });
    expect(totalOn(counts, "Dhun", DAY)).toBe(9000);
  });

  it("is unknown, not zero, without counts", () => {
    expect(summarizeCounts([])).toBeNull();
  });

  it("reads as a sentence and fits on its plot", () => {
    const summary = summarizeCounts([count(785, 10)]);
    expect(averageLine(summary)).toBe("About 785 in 10 minutes, from 1 count.");
    const { from, to } = plotRange(summary);
    expect(from).toBeLessThan(785);
    expect(to).toBeGreaterThan(785);
  });
});

describe("isCountable", () => {
  it("is a Dhun habit, or one counted before", () => {
    expect(isCountable("10 Min Heartfelt Dhun", [])).toBe(true);
    expect(isCountable("Read", [])).toBe(false);
    expect(isCountable("Read", [count(1, null, { habitName: "read" })])).toBe(true);
  });
});

describe("parseCount", () => {
  it("takes whole numbers above zero, with or without commas", () => {
    expect(["785", " 2,400 ", "0", "-3", "7.5", "abc", ""].map(parseCount)).toEqual([
      785, 2400, null, null, null, null, null,
    ]);
  });
});

describe("a total in malas", () => {
  it("is full malas and the count left over, without a zero part", () => {
    expect([0, 1, 56, 108, 109, 5400, 7400, 125000].map(malaText)).toEqual([
      "0 counts",
      "1 count",
      "56 counts",
      "1 mala",
      "1 mala, 1 count",
      "50 malas",
      "68 malas, 56 counts",
      "1,157 malas, 44 counts",
    ]);
  });
});

describe("beside the habit in the Journal", () => {
  it("names both numbers, so they can't be mixed up", () => {
    const counts = [count(2400, null), count(785, 10)];
    expect(countText(counts, "Dhun", DAY)).toBe("2,400 total · 785 in 10 min");
    expect(countText(counts, "Dhun", "2026-12-23")).toBe("");
  });

  it("replaces its own earlier text and keeps what the user wrote", () => {
    expect(withCountText("2,000 total · slow day", "2,400 total", [])).toBe(
      "slow day · 2,400 total",
    );
    expect(withCountText("780", "780 and 790 in 10 min", [780, 790])).toBe(
      "780 and 790 in 10 min",
    );
    // A number that was never saved as a count stays
    expect(withCountText("300", "2,400 total", [])).toBe("300 · 2,400 total");
  });
});

describe("several totals in one day", () => {
  it("adds up everything saved that day, and only that day", () => {
    const counts = [
      count(2400, null),
      count(600, null),
      count(100, null),
      count(50, null, { date: "2026-12-23" }),
    ];
    expect(totalOn(counts, "Dhun", DAY)).toBe(3100);
    expect(totalOn(counts, "Dhun", "2026-12-22")).toBe(0);
    expect(countText(counts, "Dhun", DAY)).toBe("3,100 total");
  });

  it("corrects the Journal line when one is deleted, and only a line it wrote", () => {
    expect(afterCountDeleted("slow day · 3,100 total", "2,500 total")).toBe(
      "slow day · 2,500 total",
    );
    expect(afterCountDeleted("1 total · 780 in 10 min", "780 in 10 min")).toBe("780 in 10 min");
    expect(afterCountDeleted("1 total", "")).toBe("");
    // Typed by hand in the Journal: not this page's to change
    expect(afterCountDeleted("808, 786", "808 in 10 min")).toBe("808, 786");
    expect(afterCountDeleted("", "808 in 10 min")).toBe("");
  });
});
