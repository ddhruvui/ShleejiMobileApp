import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import ProjectTaskModal from "../components/ProjectTaskModal";
import { apiFetch } from "../api/client";

jest.mock("../api/client", () => ({ apiFetch: jest.fn() }));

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

  // How the box itself behaves is covered in TaskSuggestBox.test.js
  it("fills a new task from the AI box, naming the project as its list", async () => {
    apiFetch.mockResolvedValue({ name: "Plant the bulbs", notes: "40 tulips\nBack bed" });
    const onConfirm = jest.fn();
    render(
      <ProjectTaskModal visible projectName="Garden" onConfirm={onConfirm} onCancel={() => {}} />,
    );
    fireEvent.changeText(
      screen.getByLabelText("Tell AI what you want to get done"),
      "bulbs, 40 tulips, back bed",
    );
    fireEvent.press(screen.getByRole("button", { name: "Suggest name and notes" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Task name").props.value).toBe("Plant the bulbs"),
    );
    const [path, options] = apiFetch.mock.calls[0];
    expect(path).toBe("/tasks/suggest");
    expect(JSON.parse(options.body).headerName).toBe("Garden");

    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith({
      name: "Plant the bulbs",
      notes: "40 tulips\nBack bed",
      date: null,
    });
  });

  it("offers the AI box on a copy, not when editing", () => {
    const props = { visible: true, projectName: "Garden", onConfirm: () => {}, onCancel: () => {} };
    const task = { name: "Weed", notes: "beds", date: null };
    const { unmount } = render(<ProjectTaskModal {...props} initial={task} />);
    expect(screen.getByLabelText("Tell AI what you want to get done")).toBeTruthy();
    unmount();
    render(<ProjectTaskModal {...props} task={task} />);
    expect(screen.queryByLabelText("Tell AI what you want to get done")).toBeNull();
  });
});
