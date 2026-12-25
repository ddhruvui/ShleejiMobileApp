import React from "react";
import { Modal } from "react-native";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react-native";
import TaskCard, { resolveEcd } from "../components/TaskCard";
import { addDaysToDateKey, todayDateKey } from "../utils/ecd";

const today = todayDateKey();

function setup(taskOverrides = {}, props = {}) {
  const handlers = {
    onToggleDone: jest.fn(),
    onEdit: jest.fn(),
    onDelete: jest.fn(),
  };
  const task = {
    _id: "t1",
    name: "Review Q4 roadmap",
    done: false,
    notes: "Infra first",
    ecd: { type: "date", value: today },
    ...taskOverrides,
  };
  render(<TaskCard task={task} {...handlers} {...props} />);
  return { task, ...handlers };
}

describe("resolveEcd", () => {
  it("labels today, tomorrow and overdue with matching tones", () => {
    expect(resolveEcd({ ecd: { type: "date", value: today } })).toMatchObject({
      label: "Today",
      tone: "primary",
    });
    expect(
      resolveEcd({ ecd: { type: "date", value: addDaysToDateKey(today, 1) } }).label,
    ).toBe("Tomorrow");
    const overdue = resolveEcd({ ecd: { type: "date", value: "2026-11-07" } }, "2026-11-09");
    expect(overdue).toMatchObject({ label: "Overdue · 11/07", tone: "danger" });
  });

  it("never calls a finished task overdue", () => {
    const r = resolveEcd({ done: true, ecd: { type: "date", value: "2026-11-07" } }, "2026-11-09");
    expect(r).toMatchObject({ label: "11/07", tone: "neutral" });
  });

  it("marks recurring tasks without listing their days, and shows nothing for undated tasks", () => {
    const daily = resolveEcd({ ecd: { type: "day_of_week", value: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] } });
    expect(daily).toMatchObject({ label: "Today", tone: "primary", icon: "repeat", schedule: "Daily" });
    const monthly = resolveEcd({ ecd: { type: "day_of_month", value: [15, 1] } }, "2026-11-09");
    expect(monthly.schedule).toBe("1st, 15th");
    expect(monthly.label).not.toMatch(/1st|15th/);
    expect(resolveEcd({ done: true, ecd: { type: "day_of_month", value: [15, 1] } }).label).toBe("Repeats");
    expect(resolveEcd({ ecd: null })).toBeNull();
  });
});

