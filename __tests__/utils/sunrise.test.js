// Mirrors the web FE's src/utils/sunrise.test.ts.
import {
  DAWN,
  FREE_DAY,
  beadPoint,
  dayTally,
  malaOf,
  plural,
  projectMoment,
  skyLine,
  skyWarmth,
  streakMoment,
  sunPoint,
} from "../../utils/sunrise";

describe("the sun", () => {
  it("waits at dawn, then sits on the last bead lit", () => {
    expect(sunPoint(0, 4)).toEqual(DAWN);
    expect(sunPoint(2, 4)).toEqual(beadPoint(1, 4));
    expect(sunPoint(4, 4)).toEqual(beadPoint(3, 4));
    expect(sunPoint(0, 0)).toEqual(FREE_DAY);
  });

  it("climbs with every bead and stays inside the sky", () => {
    const arc = Array.from({ length: 9 }, (_, i) => beadPoint(i, 9));
    for (let i = 1; i < arc.length; i++) {
      expect(arc[i].x).toBeGreaterThan(arc[i - 1].x);
      expect(arc[i].y).toBeGreaterThan(arc[i - 1].y);
    }
    expect(arc[8].x).toBeLessThan(100);
    expect(beadPoint(0, 1)).toEqual(arc[8]);
  });

  it("warms the sky up to a full day", () => {
    expect([skyWarmth(0, 4), skyWarmth(2, 4), skyWarmth(5, 4)]).toEqual([0, 0.5, 1]);
  });
});

describe("words", () => {
  it("says what is left, never what was missed", () => {
    expect(skyLine(0, 0)).toBe("Nothing is owed today.");
    expect(skyLine(0, 5)).toBe("5 to go. One tick starts the sunrise.");
    expect(skyLine(2, 5)).toBe("3 to go. The sun moves with every tick.");
    expect(skyLine(5, 5)).toBe("Everything you planned is done.");
  });

  it("counts habits and other work together", () => {
    expect(dayTally(0, 0)).toBe("");
    expect(dayTally(1, 0)).toBe("1 habit");
    expect(dayTally(5, 1)).toBe("5 habits and 1 other thing");
    expect(dayTally(1, 6)).toBe(
      "1 habit and 6 other things. A big work day counts too.",
    );
  });

  it("takes an irregular plural", () => {
    expect(plural(2, "miss", "misses")).toBe("2 misses");
    expect(plural(1, "miss", "misses")).toBe("1 miss");
  });
});

describe("moments", () => {
  it("come at milestones only, and name the next one", () => {
    expect(streakMoment("Dhun", 6)).toBeNull();
    expect(streakMoment("Dhun", 3)).toBeNull();
    expect(streakMoment("Dhun", 7)).toMatchObject({
      title: "7 days of Dhun",
      text: "You kept it going. Next stop: 14.",
      action: "beads",
    });
    expect(streakMoment("Dhun", 108)?.text).toContain("216");
    expect(streakMoment("Dhun", 216)?.text).toContain("324");
  });

  it("celebrates a finished project, early or not", () => {
    const project = { _id: "p1", name: "Shelves" };
    expect(projectMoment(project, 8, true)).toEqual({
      title: "Shelves is finished",
      text: "All 8 steps are done, the last one early. It stays with you.",
      action: "shelf",
      projectId: "p1",
    });
    expect(projectMoment(project, 1, false).text).toBe(
      "Its one step is done. It stays with you.",
    );
  });
});

describe("malaOf", () => {
  it("fills 108 beads, then starts the next round", () => {
    expect(malaOf(0)).toEqual({ lit: 0, full: 0 });
    expect(malaOf(43)).toEqual({ lit: 43, full: 0 });
    expect(malaOf(108)).toEqual({ lit: 108, full: 0 });
    expect(malaOf(109)).toEqual({ lit: 1, full: 1 });
  });
});
