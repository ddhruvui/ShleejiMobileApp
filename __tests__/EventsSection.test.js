import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react-native";
import EventsSection from "../components/EventsSection";
import { formatDateToISO } from "../components/EcdPicker";
import * as eventsApi from "../api/events";
import * as headersApi from "../api/headers";
import * as tasksApi from "../api/tasks";

jest.mock("../api/events", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));
jest.mock("../api/headers", () => ({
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

const EVENTS = [
  {
    _id: "e1",
    priority: 0,
    name: "Burger Night",
    tasks: ["Procure onion", "Procure bun", "Grill patties"],
  },
  { _id: "e2", name: "Movie Night", tasks: ["Popcorn"], priority: 1 },
];

function renderSection(props = {}) {
  const addRef = React.createRef();
  const onTasksAdded = jest.fn();
  const onViewTodo = jest.fn();
  render(
    <EventsSection
      onTasksAdded={onTasksAdded}
      onViewTodo={onViewTodo}
      addRef={addRef}
      {...props}
    />,
  );
  return { addRef, onTasksAdded, onViewTodo };
}

beforeEach(() => {
  jest.clearAllMocks();
  eventsApi.getAll.mockResolvedValue(EVENTS);
});

describe("EventsSection", () => {
  it("renders the event templates from the API, first one expanded", async () => {
    renderSection();
    expect(await screen.findByText("Burger Night")).toBeTruthy();
    expect(screen.getByText("Movie Night")).toBeTruthy();
    // The first event starts open, showing its task list in template order
    expect(
      screen.getByRole("button", { name: "Collapse Burger Night" }),
    ).toBeTruthy();
    // …as checkbox rows to pick what goes to the todo (no numbering)
    expect(
      screen.getByRole("checkbox", { name: "Select Procure onion" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: "Select Grill patties" }),
    ).toBeTruthy();
    // Others start collapsed with a one-line preview instead of rows
    expect(
      screen.getByRole("button", { name: "Expand Movie Night" }),
    ).toBeTruthy();
    expect(screen.getByText("Popcorn")).toBeTruthy();
    // Each heading carries the task count badge, like a Todo header
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Add Burger Night to todo" }),
    ).toBeTruthy();
  });

  it("toggles the accordion when the header is tapped", async () => {
    renderSection();
    fireEvent.press(
      await screen.findByRole("button", { name: "Expand Movie Night" }),
    );
    expect(
      screen.getByRole("checkbox", { name: "Select Popcorn" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Add Movie Night to todo" }),
    ).toBeTruthy();
  });

  it("folds and unfolds an event from a tap on its name", async () => {
    renderSection();
    fireEvent.press(await screen.findByRole("header", { name: "Movie Night" }));
    expect(
      screen.getByRole("checkbox", { name: "Select Popcorn" }),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("header", { name: "Movie Night" }));
    expect(screen.queryByRole("checkbox", { name: "Select Popcorn" })).toBeNull();
  });

  it("shows the empty state with the original wording", async () => {
    eventsApi.getAll.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText("No events yet — add one!")).toBeTruthy();
    expect(
      screen.getByText(
        'An event is a reusable bundle of tasks (e.g. "Burger Night") you can drop into your todo for any date.',
      ),
    ).toBeTruthy();
  });

  it("adds an event through addRef.openAdd()", async () => {
    eventsApi.create.mockResolvedValue({ _id: "e3" });
    const { addRef } = renderSection();
    await screen.findByText("Burger Night");

    act(() => addRef.current.openAdd());

    const save = screen.getByRole("button", { name: "Add event" });
    expect(save).toBeDisabled();
    fireEvent.changeText(screen.getByLabelText("Event name"), "  Taco Tuesday ");
    fireEvent.changeText(
      screen.getByLabelText("Tasks"),
      "Buy shells\n\n  Chop onions \n",
    );
    expect(screen.getByText("One task per line — 2 tasks")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Add event" }));

    await waitFor(() =>
      expect(eventsApi.create).toHaveBeenCalledWith({
        name: "Taco Tuesday",
        tasks: ["Buy shells", "Chop onions"],
      }),
    );
    // Refetches after saving, then the sheet closes
    await waitFor(() => expect(eventsApi.getAll).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.queryByLabelText("Event name")).toBeNull(),
    );
  });

  it("schedules an event by creating its tasks one at a time, in template order", async () => {
    headersApi.getAll.mockResolvedValue([{ _id: "h0", name: "Groceries" }]);
    headersApi.create.mockResolvedValue({ _id: "h1", name: "Burger Night" });
    const log = [];
    tasksApi.create.mockImplementation(async (body) => {
      log.push(`start ${body.name}`);
      // Yield so an overlapping (parallel) caller would interleave here
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(`end ${body.name}`);
      return { _id: `t-${body.name}` };
    });
    const { onTasksAdded, onViewTodo } = renderSection();

    // Tick every task from the heading's select-all, then "+"
    fireEvent.press(
      await screen.findByRole("checkbox", {
        name: "Select all tasks in Burger Night",
      }),
    );
    fireEvent.press(
      screen.getByRole("button", { name: "Add Burger Night to todo" }),
    );
    // The sheet only asks for the date (today by default) — no task list
    expect(screen.queryByRole("checkbox", { name: "Procure onion" })).toBeNull();
    expect(
      screen.getByText("Procure onion · Procure bun · Grill patties"),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Add 3 tasks" }));

    await waitFor(() => expect(onTasksAdded).toHaveBeenCalledTimes(1));

    expect(log).toEqual([
      "start Procure onion",
      "end Procure onion",
      "start Procure bun",
      "end Procure bun",
      "start Grill patties",
      "end Grill patties",
    ]);
    const today = formatDateToISO(new Date());
    expect(tasksApi.create.mock.calls.map(([body]) => body)).toEqual(
      ["Procure onion", "Procure bun", "Grill patties"].map((name) => ({
        name,
        headerId: "h1",
        notes: "",
        ecd: { type: "date", value: today },
      })),
    );
    // No header named after the event existed, so one was created first
    expect(headersApi.create).toHaveBeenCalledWith({ name: "Burger Night" });
    expect(headersApi.create.mock.invocationCallOrder[0]).toBeLessThan(
      tasksApi.create.mock.invocationCallOrder[0],
    );

    // Success notice keeps "View in todo" reachable
    expect(
      screen.getByText(/^Added 3 tasks under "Burger Night" for /),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "View in todo" }));
    expect(onViewTodo).toHaveBeenCalledTimes(1);
  });

  it("schedules a single task into an existing header (matched case-insensitively)", async () => {
    headersApi.getAll.mockResolvedValue([
      { _id: "h9", name: " burger night " },
    ]);
    tasksApi.create.mockResolvedValue({ _id: "t1" });
    renderSection();

    // No per-task "Add" — tick the rows to add, then add just those
    expect(screen.queryByRole("button", { name: /^Add "/ })).toBeNull();
    fireEvent.press(
      await screen.findByRole("checkbox", { name: "Select Procure bun" }),
    );
    // No "N selected" text: the select-all shows a dash instead
    expect(screen.queryByText(/selected$/)).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Select all tasks in Burger Night" }),
    ).toHaveProp("accessibilityState", expect.objectContaining({ checked: "mixed" }));
    fireEvent.press(
      screen.getByRole("button", { name: "Add Burger Night to todo" }),
    );
    fireEvent.press(screen.getByRole("button", { name: "Add 1 task" }));

    await waitFor(() => expect(tasksApi.create).toHaveBeenCalledTimes(1));
    expect(headersApi.create).not.toHaveBeenCalled();
    expect(tasksApi.create.mock.calls[0][0]).toMatchObject({
      name: "Procure bun",
      headerId: "h9",
    });
  });

  it("selects every task with the select-all checkbox, and adds the ticked ones", async () => {
    headersApi.getAll.mockResolvedValue([]);
    headersApi.create.mockResolvedValue({ _id: "h1", name: "Burger Night" });
    tasksApi.create.mockResolvedValue({ _id: "t1" });
    renderSection();

    // Nothing ticked yet: the heading's "+" waits for a pick
    expect(
      await screen.findByRole("button", { name: "Add Burger Night to todo" }),
    ).toBeDisabled();
    const selectAll = screen.getByRole("checkbox", {
      name: "Select all tasks in Burger Night",
    });
    expect(selectAll).not.toBeChecked();
    fireEvent.press(selectAll);
    expect(selectAll).toBeChecked();
    expect(
      screen.getByRole("button", { name: "Add Burger Night to todo" }),
    ).toBeEnabled();
    // Unticking one leaves the other two
    fireEvent.press(
      screen.getByRole("checkbox", { name: "Select Procure bun" }),
    );
    expect(
      screen.getByRole("checkbox", { name: "Select Procure bun" }),
    ).not.toBeChecked();
    fireEvent.press(
      screen.getByRole("button", { name: "Add Burger Night to todo" }),
    );
    fireEvent.press(screen.getByRole("button", { name: "Add 2 tasks" }));

    await waitFor(() => expect(tasksApi.create).toHaveBeenCalledTimes(2));
    expect(tasksApi.create.mock.calls.map(([b]) => b.name)).toEqual([
      "Procure onion",
      "Grill patties",
    ]);
    // The ticks clear once they've been added
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Add Burger Night to todo" }),
      ).toBeDisabled(),
    );
  });

  it("adds a task to the event from the card's +", async () => {
    eventsApi.update.mockResolvedValue({});
    renderSection();

    fireEvent.press(
      await screen.findByRole("button", { name: "Add task to Burger Night" }),
    );
    fireEvent.changeText(screen.getByLabelText("Task name"), "  Buy cheese ");
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));

    await waitFor(() =>
      expect(eventsApi.update).toHaveBeenCalledWith("e1", {
        tasks: ["Procure onion", "Procure bun", "Grill patties", "Buy cheese"],
      }),
    );
    await waitFor(() => expect(eventsApi.getAll).toHaveBeenCalledTimes(2));
  });

  it("deletes one task from its row, keeping the other ticks", async () => {
    eventsApi.update.mockResolvedValue({});
    renderSection();

    // Tick the last task, then delete the first: the tick follows its task
    fireEvent.press(
      await screen.findByRole("checkbox", { name: "Select Grill patties" }),
    );
    fireEvent.press(
      screen.getByRole("button", { name: "Delete task Procure onion" }),
    );
    await waitFor(() =>
      expect(eventsApi.update).toHaveBeenCalledWith("e1", {
        tasks: ["Procure bun", "Grill patties"],
      }),
    );
    // The reload still serves the old list here, so index 1 (Procure bun)
    // is what "Grill patties" shifted to
    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: "Select Procure bun" }),
      ).toBeChecked(),
    );
  });

  it("can't delete an event's last task", async () => {
    renderSection();
    fireEvent.press(
      await screen.findByRole("button", { name: "Expand Movie Night" }),
    );
    expect(
      screen.getByRole("button", { name: "Delete task Popcorn" }),
    ).toBeDisabled();
  });

  it("renames an event from the ⋯ menu without touching its tasks", async () => {
    eventsApi.update.mockResolvedValue({});
    renderSection();

    fireEvent.press(
      await screen.findByRole("button", {
        name: "More actions for Burger Night",
      }),
    );
    fireEvent.press(screen.getByRole("button", { name: "Edit event" }));
    // The sheet opens once the menu has closed — name only, no task list
    const name = await screen.findByLabelText("Event name");
    expect(screen.queryByLabelText("Tasks")).toBeNull();
    expect(name.props.value).toBe("Burger Night");
    fireEvent.changeText(name, "Pizza Night");
    fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(eventsApi.update).toHaveBeenCalledWith("e1", {
        name: "Pizza Night",
      }),
    );
  });

  it("deletes an event from the ⋯ menu after confirming", async () => {
    eventsApi.remove.mockResolvedValue({ deleted: "e1" });
    renderSection();

    fireEvent.press(
      await screen.findByRole("button", {
        name: "More actions for Burger Night",
      }),
    );
    fireEvent.press(screen.getByRole("button", { name: "Delete event" }));

    // The action runs only after the sheet has closed
    expect(
      await screen.findByText(
        'Delete event "Burger Night"? Tasks already added to the todo stay.',
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(eventsApi.remove).toHaveBeenCalledWith("e1"));
    await waitFor(() =>
      expect(screen.queryByText("Burger Night")).toBeNull(),
    );
    expect(screen.getByText("Movie Night")).toBeTruthy();
  });

  it("surfaces a failed action in a dismissible danger banner", async () => {
    eventsApi.remove.mockRejectedValue(new Error("Network request failed"));
    renderSection();

    fireEvent.press(
      await screen.findByRole("button", {
        name: "More actions for Movie Night",
      }),
    );
    fireEvent.press(screen.getByRole("button", { name: "Delete event" }));
    fireEvent.press(await screen.findByRole("button", { name: "Delete" }));

    // The confirm stays open for a retry and carries the message too
    expect(
      await screen.findAllByText("Action failed: Network request failed", {
        includeHiddenElements: true,
      }),
    ).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  });
});

