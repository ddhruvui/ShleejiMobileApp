import {
  RESTART_MESSAGES,
  formatRestartDate,
  restartBanner,
  restartDay,
  restartMessage,
} from "../../utils/restart";

// Mirrors TaskAtHandFE src/utils/restart.test.ts.
describe("formatRestartDate", () => {
  it("formats a key as 'Mon D, YYYY' without zero-padding", () => {
    expect(formatRestartDate("2026-12-11")).toBe("Dec 11, 2026");
    expect(formatRestartDate("2027-01-05")).toBe("Jan 5, 2027");
  });
});

describe("restartDay", () => {
  it("is day 1 on the restart day itself", () => {
    expect(restartDay("2026-12-11", "2026-12-11")).toBe(1);
  });

  it("counts across month and year boundaries", () => {
    expect(restartDay("2026-11-30", "2026-12-02")).toBe(3);
    expect(restartDay("2026-12-31", "2027-01-01")).toBe(2);
  });

  it("never drops below 1 for a restart dated after today", () => {
    expect(restartDay("2026-12-12", "2026-12-11")).toBe(1);
  });
});

describe("restartMessage", () => {
  it("walks the list in order and wraps", () => {
    expect(restartMessage(1)).toBe(RESTART_MESSAGES[0]);
    expect(restartMessage(2)).toBe(RESTART_MESSAGES[1]);
    expect(restartMessage(RESTART_MESSAGES.length + 1)).toBe(RESTART_MESSAGES[0]);
  });
});

describe("restartBanner", () => {
  it("is null when there has never been a restart", () => {
    expect(restartBanner(null, "2026-12-11")).toBeNull();
    expect(restartBanner(undefined, "2026-12-11")).toBeNull();
  });

  it("carries the date label, day number and that day's message", () => {
    expect(restartBanner("2026-12-11", "2026-12-13")).toEqual({
      dateLabel: "Dec 11, 2026",
      day: 3,
      message: RESTART_MESSAGES[2],
    });
  });
});
