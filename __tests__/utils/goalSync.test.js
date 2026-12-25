import { fetchOneStepStreaks, makeUpDayLabel, makeUpDayPhrase, streakFor } from "../../utils/goalSync";
import * as insightsApi from "../../api/insights";

jest.mock("../../api/insights", () => ({ getStats: jest.fn() }));
jest.mock("../../api/goals", () => ({ getAll: jest.fn(), update: jest.fn() }));

const habit = (over = {}) => ({
  taskName: "Walk 20 min",
  headerName: "One Step At A Time",
  currentStreak: 0,
  longestStreak: 4,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe("fetchOneStepStreaks", () => {
  it("carries the open make-up with the streak", async () => {
    insightsApi.getStats.mockResolvedValue({
      habits: [habit({ makeUp: { dueDate: "2026-11-30", restores: 5 } })],
    });
    const map = await fetchOneStepStreaks();
    expect(streakFor(map, " walk 20 MIN ")).toEqual({
      current: 0,
      longest: 4,
      makeUp: { dueDate: "2026-11-30", restores: 5 },
      results: [],
    });
  });

  it("reads a missing makeUp (older backend) as nothing open", async () => {
    insightsApi.getStats.mockResolvedValue({ habits: [habit()] });
    expect(streakFor(await fetchOneStepStreaks(), "Walk 20 min").makeUp).toBeNull();
  });

  it("returns null on failure so the badge simply hides", async () => {
    insightsApi.getStats.mockRejectedValue(new Error("offline"));
    expect(await fetchOneStepStreaks()).toBeNull();
  });
});

describe("makeUpDayLabel", () => {
  it("names the weekday of a YYYY-MM-DD date without a timezone shift", () => {
    expect(makeUpDayLabel("2026-11-30")).toBe("Mon");
    expect(makeUpDayLabel("2026-03-08")).toBe("Sun");
  });
});

describe("makeUpDayPhrase", () => {
  // Local Dec 17 2026, a Thursday
  const now = new Date(2026, 11, 17, 12);

  it("says yesterday for the day before now", () => {
    expect(makeUpDayPhrase("2026-12-16", now)).toBe("yesterday");
  });

  it("names the weekday for any other day", () => {
    expect(makeUpDayPhrase("2026-12-14", now)).toBe("Mon");
  });

  it("crosses a month boundary", () => {
    expect(makeUpDayPhrase("2026-11-30", new Date(2026, 11, 1, 9))).toBe("yesterday");
  });
});
