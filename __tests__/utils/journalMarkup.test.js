import {
  parseMarkup,
  serializeRuns,
  plainText,
  isBlankMarkup,
  toggleMarker,
} from "../../utils/journalMarkup";

// Parity cases with TaskAtHandFE src/utils/journalMarkup.test.ts (minus HTML).
describe("parseMarkup", () => {
  it("plain text is one unstyled run", () => {
    expect(parseMarkup("Dhun - 100ct")).toEqual([{ text: "Dhun - 100ct", b: false, u: false, s: false }]);
  });

  it("reads bold, underline and strike markers", () => {
    expect(parseMarkup("**a**__b__~~c~~")).toEqual([
      { text: "a", b: true, u: false, s: false },
      { text: "b", b: false, u: true, s: false },
      { text: "c", b: false, u: false, s: true },
    ]);
  });

  it("markers toggle, so styles can overlap in any order", () => {
    expect(parseMarkup("**a__b**c__")).toEqual([
      { text: "a", b: true, u: false, s: false },
      { text: "b", b: true, u: true, s: false },
      { text: "c", b: false, u: true, s: false },
    ]);
  });

  it("an unclosed marker runs to the end", () => {
    expect(parseMarkup("x **y")).toEqual([
      { text: "x ", b: false, u: false, s: false },
      { text: "y", b: true, u: false, s: false },
    ]);
  });

  it("backslash escapes a marker character and itself", () => {
    expect(plainText("\\*\\*not bold\\*\\* a\\\\b")).toBe("**not bold** a\\b");
  });

  it("single marker characters are literal", () => {
    expect(plainText("snake_case 2*3 ~5")).toBe("snake_case 2*3 ~5");
  });
});

describe("serializeRuns", () => {
  it.each([
    "Dhun - 100ct",
    "**Dhun** - 100ct",
    "__u__ and ~~s~~",
    "**b__bu__**",
    "a\\*\\*b",
    "back\\\\slash",
    "snake_case",
  ])("round-trips %s", (markup) => {
    expect(serializeRuns(parseMarkup(markup))).toBe(markup);
  });

  it("escapes marker characters that would be misread", () => {
    const runs = [
      { text: "a*", b: false, u: false, s: false },
      { text: "b", b: true, u: false, s: false },
    ];
    const out = serializeRuns(runs);
    expect(out).toBe("a\\***b**");
    expect(parseMarkup(out)).toEqual(runs);
  });

  it("closes open styles innermost-first at the end", () => {
    expect(serializeRuns([{ text: "x", b: true, u: true, s: false }])).toBe("**__x__**");
  });
});

describe("isBlankMarkup", () => {
  it("whitespace and bare markers are blank", () => {
    expect(isBlankMarkup("")).toBe(true);
    expect(isBlankMarkup("  **  ** ")).toBe(true);
    expect(isBlankMarkup("**a**")).toBe(false);
  });
});

describe("toggleMarker", () => {
  it("wraps the selected text", () => {
    expect(toggleMarker("Dhun - 100ct", { start: 0, end: 4 }, "b")).toEqual({
      text: "**Dhun** - 100ct",
      selection: { start: 2, end: 6 },
    });
  });

  it("unwraps when the marker sits just outside the selection", () => {
    expect(toggleMarker("**Dhun** - 100ct", { start: 2, end: 6 }, "b")).toEqual({
      text: "Dhun - 100ct",
      selection: { start: 0, end: 4 },
    });
  });

  it("unwraps when the selection includes the markers", () => {
    expect(toggleMarker("a __b__ c", { start: 2, end: 7 }, "u")).toEqual({
      text: "a b c",
      selection: { start: 2, end: 3 },
    });
  });

  it("an empty selection inserts a pair with the cursor between", () => {
    expect(toggleMarker("Gym", { start: 0, end: 0 }, "s")).toEqual({
      text: "~~~~Gym",
      selection: { start: 2, end: 2 },
    });
  });

  it("only unwraps the matching marker", () => {
    expect(toggleMarker("**x**", { start: 2, end: 3 }, "u").text).toBe("**__x__**");
  });

  it("clamps an out-of-range selection", () => {
    expect(toggleMarker("ab", { start: 5, end: 9 }, "b")).toEqual({
      text: "ab****",
      selection: { start: 4, end: 4 },
    });
  });

  it("produces markup that parses to the expected style", () => {
    const { text } = toggleMarker("Read Gita", { start: 5, end: 9 }, "u");
    expect(parseMarkup(text)).toEqual([
      { text: "Read ", b: false, u: false, s: false },
      { text: "Gita", b: false, u: true, s: false },
    ]);
  });
});
