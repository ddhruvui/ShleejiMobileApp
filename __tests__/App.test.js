import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import App from "../App";

jest.mock("../api/affirmations", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/calls", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/headers", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../api/vacations", () => ({
  getStatus: jest.fn(() => Promise.resolve({ onVacation: false })),
  getAll: jest.fn(() => Promise.resolve([])),
}));
jest.mock("../api/oncall", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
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
