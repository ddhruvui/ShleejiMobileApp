import React from "react";
import { Modal } from "react-native";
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
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Water plants" as done' }));
    expect(onToggleDone).toHaveBeenCalledWith(TASKS[1]);
  });

  it("shows an empty state when nothing is due", () => {
    render(<TodayList tasks={[]} onToggleDone={jest.fn()} />);
    expect(screen.getByText("Nothing left for today.")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("heads the list with the lawn mower quote", () => {
    render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} />);
    expect(
      screen.getByText("“If you want to be a lawn mower, be the best lawn mower”"),
    ).toBeTruthy();
  });

  it("shows no restart line without a restart", () => {
    render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} />);
    expect(screen.queryByTestId("today-restart")).toBeNull();
    expect(screen.queryByText(/Restarted from/)).toBeNull();
  });

  it("shows the restart date in bold with the day and message, even when empty", () => {
    const restart = { dateLabel: "Dec 11, 2026", day: 3, message: "Keep going." };
    render(<TodayList tasks={[]} onToggleDone={jest.fn()} restart={restart} />);
    expect(screen.getByText(/Restarted from/)).toBeTruthy();
    const date = screen.getByText("Dec 11, 2026");
    expect(date).toHaveStyle({ fontWeight: "700" });
    expect(screen.getByText(" · Day 3")).toBeTruthy();
    expect(screen.getByText("Keep going.")).toBeTruthy();
    expect(screen.getByText("Nothing left for today.")).toBeTruthy();
  });

  describe("goal habits", () => {
    // 2026-11-30 is a Monday, and never "yesterday" for this suite
    const MAKE_UP = { dueDate: "2026-11-30", restores: 2 };
    const streakFor = (task) =>
      task._id === "b" ? { current: 0, longest: 3, makeUp: MAKE_UP } : undefined;

    it("shows the streak and the missed day on the habit's row only", () => {
      render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} streakFor={streakFor} />);
      expect(screen.getByLabelText("Current streak 0")).toBeTruthy();
      expect(screen.getByText("Missed Mon")).toBeTruthy();
      expect(screen.getAllByLabelText(/Current streak/)).toHaveLength(1);
    });

    it("says yesterday when the miss was yesterday", () => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const sf = (task) =>
        task._id === "b" ? { current: 0, longest: 3, makeUp: { dueDate: key, restores: 2 } } : undefined;
      render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} streakFor={sf} />);
      expect(screen.getByText("Missed yesterday")).toBeTruthy();
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Water plants" as done' }));
      expect(screen.getByText("Did you do yesterday's too?")).toBeTruthy();
    });

    it("ticks straight away when the task has no missed day open", () => {
      const onToggleDone = jest.fn();
      render(<TodayList tasks={TASKS} onToggleDone={onToggleDone} streakFor={streakFor} />);
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Pay rent" as done' }));
      expect(onToggleDone).toHaveBeenCalledWith(TASKS[0]);
      expect(screen.queryByText(/too\?/)).toBeNull();
    });

    it("asks whether the missed day was done too, and passes Yes on", () => {
      const onToggleDone = jest.fn();
      render(<TodayList tasks={TASKS} onToggleDone={onToggleDone} streakFor={streakFor} />);
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Water plants" as done' }));
      expect(onToggleDone).not.toHaveBeenCalled();
      expect(screen.getByText("Did you do Mon's too?")).toBeTruthy();
      expect(screen.getByText("Keeps your 🔥 2-day streak going")).toBeTruthy();

      fireEvent.press(screen.getByRole("button", { name: "Yes, I did both" }));
      expect(onToggleDone).toHaveBeenCalledWith(TASKS[1], true);
      expect(screen.queryByText("Did you do Mon's too?")).toBeNull();
    });

    it("ticks without a make-up on No, just today", () => {
      const onToggleDone = jest.fn();
      render(<TodayList tasks={TASKS} onToggleDone={onToggleDone} streakFor={streakFor} />);
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Water plants" as done' }));
      fireEvent.press(screen.getByRole("button", { name: "No, just today" }));
      expect(onToggleDone).toHaveBeenCalledWith(TASKS[1], false);
    });

    it("leaves the task alone when the dialog is dismissed", () => {
      const onToggleDone = jest.fn();
      render(<TodayList tasks={TASKS} onToggleDone={onToggleDone} streakFor={streakFor} />);
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Water plants" as done' }));
      // Android back / iOS dismiss — the same onCancel the backdrop calls
      fireEvent(screen.UNSAFE_getByType(Modal), "requestClose");
      expect(onToggleDone).not.toHaveBeenCalled();
      expect(screen.queryByText("Did you do Mon's too?")).toBeNull();
    });
  });
});
