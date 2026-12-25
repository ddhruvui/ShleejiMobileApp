import React from "react";
import { Modal } from "react-native";
import { act, render, screen, fireEvent, within } from "@testing-library/react-native";
import TodayList, { SETTLE_MS } from "../components/TodayList";

const TASKS = [
  { _id: "a", headerId: "w", name: "Pay rent", done: false, notes: "by noon", ecd: { type: "date", value: "2026-06-01" } },
  { _id: "b", headerId: "h", name: "Water plants", done: false, notes: "", ecd: { type: "day_of_week", value: ["Wed"] } },
];

// A ticked row settles on a timer, and beads spring in
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  act(() => jest.runOnlyPendingTimers());
  jest.useRealTimers();
});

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
    expect(screen.getByText("Nothing due today.")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("shows the lawn mower quote", () => {
    render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} />);
    expect(
      screen.getByText("“If you want to be a lawn mower, be the best lawn mower”"),
    ).toBeTruthy();
  });

  describe("goal habits", () => {
    // 2026-11-30 is a Monday, and never "yesterday" for this suite
    const MAKE_UP = { dueDate: "2026-11-30", restores: 2 };
    const streakFor = (task) =>
      task._id === "b" ? { current: 0, longest: 3, makeUp: MAKE_UP } : undefined;

    it("shows the streak at stake and how to save it, on the habit's row only", () => {
      render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} streakFor={streakFor} />);
      expect(screen.getByLabelText("Current streak 2")).toBeTruthy();
      expect(screen.getByText("Do it twice today to save this streak")).toBeTruthy();
      expect(screen.getAllByLabelText(/Current streak/)).toHaveLength(1);
    });

    it("says yesterday when the miss was yesterday", () => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const sf = (task) =>
        task._id === "b" ? { current: 0, longest: 3, makeUp: { dueDate: key, restores: 2 } } : undefined;
      render(<TodayList tasks={TASKS} onToggleDone={jest.fn()} streakFor={sf} />);
      expect(screen.getByLabelText(/^You missed yesterday\./)).toBeTruthy();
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
      expect(screen.getByText("Keeps your streak and makes it 🔥 3")).toBeTruthy();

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

describe("TodayList — reorder", () => {
  const SAME_HEADER = [
    { _id: "a", headerId: "w", name: "Pay rent", done: false, priority: 0, notes: "", ecd: null },
    { _id: "b", headerId: "w", name: "Call bank", done: false, priority: 2, notes: "", ecd: null },
    { _id: "c", headerId: "h", name: "Water plants", done: false, priority: 0, notes: "", ecd: null },
  ];

  it("shows a grip per row only when the screen can save moves", () => {
    const { rerender } = render(<TodayList tasks={SAME_HEADER} onToggleDone={jest.fn()} />);
    expect(screen.queryByLabelText("Reorder Pay rent")).toBeNull();
    rerender(<TodayList tasks={SAME_HEADER} onToggleDone={jest.fn()} onMove={jest.fn()} />);
    expect(screen.getByLabelText("Reorder Pay rent")).toBeTruthy();
  });

  it("moves a task only among its own header's tasks", () => {
    render(<TodayList tasks={SAME_HEADER} onToggleDone={jest.fn()} onMove={jest.fn()} />);
    const actions = (name) =>
      screen.getByLabelText(`Reorder ${name}`).props.accessibilityActions.map((a) => a.name);
    expect(actions("Pay rent")).toEqual(["moveDown"]);
    expect(actions("Call bank")).toEqual(["moveUp"]);
    expect(actions("Water plants")).toEqual([]); // the only Home task
  });

  it("saves a move as the priority of the task it lands on", () => {
    const onMove = jest.fn(() => Promise.resolve());
    render(<TodayList tasks={SAME_HEADER} onToggleDone={jest.fn()} onMove={onMove} />);
    fireEvent(screen.getByLabelText("Reorder Pay rent"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });
    expect(onMove).toHaveBeenCalledWith(SAME_HEADER[0], 2);
  });
});

describe("TodayList — progress", () => {
  const TODAY = "2026-12-24";
  const HABIT = {
    _id: "s", headerId: "o", name: "Niyamit Seva", done: false, priority: 0, notes: "",
    ecd: { type: "day_of_week", value: ["Thu"] },
  };
  const DONE = { ...HABIT, done: true, doneAt: "2026-12-24T12:00:00.000Z" };
  const streakFor = (task) =>
    task._id === "s" ? { current: 6, longest: 9, makeUp: null, results: [] } : undefined;
  const list = (tasks, done, props) => (
    <TodayList
      today={TODAY}
      streakFor={streakFor}
      onToggleDone={jest.fn()}
      tasks={tasks}
      done={done}
      {...props}
    />
  );
  const settle = () => act(() => jest.advanceTimersByTime(SETTLE_MS));

  it("shows an unlit streak with its next target", () => {
    render(list([HABIT, TASKS[0]], []));
    expect(screen.getByText("1 day to 7")).toBeTruthy();
    expect(screen.getByTestId("today-streak")).toHaveTextContent("6");
    expect(screen.queryByTestId("today-streak-lit")).toBeNull();
  });

  it("keeps a ticked row in place with its new streak, then moves it to Done today", () => {
    const { rerender } = render(list([HABIT, TASKS[0]], []));
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Niyamit Seva" as done' }));
    rerender(list([TASKS[0]], [DONE]));

    const open = within(screen.getByTestId("today-list"));
    expect(open.getByText("7-day milestone reached")).toBeTruthy();
    expect(open.getByTestId("today-streak-lit")).toHaveTextContent("7");
    expect(screen.queryByTestId("today-done")).toBeNull();

    settle();
    expect(within(screen.getByTestId("today-done")).getByText("Niyamit Seva")).toBeTruthy();
    expect(within(screen.getByTestId("today-list")).queryByText("Niyamit Seva")).toBeNull();
  });

  it("undoes a tick from Done today only through its Undo button", () => {
    const onToggleDone = jest.fn();
    render(list([TASKS[0]], [DONE], { onToggleDone }));
    fireEvent.press(screen.getByText("Niyamit Seva"));
    expect(onToggleDone).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: 'Undo "Niyamit Seva"' }));
    expect(onToggleDone).toHaveBeenCalledWith(DONE);
  });

  it("ends the day on the page once the last tick has settled", () => {
    const onSeeBuilt = jest.fn();
    const onCloseDay = jest.fn();
    const props = { tally: "1 habit", onSeeBuilt, onCloseDay };
    const { rerender } = render(list([HABIT], [], props));
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Niyamit Seva" as done' }));
    rerender(list([], [DONE], props));
    expect(screen.queryByTestId("day-complete")).toBeNull();
    settle();

    const end = within(screen.getByTestId("day-complete"));
    expect(end.getByText("1 habit")).toBeTruthy();
    expect(end.getByText("6 → 7")).toBeTruthy();
    expect(end.getByText("Milestone")).toBeTruthy();
    fireEvent.press(end.getByRole("button", { name: "See what it built" }));
    expect(onSeeBuilt).toHaveBeenCalled();
    fireEvent.press(end.getByRole("button", { name: "Close the day" }));
    expect(onCloseDay).toHaveBeenCalled();
  });

  it("tops the list with what last night's page said to start with", () => {
    render(list([HABIT], [], { first: { name: "Niyamit Seva", when: "After waking" } }));
    expect(screen.getByTestId("today-first")).toHaveTextContent(
      "Start with Niyamit Seva. You said after waking.",
    );
  });

  it("says why a habit is there, and what is enough on a hard day", () => {
    const { rerender } = render(list([HABIT], [], { goalOf: () => "Health" }));
    expect(screen.getByText("1 day to 7 · for Health")).toBeTruthy();
    rerender(list([HABIT], [], { goalOf: () => "Health", smallerFor: () => "10 minutes" }));
    expect(screen.getByText("10 minutes is enough today · for Health")).toBeTruthy();
  });

  it("takes a detail, or a count, beside a habit done today", () => {
    const onDetail = jest.fn();
    const props = { onDetail, detailFor: () => "" };
    const { rerender } = render(list([TASKS[0]], [DONE], props));
    fireEvent.press(screen.getByRole("button", { name: "Add detail for Niyamit Seva" }));
    expect(onDetail).toHaveBeenCalledWith(DONE);

    rerender(list([TASKS[0]], [DONE], { ...props, detailFor: () => "apple" }));
    expect(screen.getByRole("button", { name: "Change detail for Niyamit Seva" })).toBeTruthy();
    expect(screen.getByText(/· apple/)).toBeTruthy();

    rerender(list([TASKS[0]], [DONE], { ...props, isCounted: () => true }));
    expect(screen.getByRole("button", { name: "Add count for Niyamit Seva" })).toBeTruthy();
  });

  it("adds something from the list or from a free day", () => {
    const onAdd = jest.fn();
    const { rerender } = render(list([HABIT], [], { onAdd }));
    fireEvent.press(screen.getByRole("button", { name: "Add a task for today" }));
    rerender(list([], [], { onAdd }));
    fireEvent.press(screen.getByRole("button", { name: "Add something" }));
    expect(onAdd).toHaveBeenCalledTimes(2);
  });
});
