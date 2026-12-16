import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import ProjectTaskModal from "../components/ProjectTaskModal";

afterEach(() => jest.useRealTimers());

describe("ProjectTaskModal", () => {
  it("defaults a new date to today's LOCAL date, even late in the evening", () => {
    // 23:30 local: a UTC-based default (toISOString) lands on tomorrow west of
    // UTC. The web FE defaults to todayDateKey(), which is local.
    jest.useFakeTimers({ now: new Date(2026, 10, 9, 23, 30, 0) });
    const onConfirm = jest.fn();
    render(
      <ProjectTaskModal visible projectName="Garden" onConfirm={onConfirm} onCancel={() => {}} />,
    );
    fireEvent.changeText(screen.getByLabelText("Task name"), "Plant bulbs");
    fireEvent.press(screen.getByRole("button", { name: "Date" }));
    expect(screen.getByRole("button", { name: "Today" })).toBeSelected();
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith({ name: "Plant bulbs", notes: "", date: "2026-11-09" });
  });

  it("submits from the keyboard's return key", () => {
    const onConfirm = jest.fn();
    render(
      <ProjectTaskModal visible projectName="Garden" onConfirm={onConfirm} onCancel={() => {}} />,
    );
    fireEvent.changeText(screen.getByLabelText("Task name"), "Weed");
    fireEvent(screen.getByLabelText("Task name"), "submitEditing");
    expect(onConfirm).toHaveBeenCalledWith({ name: "Weed", notes: "", date: null });
  });

  it("keeps the draft (and its formatting) when the parent re-renders with a fresh task object", () => {
    const props = { visible: true, projectName: "Garden", onConfirm: () => {}, onCancel: () => {} };
    const { rerender } = render(
      <ProjectTaskModal {...props} task={{ name: "Weed", notes: "beds", date: null }} />,
    );
    fireEvent.changeText(screen.getByLabelText("Notes"), "front **beds**");
    rerender(<ProjectTaskModal {...props} task={{ name: "Weed", notes: "beds", date: null }} />);
    expect(screen.getByLabelText("Notes").props.value).toBe("front **beds**");
  });
});
