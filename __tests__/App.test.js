import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import { Appearance, StyleSheet } from "react-native";
import phoneScheme from "react-native/Libraries/Utilities/useColorScheme";
import AsyncStorage from "@react-native-async-storage/async-storage";
import App from "../App";
import { applyScheme, colors, tints, type } from "../theme";
import { THEME_STORAGE_KEY } from "../theme/useTheme";

jest.mock("../api/affirmations", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/calls", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/headers", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/vacations", () => ({
  getStatus: jest.fn(() => Promise.resolve({ onVacation: false })),
  getAll: jest.fn(() => Promise.resolve([])),
}));
jest.mock("../api/oncall", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../state/dreamPhotos", () => ({
  ...jest.requireActual("../state/dreamPhotos"),
  sync: jest.fn(() => Promise.resolve()),
}));
jest.mock("../api/restart", () => ({ getLatest: jest.fn(() => Promise.resolve(null)) }));
jest.mock("../api/goals", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/counts", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/lifeevents", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/reminders", () => ({ get: jest.fn(() => Promise.reject(new Error("offline"))) }));
jest.mock("../api/journal", () => ({
  getRange: jest.fn(() => Promise.resolve([])),
  get: jest.fn((date) =>
    Promise.resolve({ _id: null, date, habits: [], achieved: [], notes: "" }),
  ),
  save: jest.fn(() => Promise.resolve({})),
}));
jest.mock("../utils/goalSync", () => ({
  ...jest.requireActual("../utils/goalSync"),
  fetchOneStepStreaks: jest.fn(() => Promise.resolve(null)),
}));

jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: jest.fn(() => "light"),
}));

const tab = (name) => screen.getByRole("tab", { name });

describe("App", () => {
  it("opens on Today with six named tabs", async () => {
    render(<App />);
    expect(await screen.findByLabelText("Nothing due today")).toBeTruthy();
    for (const name of ["Today", "Tasks", "Goals", "Insights", "Journal", "More"]) {
      expect(tab(name)).toBeTruthy();
    }
    expect(screen.getAllByRole("tab")).toHaveLength(6);
    expect(tab("Today")).toBeSelected();
  });

  it("opens the Journal on today's blank page, and People from More", async () => {
    render(<App />);
    await screen.findByLabelText("Nothing due today");
    fireEvent.press(tab("Journal"));
    expect(await screen.findByRole("button", { name: "Habits line 1, empty" })).toBeTruthy();
    expect(tab("Journal")).toBeSelected();
    fireEvent.press(tab("More"));
    fireEvent.press(screen.getByRole("button", { name: "People" }));
    expect(await screen.findByText("No calls yet — add one!")).toBeTruthy();
    expect(tab("More")).toBeSelected();
  });
});

describe("Theme", () => {
  const LIGHT_BG = "#F1F6F4";
  const DARK_BG = "#0E1B22";
  /** The mark behind the open page's icon */
  const pillColour = () => StyleSheet.flatten(screen.getByTestId("tab-pill").props.style).backgroundColor;
  const choose = async (label) => {
    fireEvent.press(tab("More"));
    fireEvent.press(await screen.findByRole("button", { name: /^Theme: / }));
    fireEvent.press(await screen.findByRole("button", { name: label }));
    await waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(THEME_STORAGE_KEY, label.toLowerCase()),
    );
  };

  beforeEach(async () => {
    await AsyncStorage.clear();
    AsyncStorage.setItem.mockClear();
    jest.spyOn(Appearance, "setColorScheme").mockImplementation(() => {});
  });
  afterEach(() => {
    Appearance.setColorScheme.mockRestore();
    phoneScheme.mockReturnValue("light");
    applyScheme("light");
  });

  it("switches every style at once from More, and remembers the choice", async () => {
    const view = render(<App />);
    await screen.findByLabelText("Nothing due today");
    const lightPill = pillColour();
    await choose("Dark");
    expect(colors.bg).toBe(DARK_BG);
    expect(pillColour()).not.toBe(lightPill);
    // What is made from the colours follows them
    expect(type.body.color).toBe(colors.text);
    expect(tints[0].bg).toBe(colors.primarySoft);
    expect(Appearance.setColorScheme).toHaveBeenLastCalledWith("dark");
    expect(await AsyncStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    view.unmount();
    applyScheme("light");
    render(<App />);
    await screen.findByLabelText("Nothing due today");
    expect(colors.bg).toBe(DARK_BG);
    await choose("Light");
    expect(pillColour()).toBe(lightPill);
  });

  it("keeps the page open and what is typed on it", async () => {
    render(<App />);
    await screen.findByLabelText("Nothing due today");
    fireEvent.press(tab("Journal"));
    fireEvent.press(await screen.findByRole("button", { name: "Habits line 1, empty" }));
    fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
    await choose("Dark");
    expect(colors.bg).toBe(DARK_BG);
    expect(screen.getByLabelText("Habits line 1").props.value).toBe("Walk");
  });

  it("follows the phone until told otherwise", async () => {
    phoneScheme.mockReturnValue("dark");
    render(<App />);
    await screen.findByLabelText("Nothing due today");
    expect(colors.bg).toBe(DARK_BG);
    expect(Appearance.setColorScheme).toHaveBeenLastCalledWith("unspecified");
    await choose("Light");
    expect(colors.bg).toBe(LIGHT_BG);
  });

  it("opens without the saved choice when it can't be read", async () => {
    AsyncStorage.getItem.mockImplementationOnce(() => Promise.reject(new Error("busy")));
    render(<App />);
    await waitFor(() => expect(screen.getByLabelText("Nothing due today")).toBeTruthy());
    expect(colors.bg).toBe(LIGHT_BG);
  });
});
