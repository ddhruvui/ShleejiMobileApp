import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import AddTaskModal from "../components/AddTaskModal";
import { dateShortcuts } from "../components/EcdPicker";

describe("AddTaskModal", () => {
  it("is titled with its header and needs a name before Add task works", () => {
    const onConfirm = jest.fn();
    render(<AddTaskModal visible headerName="Work" onConfirm={onConfirm} onCancel={() => {}} />);
    expect(screen.getByText("in Work")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("starts from a copied task's name, notes and schedule", () => {
    const onConfirm = jest.fn();
    render(
      <AddTaskModal
        visible
        headerName="Work"
        initial={{
          name: "Status update",
          notes: "**Wins** first",
          ecd: { type: "day_of_month", value: [1, 15] },
        }}
        onConfirm={onConfirm}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByLabelText("Task name").props.value).toBe("Status update");
    expect(screen.getByLabelText("Notes").props.value).toBe("**Wins** first");
    expect(screen.getByRole("tab", { name: "Monthly" })).toBeSelected();
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith({
      name: "Status update",
      notes: "**Wins** first",
      ecd: { type: "day_of_month", value: [1, 15] },
    });
  });

  it("keeps a copied one-time date and lets the copy be edited before adding", () => {
    const onConfirm = jest.fn();
    render(
      <AddTaskModal
        visible
        headerName="Work"
        initial={{ name: "Ship it", notes: "", ecd: { type: "date", value: "2027-01-04" } }}
        onConfirm={onConfirm}
        onCancel={() => {}}
      />,
    );
    fireEvent.changeText(screen.getByLabelText("Task name"), "Ship it again");
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith({
      name: "Ship it again",
      notes: "",
      ecd: { type: "date", value: "2027-01-04" },
    });
  });

  it("adds an undated task by default", () => {
    const onConfirm = jest.fn();
    render(<AddTaskModal visible headerName="Work" onConfirm={onConfirm} onCancel={() => {}} />);
    fireEvent.changeText(screen.getByLabelText("Task name"), "  Draft OKRs  ");
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith({ name: "Draft OKRs", notes: "", ecd: null });
  });

  it("shows weekday buttons as three-letter names, like the web app", () => {
    render(<AddTaskModal visible headerName="Work" onConfirm={() => {}} onCancel={() => {}} />);
    fireEvent.press(screen.getByRole("tab", { name: "Weekly" }));
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
      expect(screen.getByText(day)).toBeTruthy();
    }
    expect(screen.queryByText("Mo")).toBeNull();
  });

  it("uses the Tomorrow shortcut for a one-time date", () => {
    const onConfirm = jest.fn();
    render(<AddTaskModal visible headerName="Work" onConfirm={onConfirm} onCancel={() => {}} />);
    fireEvent.changeText(screen.getByLabelText("Task name"), "Ship it");
    fireEvent.press(screen.getByRole("tab", { name: "Date" }));
    fireEvent.press(screen.getByRole("button", { name: "Tomorrow" }));
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ ecd: { type: "date", value: dateShortcuts()[1].value } }),
    );
  });

  it("builds a weekly schedule from the day buttons", () => {
    const onConfirm = jest.fn();
    render(<AddTaskModal visible headerName="Work" onConfirm={onConfirm} onCancel={() => {}} />);
    fireEvent.changeText(screen.getByLabelText("Task name"), "Status update");
    fireEvent.press(screen.getByRole("tab", { name: "Weekly" }));
    fireEvent.press(screen.getByRole("button", { name: "Fri" }));
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ ecd: { type: "day_of_week", value: ["Fri", "Mon"] } }),
    );
  });

  it("bolds and underlines the selected notes text", () => {
    const onConfirm = jest.fn();
    render(<AddTaskModal visible headerName="Work" onConfirm={onConfirm} onCancel={() => {}} />);
    fireEvent.changeText(screen.getByLabelText("Task name"), "Write report");
    const notes = screen.getByLabelText("Notes");
    fireEvent.changeText(notes, "Ship the report today");
    expect(screen.getByText("Select text, then tap B or U to style it")).toBeTruthy();

    fireEvent(notes, "selectionChange", { nativeEvent: { selection: { start: 9, end: 15 } } });
    fireEvent.press(screen.getByRole("button", { name: "Bold" }));
    expect(screen.getByLabelText("Notes").props.value).toBe("Ship the **report** today");

    fireEvent(screen.getByLabelText("Notes"), "selectionChange", {
      nativeEvent: { selection: { start: 20, end: 25 } },
    });
    fireEvent.press(screen.getByRole("button", { name: "Underline" }));
    expect(screen.getByLabelText("Notes").props.value).toBe("Ship the **report** __today__");

    // A styled note shows a formatted preview instead of the hint
    expect(screen.getByLabelText("Preview: Ship the report today")).toBeTruthy();
    expect(screen.queryByText("Select text, then tap B or U to style it")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith({
      name: "Write report",
      notes: "Ship the **report** __today__",
      ecd: null,
    });
  });

  it("unmarks a style when the selection is already wrapped", () => {
    render(<AddTaskModal visible headerName="Work" onConfirm={() => {}} onCancel={() => {}} />);
    const notes = screen.getByLabelText("Notes");
    fireEvent.changeText(notes, "**Important** and __later__");

    // Selecting the text inside the markers…
    fireEvent(notes, "selectionChange", { nativeEvent: { selection: { start: 2, end: 11 } } });
    fireEvent.press(screen.getByRole("button", { name: "Bold" }));
    expect(screen.getByLabelText("Notes").props.value).toBe("Important and __later__");

    // …or the markers themselves both remove them
    fireEvent(screen.getByLabelText("Notes"), "selectionChange", {
      nativeEvent: { selection: { start: 14, end: 23 } },
    });
    fireEvent.press(screen.getByRole("button", { name: "Underline" }));
    expect(screen.getByLabelText("Notes").props.value).toBe("Important and later");
    expect(screen.queryByLabelText(/^Preview:/)).toBeNull();
  });
});
