import {
  clampMove,
  dropIndex,
  masonry,
  masonryAfterMove,
  moveBounds,
  rowPitch,
  rowShift,
  targetPriority,
  travel,
} from "../../utils/reorder";

// Mirrors the web FE's src/utils/reorder.test.ts.
// Three undone tasks, then two done ones
const DONE = [false, false, false, true, true];
// Rows of mixed height stacked with no gaps (a notes line makes one taller)
const ROWS = [
  { top: 0, height: 40 },
  { top: 40, height: 60 },
  { top: 100, height: 40 },
  { top: 140, height: 40 },
  { top: 180, height: 40 },
];

describe("moveBounds", () => {
  it("keeps an undone task among the undone ones", () => {
    expect(moveBounds(DONE, 1)).toEqual([0, 2]);
  });

  it("keeps a done task among the done ones", () => {
    expect(moveBounds(DONE, 3)).toEqual([3, 4]);
  });

  it("spans the whole list when nothing or everything is done", () => {
    expect(moveBounds([false, false, false], 0)).toEqual([0, 2]);
    expect(moveBounds([true, true], 1)).toEqual([0, 1]);
  });
});

describe("moveBounds with other group keys", () => {
  it("keeps a row inside its run of equal keys (Today: tasks by header)", () => {
    const headers = ["work", "work", "home", "home", "home", "car"];
    expect(moveBounds(headers, 0)).toEqual([0, 1]);
    expect(moveBounds(headers, 3)).toEqual([2, 4]);
    expect(moveBounds(headers, 5)).toEqual([5, 5]);
  });

  it("has no barrier when every row shares a key (headers, events)", () => {
    expect(moveBounds([0, 0, 0, 0], 2)).toEqual([0, 3]);
  });

  it("handles three groups (project tasks: dated, undated, done)", () => {
    const keys = ["dated", "dated", "undated", "done", "done"];
    expect(moveBounds(keys, 2)).toEqual([2, 2]);
    expect(clampMove(keys, 0, 4)).toBe(1);
    expect(clampMove(keys, 4, 0)).toBe(3);
  });
});

describe("clampMove", () => {
  it("stops an undone task above the first done one", () => {
    expect(clampMove(DONE, 0, 4)).toBe(2);
  });

  it("stops a done task below the last undone one", () => {
    expect(clampMove(DONE, 4, 0)).toBe(3);
  });

  it("leaves a move inside the group alone", () => {
    expect(clampMove(DONE, 2, 0)).toBe(0);
  });
});

describe("dropIndex", () => {
  it("stays put until the leading edge reaches a neighbour's midpoint", () => {
    expect(dropIndex(ROWS, DONE, 0, 29)).toBe(0);
    expect(dropIndex(ROWS, DONE, 0, 30)).toBe(1);
  });

  it("uses the top edge going up", () => {
    expect(dropIndex(ROWS, DONE, 2, -29)).toBe(2);
    expect(dropIndex(ROWS, DONE, 2, -30)).toBe(1);
  });

  it("lands on the end row when the drag is clamped there", () => {
    expect(dropIndex(ROWS, DONE, 2, travel(ROWS, 2, 0))).toBe(0);
    expect(dropIndex(ROWS, DONE, 0, travel(ROWS, 0, 2))).toBe(2);
  });

  it("never drops across the done/undone line", () => {
    expect(dropIndex(ROWS, DONE, 0, 500)).toBe(2);
    expect(dropIndex(ROWS, DONE, 4, -500)).toBe(3);
  });
});

describe("travel", () => {
  it("moves by the heights of the rows passed", () => {
    expect(travel(ROWS, 0, 2)).toBe(100);
    expect(travel(ROWS, 2, 0)).toBe(-100);
    expect(travel(ROWS, 1, 1)).toBe(0);
  });
});

describe("rowShift", () => {
  it("slides the passed rows the other way", () => {
    expect([0, 1, 2, 3].map((i) => rowShift(i, 0, 2, 40))).toEqual([0, -40, -40, 0]);
    expect([0, 1, 2, 3].map((i) => rowShift(i, 2, 0, 40))).toEqual([40, 40, 0, 0]);
  });
});

describe("rowPitch", () => {
  it("is the dragged row's height when rows touch", () => {
    expect(rowPitch(ROWS, 1)).toBe(60);
  });

  it("adds the gap between spaced rows", () => {
    const cards = [
      { top: 0, height: 100 },
      { top: 116, height: 80 },
    ];
    expect(rowPitch(cards, 1)).toBe(96);
  });
});

describe("targetPriority", () => {
  it("is the priority of the task now at the drop index", () => {
    expect(targetPriority([0, 1, 2, 3], 3)).toBe(3);
    expect(targetPriority([4, 5, 6], 0)).toBe(4);
  });
});

describe("masonry", () => {
  it("puts each item under the shorter column, by the heights on screen", () => {
    expect(masonry([200, 100, 100, 50], [230, 100, 120, 50])).toEqual([
      { column: 0, top: 0 },
      { column: 1, top: 0 },
      { column: 1, top: 100 },
      { column: 0, top: 230 },
    ]);
  });

  it("lays the items out again as if one had moved, listed in their old order", () => {
    expect(masonryAfterMove([200, 100, 100], [200, 100, 100], 1, 0)).toEqual([
      { column: 1, top: 0 },
      { column: 0, top: 0 },
      { column: 0, top: 100 },
    ]);
  });
});
