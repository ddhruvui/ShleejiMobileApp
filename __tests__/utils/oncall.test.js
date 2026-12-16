import {
  bridgesNight,
  formatTime,
  parseTimeInput,
  copyRange,
  daysBetween,
  endDateFor,
  extraDays,
  isActive,
  minutesLeft,
  onCallAgenda,
  parseQuickAdd,
  rangeEndOf,
  shiftEnd,
  shiftEndDate,
  shiftMinutes,
  untilLabel,
} from "../../utils/oncall";

// Mon Nov 9 2026, 17:48 local — the same moment the web FE's tests use.
const NOW = new Date(2026, 10, 9, 17, 48);

const shift = (date, start, end, extra = {}) => ({ date, start, end, ...extra });

describe("multi-day on-call shifts (mirrors the web FE's utils/oncall)", () => {
  it("measures a shift across the days to its endDate", () => {
    const weekend = shift("2026-12-18", "18:00", "09:00", { endDate: "2026-12-21" });
    expect(shiftMinutes(weekend)).toBe(3 * 1440 - 540);
    expect(extraDays(weekend)).toBe(3);
    expect(shiftEndDate(weekend)).toBe("2026-12-21");
    const end = shiftEnd(weekend);
    expect([end.getDate(), end.getHours()]).toEqual([21, 9]);
    // An endDate on the same day does not wrap past midnight
    expect(
      shiftMinutes(shift("2026-12-18", "22:00", "06:00", { endDate: "2026-12-18" })),
    ).toBe(0);
  });

  it("keeps the old rules for a shift stored without an endDate", () => {
    expect(shiftMinutes({ start: "22:00", end: "06:00" })).toBe(480);
    expect(shiftEndDate(shift("2026-12-31", "22:00", "06:00"))).toBe("2027-01-01");
    expect(shiftEndDate(shift("2026-11-12", "09:00", "24:00"))).toBe("2026-11-12");
    expect(extraDays({ start: "09:00", end: "24:00" })).toBe(0);
  });

  it("maps a shift to the sheet's date range and back", () => {
    expect(rangeEndOf(shift("2026-11-12", "22:00", "06:00"))).toBe("2026-11-12");
    expect(
      rangeEndOf(shift("2026-11-12", "09:00", "09:00", { endDate: "2026-11-13" })),
    ).toBe("2026-11-13");
    expect(endDateFor("2026-11-12", "2026-11-12", "22:00", "06:00")).toBe("2026-11-13");
    expect(endDateFor("2026-11-12", "2026-11-12", "09:00", "22:00")).toBe("2026-11-12");
    expect(endDateFor("2026-12-18", "2026-12-21", "18:00", "09:00")).toBe("2026-12-21");
  });

  it("starts a copy the day after the copied range, keeping its length", () => {
    expect(copyRange(shift("2026-11-12", "22:00", "06:00"))).toEqual({
      date: "2026-11-13",
      rangeEnd: "2026-11-13",
    });
    expect(
      copyRange(shift("2026-12-18", "09:00", "22:00", { endDate: "2026-12-20" })),
    ).toEqual({ date: "2026-12-21", rangeEnd: "2026-12-23" });
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
  });

  it("parses a range of days in quick add", () => {
    expect(parseQuickAdd("12/18-12/21 18-9", NOW)).toEqual({
      date: "2026-12-18",
      rangeEnd: "2026-12-21",
      start: "18:00",
      end: "09:00",
      type: "primary",
    });
    expect(parseQuickAdd("11/16 9-22", NOW)).toMatchObject({
      date: "2026-11-16",
      rangeEnd: "2026-11-16",
    });
    expect(parseQuickAdd("12/30-1/2 9-17", NOW).rangeEnd).toBe("2027-01-02");
    expect(parseQuickAdd("11/16 9-9", NOW)).toBeNull();
  });

  it("words when a running shift ends and keeps an old multi-day shift on", () => {
    expect(untilLabel(shift("2026-11-09", "09:00", "22:00"), NOW)).toBe("10 PM");
    expect(untilLabel(shift("2026-11-09", "09:00", "24:00"), NOW)).toBe("midnight");
    expect(untilLabel(shift("2026-11-09", "17:00", "06:00"), NOW)).toBe("Tomorrow 6 AM");
    const week = shift("2026-11-05", "18:00", "09:00", { endDate: "2026-11-12" });
    expect(isActive(week, NOW)).toBe(true);
    expect(untilLabel(week, NOW)).toBe("Thu 11/12 9 AM");
    expect(minutesLeft(week, NOW)).toBe(2 * 1440 + 15 * 60 + 12);
  });

  it("hides the gap for the night between shifts on consecutive dates", () => {
    expect(bridgesNight(new Date(2026, 10, 16, 22), new Date(2026, 10, 17, 9))).toBe(true);
    // A "24:00" end is still its own day
    expect(bridgesNight(new Date(2026, 10, 17, 0), new Date(2026, 10, 17, 9))).toBe(true);
    expect(bridgesNight(new Date(2026, 10, 16, 12), new Date(2026, 10, 16, 14))).toBe(false);
    expect(bridgesNight(new Date(2026, 10, 16, 22), new Date(2026, 10, 18, 9))).toBe(false);

    const kinds = onCallAgenda(
      [
        shift("2026-11-16", "09:00", "22:00"),
        shift("2026-11-17", "09:00", "22:00"),
        shift("2026-11-17", "23:00", "24:00"),
      ],
      NOW,
    ).items.map((i) => i.kind);
    expect(kinds).toEqual(["gap", "shift", "shift", "gap", "shift"]);
  });

  it("shows times on the 12-hour clock", () => {
    expect(formatTime("22:00")).toBe("10 PM");
    expect(formatTime("09:30")).toBe("9:30 AM");
    expect(formatTime("12:00")).toBe("12 PM");
    expect(formatTime("00:00")).toBe("12 AM");
    expect(formatTime("24:00")).toBe("12 AM");
  });

  it("reads typed times on either clock", () => {
    expect(parseTimeInput("10 PM")).toBe("22:00");
    expect(parseTimeInput("9:30am")).toBe("09:30");
    expect(parseTimeInput("10p")).toBe("22:00");
    expect(parseTimeInput("12 AM")).toBe("00:00");
    expect(parseTimeInput("12 pm")).toBe("12:00");
    expect(parseTimeInput("22:00")).toBe("22:00");
    expect(parseTimeInput("24:00", true)).toBe("24:00");
    expect(parseTimeInput("24:00")).toBeNull();
    for (const bad of ["13 pm", "0 am", "9:75 am", "noon", ""]) {
      expect(parseTimeInput(bad)).toBeNull();
    }
  });

  it("takes am/pm in quick add", () => {
    expect(parseQuickAdd("11/16 10am-10pm s", NOW)).toMatchObject({
      start: "10:00",
      end: "22:00",
      type: "secondary",
    });
    expect(parseQuickAdd("12/18-12/21 6pm-9am", NOW)).toMatchObject({
      start: "18:00",
      end: "09:00",
      rangeEnd: "2026-12-21",
    });
    expect(parseQuickAdd("11/16 13pm-10pm", NOW)).toBeNull();
  });
});