describe("TaskCard", () => {
  it("shows the name, due label and notes", () => {
    setup();
    expect(screen.getByText("Review Q4 roadmap")).toBeTruthy();
    expect(screen.getByText("Today")).toBeTruthy();
    expect(screen.getByText("Infra first")).toBeTruthy();
  });

  it("shows the name and notes in full, like the web app (no line clamp)", () => {
    setup();
    expect(screen.getByText("Review Q4 roadmap").props.numberOfLines).toBeUndefined();
    expect(screen.getByText("Infra first").props.numberOfLines).toBeUndefined();
  });

  it("renders bold and underlined notes without the markers", () => {
    setup({ notes: "**Infra** first, __then__ UI" });
    expect(screen.getByText("Infra first, then UI")).toBeTruthy();
    expect(screen.queryByText(/\*\*|__/)).toBeNull();
    expect(screen.getByText("Infra")).toHaveStyle({ fontWeight: "700" });
    expect(screen.getByText("then")).toHaveStyle({ textDecorationLine: "underline" });
  });

  it("keeps checkbox and ⋯ outside the row button so screen readers reach them", () => {
    setup();
    const row = screen.getByTestId("task-t1");
    expect(within(row).queryByRole("checkbox")).toBeNull();
    expect(within(row).queryByLabelText("More actions for Review Q4 roadmap")).toBeNull();
  });

  it("toggles done from its own checkbox", () => {
    const { onToggleDone } = setup();
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Review Q4 roadmap" as done' }));
    expect(onToggleDone).toHaveBeenCalledWith("t1");
  });

  it("opens the edit sheet when the row is tapped and saves through onEdit", async () => {
    const { onEdit } = setup();
    fireEvent.press(screen.getByTestId("task-t1"));
    expect(screen.getByText("Edit task")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Task name"), "Review Q4 plan");
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onEdit).toHaveBeenCalledWith(
      "t1",
      expect.objectContaining({ name: "Review Q4 plan", ecd: { type: "date", value: today } }),
    );
  });

  it("runs Delete from the ⋯ menu", async () => {
    const { onDelete } = setup();
    fireEvent.press(screen.getByLabelText("More actions for Review Q4 roadmap"));
    fireEvent.press(screen.getByRole("button", { name: "Delete task" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("t1"));
  });

  it("runs Copy task from the ⋯ menu with the whole task", async () => {
    const onCopy = jest.fn();
    const { task } = setup({}, { onCopy });
    fireEvent.press(screen.getByLabelText("More actions for Review Q4 roadmap"));
    fireEvent.press(screen.getByRole("button", { name: "Copy task" }));
    await waitFor(() => expect(onCopy).toHaveBeenCalledWith(task));
  });

  it("offers Copy task only when the screen handles it", () => {
    setup();
    fireEvent.press(screen.getByLabelText("More actions for Review Q4 roadmap"));
    expect(screen.queryByRole("button", { name: "Copy task" })).toBeNull();
  });

  it("hides Copy task on a goal-managed habit", () => {
    setup({ name: "Walk 20 min" }, { goalManaged: true, onCopy: jest.fn() });
    fireEvent.press(screen.getByLabelText("More actions for Walk 20 min"));
    expect(screen.queryByRole("button", { name: "Copy task" })).toBeNull();
  });

  it("moves by its grip, not the ⋯ menu", () => {
    setup();
    fireEvent.press(screen.getByLabelText("More actions for Review Q4 roadmap"));
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
  });

  it("shows the grip only when its list wires up reordering", () => {
    setup();
    expect(screen.queryByTestId("grip-t1")).toBeNull();
  });

  it("puts the grip before the checkbox, as a control of its own", () => {
    setup(
      {},
      { reorder: { lifted: false, gripProps: { accessible: true, accessibilityLabel: "Reorder Review Q4 roadmap" } } },
    );
    const grip = screen.getByTestId("grip-t1");
    expect(grip.props.accessibilityLabel).toBe("Reorder Review Q4 roadmap");
    expect(screen.getByRole("checkbox", { name: 'Mark "Review Q4 roadmap" as done' })).toBeTruthy();
  });

  it("locks name and schedule for goal-managed habits", () => {
    setup(
      { name: "Walk 20 min", ecd: { type: "day_of_week", value: ["Mon", "Wed"] } },
      { goalManaged: true, streak: { current: 5, longest: 9 } },
    );
    expect(
      screen.getByLabelText(
        "Current streak: 5 scheduled days in a row (best 9), counting only Mon, Wed",
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId("task-t1"));
    expect(screen.getByLabelText("Task name").props.editable).toBe(false);
    expect(screen.getByText("↻ Mon, Wed, for life")).toBeTruthy();
  });

  it("offers a missed habit day as a make-up from the ⋯ menu, behind a confirm", async () => {
    const onMakeUp = jest.fn();
    setup(
      { name: "Walk 20 min", ecd: { type: "day_of_week", value: ["Mon", "Wed"] } },
      {
        goalManaged: true,
        streak: { current: 0, longest: 4, makeUp: { dueDate: "2026-11-30", restores: 4 } },
        onMakeUp,
      },
    );
    // The row hints at it without becoming a nested control…
    expect(
      screen.getByLabelText(
        "Missed Mon: can be made up from the more actions menu to keep a 4-day streak",
      ),
    ).toBeTruthy();

    // …and a streak of nothing has no flame to show
    expect(screen.queryByLabelText(/^Current streak/)).toBeNull();

    // …and the action itself lives in the menu, first
    fireEvent.press(screen.getByLabelText("More actions for Walk 20 min"));
    fireEvent.press(screen.getByRole("button", { name: "Make up Mon" }));
    expect(await screen.findByText("Make up Mon?")).toBeTruthy();
    expect(onMakeUp).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole("button", { name: "I made it up" }));
    expect(onMakeUp).toHaveBeenCalledWith("t1");
  });

  it("cancelling the make-up confirm records nothing", async () => {
    const onMakeUp = jest.fn();
    setup(
      { name: "Walk 20 min", ecd: { type: "day_of_week", value: ["Mon", "Wed"] } },
      {
        streak: { current: 0, longest: 4, makeUp: { dueDate: "2026-11-30", restores: 4 } },
        onMakeUp,
      },
    );
    fireEvent.press(screen.getByLabelText("More actions for Walk 20 min"));
    fireEvent.press(screen.getByRole("button", { name: "Make up Mon" }));
    await screen.findByText("Make up Mon?");
    fireEvent.press(screen.getAllByRole("button", { name: "Cancel" }).pop());
    expect(onMakeUp).not.toHaveBeenCalled();
  });

  describe("ticking a habit with a missed day open", () => {
    const habit = { name: "Walk 20 min", ecd: { type: "day_of_week", value: ["Mon", "Wed"] } };
    const open = { current: 0, longest: 4, makeUp: { dueDate: "2026-11-30", restores: 4 } };

    it("asks to make up the day too, then ticks and makes it up", async () => {
      const onMakeUp = jest.fn();
      const { onToggleDone } = setup(habit, { streak: open, onMakeUp });
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Walk 20 min" as done' }));
      expect(screen.getByText("Did you do Mon's too?")).toBeTruthy();
      expect(onToggleDone).not.toHaveBeenCalled();

      fireEvent.press(screen.getByRole("button", { name: "Yes, I did both" }));
      await waitFor(() => expect(onMakeUp).toHaveBeenCalledWith("t1"));
      expect(onToggleDone).toHaveBeenCalledWith("t1");
    });

    it("ticks only on No, just today", () => {
      const onMakeUp = jest.fn();
      const { onToggleDone } = setup(habit, { streak: open, onMakeUp });
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Walk 20 min" as done' }));
      fireEvent.press(screen.getByRole("button", { name: "No, just today" }));
      expect(onToggleDone).toHaveBeenCalledWith("t1");
      expect(onMakeUp).not.toHaveBeenCalled();
    });

    it("does nothing when the dialog is dismissed", () => {
      const onMakeUp = jest.fn();
      const { onToggleDone } = setup(habit, { streak: open, onMakeUp });
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Walk 20 min" as done' }));
      fireEvent(screen.UNSAFE_getAllByType(Modal).find((m) => m.props.visible), "requestClose");
      expect(onToggleDone).not.toHaveBeenCalled();
      expect(onMakeUp).not.toHaveBeenCalled();
      expect(screen.queryByText("Did you do Mon's too?")).toBeNull();
    });

    it("unticks a done habit without asking", () => {
      const { onToggleDone } = setup({ ...habit, done: true }, { streak: open, onMakeUp: jest.fn() });
      fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Walk 20 min" as not done' }));
      expect(onToggleDone).toHaveBeenCalledWith("t1");
      expect(screen.queryByText("Did you do Mon's too?")).toBeNull();
    });
  });

  it("offers no make-up when nothing is open", () => {
    setup(
      { name: "Walk 20 min", ecd: { type: "day_of_week", value: ["Mon", "Wed"] } },
      { streak: { current: 3, longest: 4, makeUp: null }, onMakeUp: jest.fn() },
    );
    expect(screen.queryByLabelText(/can be made up/)).toBeNull();
    fireEvent.press(screen.getByLabelText("More actions for Walk 20 min"));
    expect(screen.queryByRole("button", { name: /Make up/ })).toBeNull();
  });

  it("keeps the card plain for goal tasks and names the goal in the edit sheet", () => {
    setup({ notes: 'Step towards "Improve Health"' }, { origin: { kind: "goal" } });
    expect(screen.queryByLabelText(/From a/)).toBeNull();
    // The old placeholder note is hidden on the card…
    expect(screen.queryByText(/Step towards/)).toBeNull();
    fireEvent.press(screen.getByTestId("task-t1"));
    expect(screen.getByLabelText("From a goal")).toBeTruthy();
    // …and doesn't pre-fill the notes field either
    expect(screen.queryByDisplayValue(/Step towards/)).toBeNull();
  });

  it("names the project in the edit sheet for project tasks", () => {
    setup(
      { notes: "use the v2 API key" },
      { origin: { kind: "project", name: "Stock Bot" } },
    );
    expect(screen.getByText("use the v2 API key")).toBeTruthy();
    fireEvent.press(screen.getByTestId("task-t1"));
    expect(screen.getByLabelText("From project Stock Bot")).toBeTruthy();
  });

  it("shows no origin, and keeps the notes, for ordinary tasks", () => {
    setup({ notes: 'Step towards "something"' });
    expect(screen.getByText('Step towards "something"')).toBeTruthy();
    fireEvent.press(screen.getByTestId("task-t1"));
    expect(screen.queryByLabelText(/^From /)).toBeNull();
  });

  it("renders no notes line when the task has no notes", () => {
    setup({ notes: "" });
    expect(screen.getByText("Review Q4 roadmap")).toBeTruthy();
    expect(screen.queryByText("Infra first")).toBeNull();
  });

  it("shows only the repeat badge, not the days, for a recurring task", () => {
    setup({ notes: "", ecd: { type: "day_of_month", value: [15, 1] } });
    expect(screen.queryByText(/1st|15th/)).toBeNull();
  });
});
