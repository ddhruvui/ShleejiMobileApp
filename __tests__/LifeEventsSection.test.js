import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import LifeEventsSection from "../components/LifeEventsSection";
import * as lifeEventsApi from "../api/lifeevents";
import * as tasksApi from "../api/tasks";

jest.mock("../api/lifeevents", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));
jest.mock("../api/tasks", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));

const LIFE_EVENTS = [
  {
    _id: "l1",
    name: "Mom's birthday",
    date: "12/11",
    done: false,
    priority: 0,
    todoTaskId: "t1",
  },
  { _id: "l2", name: "Anniversary", date: "7/3", done: true, priority: 1 },
];

function renderSection() {
  const onTasksChanged = jest.fn();
  render(<LifeEventsSection onTasksChanged={onTasksChanged} />);
  return { onTasksChanged };
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 9, 8, 0, 0) });
  jest.clearAllMocks();
  lifeEventsApi.getAll.mockResolvedValue(LIFE_EVENTS);
  lifeEventsApi.update.mockResolvedValue({});
  tasksApi.update.mockResolvedValue({});
});

afterEach(() => jest.useRealTimers());

describe("LifeEventsSection", () => {
  it("puts the next date first, and has something to tick only around its day", async () => {
    lifeEventsApi.getAll.mockResolvedValue([LIFE_EVENTS[1], LIFE_EVENTS[0]]);
    renderSection();
    await screen.findByText("Mom's birthday");
    const rows = screen.getAllByTestId(/^lifeevent-l/).map((r) => r.props.accessibilityLabel);
    expect(rows[0]).toMatch(/^Mom's birthday, In 3 days, Thursday, November 12, in todo$/);
    // Ticked last March: that says nothing about the one that is coming
    expect(rows[1]).toMatch(/^Anniversary, In 118 days, Sunday, March 7$/);
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByTestId("lifeevent-when-l2")).toHaveTextContent("7Mar");
  });

  it("shows the empty state with the original wording", async () => {
    lifeEventsApi.getAll.mockResolvedValue([]);
    renderSection();
    expect(
      await screen.findByText("No life events yet — add one!"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "A life event is a date that repeats every year (like a birthday); it lands in your todo on the day.",
      ),
    ).toBeTruthy();
  });

  it("toggles done and mirrors it onto the linked todo task", async () => {
    const { onTasksChanged } = renderSection();
    fireEvent.press(
      await screen.findByRole("checkbox", { name: 'Mark "Mom\'s birthday" as done' }),
    );

    await waitFor(() => expect(lifeEventsApi.getAll).toHaveBeenCalledTimes(2));
    expect(lifeEventsApi.update).toHaveBeenCalledWith("l1", { done: true });
    expect(tasksApi.update).toHaveBeenCalledWith("t1", { done: true });
    expect(lifeEventsApi.update.mock.invocationCallOrder[0]).toBeLessThan(
      tasksApi.update.mock.invocationCallOrder[0],
    );
    expect(onTasksChanged).toHaveBeenCalledTimes(1);
  });

  it("shows a date ticked on its own day as done, without a linked task too", async () => {
    lifeEventsApi.getAll.mockResolvedValue([
      { _id: "l2", name: "Anniversary", date: "9/11", done: true, priority: 1 },
    ]);
    renderSection();
    expect(
      await screen.findByLabelText("Anniversary, done, Today, Monday, November 9"),
    ).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: 'Mark "Anniversary" as not done' })).toBeChecked();
  });

  it("toggles done without touching the todo when there is no linked task", async () => {
    lifeEventsApi.getAll.mockResolvedValue([
      { _id: "l2", name: "Anniversary", date: "9/11", done: false, priority: 1 },
    ]);
    const { onTasksChanged } = renderSection();
    fireEvent.press(
      await screen.findByRole("checkbox", { name: 'Mark "Anniversary" as done' }),
    );
    await waitFor(() =>
      expect(lifeEventsApi.update).toHaveBeenCalledWith("l2", { done: true }),
    );
    await waitFor(() => expect(lifeEventsApi.getAll).toHaveBeenCalledTimes(2));
    expect(tasksApi.update).not.toHaveBeenCalled();
    expect(onTasksChanged).not.toHaveBeenCalled();
  });

  it("adds a life event with its Add button", async () => {
    lifeEventsApi.create.mockResolvedValue({ _id: "l3" });
    renderSection();
    await screen.findByText("Mom's birthday");

    fireEvent.press(screen.getByRole("button", { name: "Add life event" }));

    expect(
      screen.getAllByRole("button", { name: "Add life event" }).at(-1),
    ).toBeDisabled();
    fireEvent.changeText(screen.getByLabelText("Life event"), " Dad's birthday ");
    fireEvent.press(screen.getByRole("button", { name: "November" }));
    fireEvent.press(screen.getByRole("button", { name: "12 November" }));
    fireEvent.press(screen.getAllByRole("button", { name: "Add life event" }).at(-1));

    await waitFor(() =>
      expect(lifeEventsApi.create).toHaveBeenCalledWith({
        name: "Dad's birthday",
        date: "12/11",
      }),
    );
    await waitFor(() => expect(lifeEventsApi.getAll).toHaveBeenCalledTimes(2));
  });

  it("clamps the day when switching to a shorter month (Feb 29 allowed)", async () => {
    lifeEventsApi.create.mockResolvedValue({ _id: "l3" });
    renderSection();
    await screen.findByText("Mom's birthday");

    fireEvent.press(screen.getByRole("button", { name: "Add life event" }));
    fireEvent.changeText(screen.getByLabelText("Life event"), "Leap day");
    fireEvent.press(screen.getByRole("button", { name: "31 January" }));
    fireEvent.press(screen.getByRole("button", { name: "February" }));
    expect(screen.queryByRole("button", { name: "30 February" })).toBeNull();
    fireEvent.press(screen.getAllByRole("button", { name: "Add life event" }).at(-1));

    await waitFor(() =>
      expect(lifeEventsApi.create).toHaveBeenCalledWith({
        name: "Leap day",
        date: "29/2",
      }),
    );
  });

  it("renames from the ⋯ menu and mirrors the name onto the linked todo task", async () => {
    const { onTasksChanged } = renderSection();
    fireEvent.press(
      await screen.findByRole("button", {
        name: "More actions for Mom's birthday",
      }),
    );
    // Moving is the grip's job, not the menu's
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Edit life event" }));

    // The edit sheet opens only after the menu has closed
    const nameField = await waitFor(() =>
      screen.getByDisplayValue("Mom's birthday"),
    );
    fireEvent.changeText(nameField, "Mum's birthday");
    fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(lifeEventsApi.update).toHaveBeenCalledWith("l1", {
        name: "Mum's birthday",
        date: "12/11",
      }),
    );
    await waitFor(() =>
      expect(tasksApi.update).toHaveBeenCalledWith("t1", {
        name: "Mum's birthday",
      }),
    );
    expect(onTasksChanged).toHaveBeenCalledTimes(1);
  });

  it("opens the edit sheet when a row is tapped", async () => {
    renderSection();
    fireEvent.press(await screen.findByTestId("lifeevent-l2"));
    expect(screen.getByText("Edit life event")).toBeTruthy();
    expect(screen.getByDisplayValue("Anniversary")).toBeTruthy();
  });

  it("deletes from the ⋯ menu after confirming", async () => {
    lifeEventsApi.remove.mockResolvedValue({ deleted: "l2" });
    renderSection();
    fireEvent.press(
      await screen.findByRole("button", { name: "More actions for Anniversary" }),
    );
    fireEvent.press(screen.getByRole("button", { name: "Delete life event" }));
    expect(
      await screen.findByText(
        `Delete life event "Anniversary"? It will no longer be added to your todo each year (this year's task, if already added, stays).`,
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(lifeEventsApi.remove).toHaveBeenCalledWith("l2"));
  });

  it("surfaces a failed toggle in a dismissible danger banner", async () => {
    lifeEventsApi.update.mockRejectedValue(new Error("boom"));
    renderSection();
    fireEvent.press(
      await screen.findByRole("checkbox", { name: 'Mark "Mom\'s birthday" as done' }),
    );
    expect(await screen.findByText("Action failed: boom")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText("Action failed: boom")).toBeNull();
  });
});