describe("EventsSection — reorder tasks", () => {
  it("moves an event's task by its grip and saves the new task list once", async () => {
    eventsApi.update.mockResolvedValue({});
    renderSection();
    const grip = await screen.findByLabelText("Reorder Procure onion");
    expect(grip.props.accessibilityActions.map((a) => a.name)).toEqual(["moveDown"]);

    fireEvent(grip, "accessibilityAction", { nativeEvent: { actionName: "moveDown" } });
    await waitFor(() =>
      expect(eventsApi.update).toHaveBeenCalledWith("e1", {
        tasks: ["Procure bun", "Procure onion", "Grill patties"],
      }),
    );
    expect(eventsApi.update).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(eventsApi.getAll).toHaveBeenCalledTimes(2)); // reload
  });

  it("puts the expand/collapse chevron after the ⋯ button", async () => {
    renderSection();
    expect(await screen.findByLabelText("Collapse Burger Night")).toBeTruthy();
    expect(screen.getByLabelText("Expand Movie Night")).toBeTruthy();
  });
});

describe("EventsSection — reorder events", () => {
  it("moves an event card by its grip, saving its priority once", async () => {
    eventsApi.update.mockResolvedValue({});
    renderSection();
    const grip = await screen.findByLabelText("Reorder event Burger Night");
    expect(grip.props.accessibilityActions.map((a) => a.name)).toEqual(["moveDown"]);

    fireEvent(grip, "accessibilityAction", { nativeEvent: { actionName: "moveDown" } });
    await waitFor(() =>
      expect(eventsApi.update).toHaveBeenCalledWith("e1", { priority: 1 }),
    );
    expect(eventsApi.update).toHaveBeenCalledTimes(1);
  });
});
