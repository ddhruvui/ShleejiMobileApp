import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import TodayList from "../components/TodayList";

const TASKS = [
  { _id: "a", headerId: "w", name: "Pay rent", done: false, notes: "by noon", ecd: { type: "date", value: "2026-06-01" } },
  { _id: "b", headerId: "h", name: "Water plants", done: false, notes: "", ecd: { type: "day_of_week", value: ["Wed"] } },
];

describe("TodayList", () => {
  it("shows each task as a checkbox and its name, and nothing else", () => {
    render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} />);
    expect(screen.getByText("Pay rent")).toBeTruthy();
    expect(screen.getByText("Water plants")).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText("by noon")).toBeNull();
    expect(screen.queryByText(/Repeats|Overdue|Today/)).toBeNull();
  });

  it("hands the ticked task to onToggleDone", () => {
    const onToggleDone = jest.fn();
    render(<TodayList tasks={TASKS} onToggleDone={onToggleDone} />);
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Water plants" done' }));
    expect(onToggleDone).toHaveBeenCalledWith(TASKS[1]);
  });

  it("shows an empty state when nothing is due", () => {
    render(<TodayList tasks={[]} onToggleDone={jest.fn()} />);
    expect(screen.getByText("Nothing left for today.")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });
});
