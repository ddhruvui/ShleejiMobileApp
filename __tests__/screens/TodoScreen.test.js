import React from "react";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import TodoScreen, { todayLine } from "../../screens/TodoScreen";
import * as headersApi from "../../api/headers";
import * as tasksApi from "../../api/tasks";
import * as vacationsApi from "../../api/vacations";
import * as restartApi from "../../api/restart";
import * as onCallApi from "../../api/oncall";
import { syncDailyReminders } from "../../utils/notifications";
import { addDaysToDateKey, todayDateKey } from "../../utils/ecd";
import { fetchOneStepStreaks, pauseAllStartedSteps } from "../../utils/goalSync";
import {
  syncProjectTasksForTodoDone,
  syncProjectTaskOrderForTodo,
  unlinkProjectTasksForTodoTasks,
} from "../../utils/projectSync";

jest.mock("../../api/headers", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(() => Promise.resolve({})),
  remove: jest.fn(() => Promise.resolve({})),
}));
jest.mock("../../api/tasks", () => ({
  getAll: jest.fn(),
  create: jest.fn(() => Promise.resolve({})),
  update: jest.fn(() => Promise.resolve({})),
  remove: jest.fn(() => Promise.resolve({})),
  makeUp: jest.fn(() => Promise.resolve({ restores: 4 })),
}));
jest.mock("../../api/vacations", () => ({
  getStatus: jest.fn(),
  getAll: jest.fn(() => Promise.resolve([])),
}));
jest.mock("../../api/oncall", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../../api/restart", () => ({ getLatest: jest.fn(() => Promise.resolve(null)) }));
jest.mock("../../utils/goalSync", () => ({
  ...jest.requireActual("../../utils/goalSync"),
  fetchOneStepStreaks: jest.fn(() => Promise.resolve(null)),
  pauseStepsMatchingTask: jest.fn(() => Promise.resolve()),
  pauseAllStartedSteps: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../utils/projectSync", () => ({
  LEGACY_ORIGIN_NOTE: jest.requireActual("../../utils/projectSync").LEGACY_ORIGIN_NOTE,
  syncProjectTasksForTodoDone: jest.fn(() => Promise.resolve()),
  syncProjectTasksForTodoEdit: jest.fn(() => Promise.resolve()),
  syncProjectTaskOrderForTodo: jest.fn(() => Promise.resolve()),
  unlinkProjectTasksForTodoTasks: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../utils/lifeEventSync", () => ({
  syncLifeEventsForTodoDone: jest.fn(() => Promise.resolve()),
  syncLifeEventsForTodoEdit: jest.fn(() => Promise.resolve()),
  unlinkLifeEventsForTodoTasks: jest.fn(() => Promise.resolve()),
}));

// Panels are tested on their own; here they only need to show up and expose
// the add hook the title-bar "+" reaches into.
const mockOpenAdd = jest.fn();
const mockOpenRestart = jest.fn();
// Each mocked panel's latest props, so a test can play the panel's callbacks
const mockPanelProps = {};
function mockPanel(label) {
  const React = require("react");
  const { Text } = require("react-native");
  return function Panel(props) {
    const { addRef, restartRef } = props;
    mockPanelProps[label] = props;
    React.useImperativeHandle(addRef, () => ({ openAdd: () => mockOpenAdd(label) }));
    React.useImperativeHandle(restartRef, () => ({ openRestart: () => mockOpenRestart(label) }));
    return <Text>{`${label} panel`}</Text>;
  };
}
jest.mock("../../components/InsightsSection", () => mockPanel("Insights"));
jest.mock("../../components/EventsSection", () => mockPanel("Events"));
jest.mock("../../components/LifeEventsSection", () => mockPanel("Life Events"));
jest.mock("../../components/GoalsSection", () => mockPanel("Goals"));
jest.mock("../../components/ProjectsSection", () => mockPanel("Projects"));
jest.mock("../../components/VacationSection", () => mockPanel("Vacation"));
jest.mock("../../components/OnCallSection", () => mockPanel("On-call"));

const today = todayDateKey();
const HEADERS = [
  { _id: "w", name: "Work", priority: 0 },
  { _id: "o", name: "One Step At A Time", priority: 1 },
];
const TASKS = {
  w: [
    { _id: "t1", headerId: "w", name: "Review roadmap", done: false, priority: 0, ecd: { type: "date", value: today } },
    { _id: "t2", headerId: "w", name: "Fix flaky CI", done: false, priority: 1, ecd: { type: "date", value: addDaysToDateKey(today, -2) } },
    { _id: "t3", headerId: "w", name: "Book flights", done: true, priority: 2, ecd: null },
  ],
  o: [
    { _id: "h1", headerId: "o", name: "Walk 20 min", done: false, priority: 0, ecd: { type: "day_of_week", value: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] } },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  headersApi.getAll.mockResolvedValue(HEADERS);
  tasksApi.getAll.mockImplementation((id) => Promise.resolve(TASKS[id]));
  vacationsApi.getStatus.mockResolvedValue({ onVacation: false });
  restartApi.getLatest.mockResolvedValue(null);
});

// The tab opens on Today; most tests exercise the Tasks view.
async function renderToday() {
  render(<TodoScreen />);
  await screen.findByText("Review roadmap");
}

async function renderTodo() {
  await renderToday();
  fireEvent.press(screen.getByTestId("chip-tasks"));
  await screen.findByText("Work");
}

describe("TodoScreen — Today", () => {
  it("opens on Today: open tasks due today or earlier, names only", async () => {
    await renderToday();
    expect(screen.getByTestId("chip-today")).toBeTruthy();
    const list = screen.getByTestId("today-list");
    // Header order, then task order — the done and undated task stay off.
    expect(within(list).getAllByRole("checkbox").map((c) => c.props.accessibilityLabel)).toEqual([
      'Mark "Review roadmap" as done',
      'Mark "Fix flaky CI" as done',
      'Mark "Walk 20 min" as done',
    ]);
    expect(screen.queryByText("Book flights")).toBeNull();
    // No headers, dates, menus or add button on Today.
    expect(screen.queryByText("Work")).toBeNull();
    expect(screen.queryByText(/^Overdue/)).toBeNull();
    expect(screen.queryByLabelText(/^More actions/)).toBeNull();
    expect(screen.queryByLabelText(/^Add /)).toBeNull();
  });

  it("shows the quote, and the restart line once the history has been wiped", async () => {
    restartApi.getLatest.mockResolvedValue({ _id: "r1", date: addDaysToDateKey(today, -1) });
    await renderToday();
    expect(screen.getByTestId("today-quote")).toBeTruthy();
    expect(await screen.findByTestId("today-restart")).toBeTruthy();
    expect(screen.getByText(" · Day 2")).toBeTruthy();
  });

  it("shows no restart line when there has never been a restart", async () => {
    await renderToday();
    await waitFor(() => expect(restartApi.getLatest).toHaveBeenCalled());
    expect(screen.queryByTestId("today-restart")).toBeNull();
  });

  it("marks a task done from Today and mirrors it like the task list does", async () => {
    await renderToday();
    tasksApi.getAll.mockImplementation((id) =>
      Promise.resolve(
        id === "w" ? TASKS.w.map((t) => (t._id === "t1" ? { ...t, done: true } : t)) : TASKS[id],
      ),
    );
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Review roadmap" as done' }));
    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t1", { done: true }));
    await waitFor(() => expect(syncProjectTasksForTodoDone).toHaveBeenCalledWith("t1", true));
    await waitFor(() => expect(screen.queryByText("Review roadmap")).toBeNull());
    expect(screen.getByText("Fix flaky CI")).toBeTruthy();
  });

  it("stays on Today when its chip is tapped again, and returns from Tasks", async () => {
    await renderToday();
    fireEvent.press(screen.getByTestId("chip-today"));
    expect(screen.getByTestId("today-list")).toBeTruthy();
    fireEvent.press(screen.getByTestId("chip-tasks"));
    expect(await screen.findByText("Work")).toBeTruthy();
    fireEvent.press(screen.getByTestId("chip-today"));
    expect(screen.getByTestId("today-list")).toBeTruthy();
    expect(screen.queryByText("Work")).toBeNull();
  });
});

describe("TodoScreen", () => {
  it("shows today's date and how many open tasks are due today", async () => {
    await renderTodo();
    expect(screen.getByText(`${todayLine()} · 2 due today`)).toBeTruthy();
    expect(screen.getByText("Work")).toBeTruthy();
    expect(screen.getByText("Overdue · " + addDaysToDateKey(today, -2).slice(5).replace("-", "/"))).toBeTruthy();
  });

  it("points the one title-bar + at whichever view is showing", async () => {
    await renderTodo();
    expect(screen.getByLabelText("Add header")).toBeTruthy();

    fireEvent.press(screen.getByTestId("chip-goals"));
    expect(screen.getByText("Goals panel")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Add goal"));
    expect(mockOpenAdd).toHaveBeenCalledWith("Goals");

    fireEvent.press(screen.getByTestId("chip-insights"));
    expect(screen.getByText("Insights panel")).toBeTruthy();
    expect(screen.queryByLabelText(/^Add /)).toBeNull(); // nothing to add in Insights

    fireEvent.press(screen.getByTestId("chip-insights")); // tap again → back to tasks
    expect(screen.getByText("Review roadmap")).toBeTruthy();
    expect(screen.getByLabelText("Add header")).toBeTruthy();
  });

  it("puts Restart in the title bar on Insights only, and refreshes after a restart", async () => {
    render(<TodoScreen />);
    await screen.findByText("Review roadmap");
    expect(screen.queryByRole("button", { name: "Restart" })).toBeNull();

    fireEvent.press(screen.getByTestId("chip-insights"));
    fireEvent.press(screen.getByRole("button", { name: "Restart" }));
    expect(mockOpenRestart).toHaveBeenCalledWith("Insights");

    // The panel reports the wipe: Today's restart line is fetched again
    const before = restartApi.getLatest.mock.calls.length;
    await act(async () => mockPanelProps.Insights.onRestarted());
    expect(restartApi.getLatest.mock.calls.length).toBe(before + 1);

    fireEvent.press(screen.getByTestId("chip-goals"));
    expect(screen.queryByRole("button", { name: "Restart" })).toBeNull();
  });

  it("groups open tasks by date into Today and Overdue, hiding done ones", async () => {
    await renderTodo();
    fireEvent.press(screen.getByRole("tab", { name: "By date" }));
    // "Today" is both the section label and the task's due badge
    expect(screen.getAllByText("Today").length).toBeGreaterThan(1);
    expect(screen.getByText("Overdue")).toBeTruthy();
    expect(screen.getByText("Walk 20 min")).toBeTruthy(); // recurring, due today
    expect(screen.queryByText("Book flights")).toBeNull();
    // Each card names its header, as the web FE's header tag does
    const tags = screen.getAllByTestId("task-header-tag");
    expect(tags.some((t) => within(t).queryByText("Work"))).toBe(true);
    expect(tags.some((t) => within(t).queryByText("One Step At A Time"))).toBe(true);
    expect(screen.getByLabelText(/^Review roadmap, in Work/)).toBeTruthy();
  });

  it("names no header on cards in the Lists view", async () => {
    await renderTodo();
    expect(screen.queryAllByTestId("task-header-tag")).toHaveLength(0);
  });

  it("opens Add task from an empty header's placeholder", async () => {
    headersApi.getAll.mockResolvedValue([...HEADERS, { _id: "e", name: "Errands", priority: 2 }]);
    tasksApi.getAll.mockImplementation((id) => Promise.resolve(TASKS[id] || []));
    await renderTodo();
    fireEvent.press(screen.getByRole("button", { name: "No tasks yet — add one to Errands" }));
    expect(await screen.findByText("in Errands", { includeHiddenElements: true })).toBeTruthy();
  });

  it("toggles a task and mirrors it to linked projects", async () => {
    await renderTodo();
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Review roadmap" as done' }));
    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t1", { done: true }));
    await waitFor(() => expect(syncProjectTasksForTodoDone).toHaveBeenCalledWith("t1", true));
  });

  it("asks why before deleting an unfinished task", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Fix flaky CI"));
    fireEvent.press(screen.getByRole("button", { name: "Delete task" }));
    expect(await screen.findByText('Delete task "Fix flaky CI"?')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Why are you deleting this?"), "duplicate");
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(tasksApi.remove).toHaveBeenCalledWith("t2", "duplicate", undefined));
    await waitFor(() => expect(screen.queryByText('Delete task "Fix flaky CI"?')).toBeNull());
  });

  it("keeps Move up / Move down out of the header's ⋯ menu (the grip moves headers)", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Work"));
    expect(await screen.findByRole("button", { name: "Edit header" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete header" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
  });

  it("edits a header through 'Edit header', like the web app", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Work"));
    fireEvent.press(screen.getByRole("button", { name: "Edit header" }));
    expect(await screen.findByText("Edit header")).toBeTruthy();
    expect(screen.getByLabelText("Header name").props.value).toBe("Work");
  });

  it("pauses started goal steps when One Step At A Time is deleted", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for One Step At A Time"));
    fireEvent.press(screen.getByRole("button", { name: "Delete header" }));
    expect(
      await screen.findByText('Delete header "One Step At A Time" and all its tasks?'),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(headersApi.remove).toHaveBeenCalledWith("o"));
    await waitFor(() => expect(pauseAllStartedSteps).toHaveBeenCalled());
    expect(unlinkProjectTasksForTodoTasks).toHaveBeenCalledWith(["h1"]);
    await waitFor(() => expect(screen.queryByText(/Delete header "One Step/)).toBeNull());
  });

  it("adds a task to a header from its +", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("Add task to Work"));
    fireEvent.changeText(screen.getByLabelText("Task name"), "Write retro");
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    await waitFor(() =>
      expect(tasksApi.create).toHaveBeenCalledWith({
        name: "Write retro",
        headerId: "w",
        notes: "",
        ecd: null,
      }),
    );
  });

  it("copies a task into a prefilled Add task sheet that creates a new task", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Fix flaky CI"));
    fireEvent.press(screen.getByRole("button", { name: "Copy task" }));
    expect(await screen.findByText("in Work", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText("Task name").props.value).toBe("Fix flaky CI");
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    await waitFor(() =>
      expect(tasksApi.create).toHaveBeenCalledWith({
        name: "Fix flaky CI",
        headerId: "w",
        notes: "",
        ecd: { type: "date", value: addDaysToDateKey(today, -2) },
      }),
    );
    expect(tasksApi.update).not.toHaveBeenCalled();
  });

  it("starts a plain Add task sheet blank after a copy", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Fix flaky CI"));
    fireEvent.press(screen.getByRole("button", { name: "Copy task" }));
    await screen.findByText("in Work", { includeHiddenElements: true });
    fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.press(screen.getByLabelText("Add task to Work"));
    await waitFor(() => expect(screen.getByLabelText("Task name").props.value).toBe(""));
  });

  it("offers no Copy task for a goal's habit", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Walk 20 min"));
    expect(screen.queryByRole("button", { name: "Copy task" })).toBeNull();
  });

  it("shows an active vacation and jumps to the Vacation view", async () => {
    vacationsApi.getStatus.mockResolvedValue({
      onVacation: true,
      active: { dayOfVacation: 2, totalDays: 5, note: "Goa" },
    });
    await renderTodo();
    const banner = await screen.findByTestId("vacation-banner");
    expect(within(banner).getByText(/day 2 of 5 · Goa/)).toBeTruthy();
    fireEvent.press(banner);
    expect(screen.getByText("Vacation panel")).toBeTruthy();
  });

  it("puts a live dot on the Vacation chip while on vacation", async () => {
    vacationsApi.getStatus.mockResolvedValue({
      onVacation: true,
      active: { dayOfVacation: 2, totalDays: 5, note: "Goa" },
    });
    await renderTodo();
    expect(await screen.findByTestId("chip-vacation-dot")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Vacation, on vacation now" })).toBeTruthy();
    expect(screen.queryByTestId("chip-onCall-dot")).toBeNull();
  });

  it("puts a live dot on the On-call chip while a shift is running", async () => {
    onCallApi.getAll.mockResolvedValueOnce([
      { _id: "s1", type: "primary", date: today, start: "00:00", end: "23:59", note: "" },
    ]);
    await renderTodo();
    expect(await screen.findByTestId("chip-onCall-dot")).toBeTruthy();
    expect(screen.getByRole("button", { name: "On-call, on call now" })).toBeTruthy();
    expect(screen.queryByTestId("chip-vacation-dot")).toBeNull();
  });

  it("makes up a missed habit day and refreshes the streaks", async () => {
    fetchOneStepStreaks.mockResolvedValue({
      "walk 20 min": {
        current: 0,
        longest: 4,
        makeUp: { dueDate: "2026-11-30", restores: 4 },
      },
    });
    await renderTodo();
    fetchOneStepStreaks.mockClear();

    fireEvent.press(screen.getByLabelText("More actions for Walk 20 min"));
    fireEvent.press(screen.getByRole("button", { name: "Make up Mon" }));
    fireEvent.press(await screen.findByRole("button", { name: "I made it up" }));

    await waitFor(() => expect(tasksApi.makeUp).toHaveBeenCalledWith("h1"));
    await waitFor(() => expect(fetchOneStepStreaks).toHaveBeenCalled());
  });

  it("reports a refused make-up in the action banner", async () => {
    fetchOneStepStreaks.mockResolvedValue({
      "walk 20 min": {
        current: 0,
        longest: 4,
        makeUp: { dueDate: "2026-11-30", restores: 4 },
      },
    });
    tasksApi.makeUp.mockRejectedValueOnce(new Error("2026-11-30 has already been made up"));
    await renderTodo();

    fireEvent.press(screen.getByLabelText("More actions for Walk 20 min"));
    fireEvent.press(screen.getByRole("button", { name: "Make up Mon" }));
    fireEvent.press(await screen.findByRole("button", { name: "I made it up" }));

    expect(await screen.findByText(/already been made up/)).toBeTruthy();
  });

  it("reports a failed action in a dismissible banner", async () => {
    tasksApi.update.mockRejectedValueOnce(new Error("Server down"));
    await renderTodo();
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Review roadmap" as done' }));
    expect(await screen.findByText("Action failed: Server down")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText("Action failed: Server down")).toBeNull();
  });

  it("offers Retry when the list can't load", async () => {
    headersApi.getAll.mockRejectedValueOnce(new Error("Network request failed"));
    render(<TodoScreen />);
    expect(await screen.findByText("Network request failed")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Review roadmap")).toBeTruthy();
  });

  it("keeps the view chips and panels usable when the list can't load", async () => {
    headersApi.getAll.mockRejectedValue(new Error("Network request failed"));
    render(<TodoScreen />);
    expect(await screen.findByText("Network request failed")).toBeTruthy();
    expect(screen.queryByLabelText("Add header")).toBeNull();
    fireEvent.press(screen.getByTestId("chip-goals"));
    expect(screen.getByText("Goals panel")).toBeTruthy();
    expect(screen.queryByText("Network request failed")).toBeNull();
    expect(screen.getByLabelText("Add goal")).toBeTruthy();
  });
});

describe("TodoScreen — dialogs keep their failures", () => {
  it("keeps Add task open with the error inside it", async () => {
    tasksApi.create.mockRejectedValueOnce(new Error("Server down"));
    await renderTodo();
    fireEvent.press(screen.getByLabelText("Add task to Work"));
    fireEvent.changeText(screen.getByLabelText("Task name"), "Write retro");
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    // Behind the sheet and inside it; the draft is kept for a retry
    expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
    expect(screen.getByLabelText("Task name").props.value).toBe("Write retro");
  });

  it("keeps Add header open with the error inside it", async () => {
    headersApi.create.mockRejectedValueOnce(new Error("Name taken"));
    await renderTodo();
    fireEvent.press(screen.getByLabelText("Add header"));
    fireEvent.changeText(screen.getByLabelText("Header name"), "Home");
    // The sheet's own "Add header" (the title-bar "+" shares the name)
    fireEvent.press(screen.getAllByRole("button", { name: "Add header" }).at(-1));
    expect(await screen.findAllByText("Action failed: Name taken")).toHaveLength(2);
    expect(screen.getByLabelText("Header name").props.value).toBe("Home");
  });

  it("keeps the delete confirm open with the error inside it", async () => {
    tasksApi.remove.mockRejectedValueOnce(new Error("Server down"));
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Book flights"));
    fireEvent.press(screen.getByRole("button", { name: "Delete task" }));
    fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
    expect(screen.getByText('Delete task "Book flights"?')).toBeTruthy();
  });

  // Found on Android: sheets opened from rows sit under this ScrollView in the
  // responder tree, so with the default "never" the first tap on a sheet's
  // Save only closed the keyboard and the press was lost.
  it("lets a sheet's buttons work on the first tap while the keyboard is open", async () => {
    await renderTodo();
    const lists = screen.UNSAFE_getAllByType(ScrollView).filter((v) => !v.props.horizontal);
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) expect(list.props.keyboardShouldPersistTaps).toBe("handled");
  });
});

describe("TodoScreen — vacations and reminders", () => {
  it("silences reminders for a trip booked in the Vacation view straight away", async () => {
    await renderTodo();
    fireEvent.press(screen.getByTestId("chip-vacation"));
    await screen.findByText("Vacation panel");
    const trip = { _id: "v1", startDate: today, endDate: today, note: "" };
    syncDailyReminders.mockClear();
    act(() => mockPanelProps.Vacation.onVacationsChanged([trip]));
    await waitFor(() =>
      expect(syncDailyReminders).toHaveBeenLastCalledWith(expect.any(Array), [trip]),
    );
  });

  it("pull-to-refresh also refreshes vacations and on-call shifts", async () => {
    await renderTodo();
    const vacationLoads = vacationsApi.getAll.mock.calls.length;
    const onCallLoads = onCallApi.getAll.mock.calls.length;
    const list = screen.UNSAFE_getAllByType(ScrollView).find((v) => v.props.refreshControl);
    await act(async () => list.props.refreshControl.props.onRefresh());
    await waitFor(() => expect(vacationsApi.getAll.mock.calls.length).toBe(vacationLoads + 1));
    expect(onCallApi.getAll.mock.calls.length).toBe(onCallLoads + 1);
  });
});

describe("TodoScreen — drag to reorder", () => {
  // A one-finger touch at page y, as React Native's responder system reports
  // it (the PanResponder reads the gesture from touchHistory).
  const touch = (y, prevY, t) => ({
    nativeEvent: { touches: [{ pageX: 0, pageY: y }], changedTouches: [], pageX: 0, pageY: y, timestamp: t },
    touchHistory: {
      mostRecentTimeStamp: t,
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      touchBank: [
        {
          touchActive: true,
          startPageX: 0,
          startPageY: 100,
          startTimeStamp: 0,
          currentPageX: 0,
          currentPageY: y,
          currentTimeStamp: t,
          previousPageX: 0,
          previousPageY: prevY,
          previousTimeStamp: t - 1,
        },
      ],
    },
  });

  /** Lay the Work rows out 50pt tall, one under another. */
  function layOutWork() {
    ["t1", "t2", "t3"].forEach((id, i) =>
      fireEvent(screen.getByTestId(`reorder-row-${id}`), "layout", {
        nativeEvent: { layout: { x: 0, y: i * 50, width: 320, height: 50 } },
      }),
    );
  }

  /** Press a task's grip, move it `dy` points, let go. */
  function dragBy(id, dy) {
    const grip = screen.getByTestId(`grip-${id}`);
    fireEvent(grip, "responderGrant", touch(100, 100, 1));
    fireEvent(grip, "responderMove", touch(100 + dy, 100, 2));
    fireEvent(grip, "responderRelease", touch(100 + dy, 100 + dy, 3));
  }

  const mainScroll = () =>
    screen.UNSAFE_getAllByType(ScrollView).find((v) => v.props.keyboardShouldPersistTaps === "handled");

  it("puts a grip on every task in a header list, labelled for screen readers", async () => {
    await renderTodo();
    for (const name of ["Review roadmap", "Fix flaky CI", "Book flights", "Walk 20 min"]) {
      expect(screen.getByLabelText(`Reorder ${name}`)).toBeTruthy();
    }
  });

  it("keeps Move up / Move down out of the task's ⋯ menu", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Fix flaky CI"));
    expect(screen.getByRole("button", { name: "Edit task" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
  });

  it("moves a task only among its own header's tasks in a By Date group", async () => {
    tasksApi.getAll.mockImplementation((id) =>
      Promise.resolve(
        id === "w"
          ? [
              { ...TASKS.w[0], priority: 0 },
              { ...TASKS.w[1], priority: 1, ecd: { type: "date", value: today } },
              TASKS.w[2],
            ]
          : TASKS[id],
      ),
    );
    await renderTodo();
    fireEvent.press(screen.getByRole("tab", { name: "By date" }));
    await screen.findByText("Review roadmap");

    const actions = (name) =>
      screen.getByLabelText(`Reorder ${name}`).props.accessibilityActions.map((a) => a.name);
    // Today's group: Work's two tasks, then the One Step habit
    expect(actions("Review roadmap")).toEqual(["moveDown"]);
    expect(actions("Fix flaky CI")).toEqual(["moveUp"]);
    expect(actions("Walk 20 min")).toEqual([]);

    fireEvent(screen.getByLabelText("Reorder Review roadmap"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });
    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t1", { priority: 1 }));
  });

  it("drags a task up and saves the move once, at the new priority", async () => {
    await renderTodo();
    layOutWork();
    tasksApi.getAll.mockImplementation((id) =>
      Promise.resolve(id === "w" ? [TASKS.w[1], TASKS.w[0], TASKS.w[2]] : TASKS[id]),
    );

    const grip = screen.getByTestId("grip-t2");
    fireEvent(grip, "responderGrant", touch(100, 100, 1));
    expect(mainScroll().props.scrollEnabled).toBe(false); // the page holds still
    fireEvent(grip, "responderMove", touch(40, 100, 2));
    fireEvent(grip, "responderRelease", touch(40, 40, 3));

    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t2", { priority: 0 }));
    expect(tasksApi.update).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(syncProjectTaskOrderForTodo).toHaveBeenCalledWith(["t2", "t1", "t3"]),
    );
    expect(mainScroll().props.scrollEnabled).toBe(true);
  });

  it("never drops an undone task among the done ones", async () => {
    await renderTodo();
    layOutWork();
    dragBy("t1", 200); // past "Book flights", which is done
    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t1", { priority: 1 }));
    expect(tasksApi.update).not.toHaveBeenCalledWith("t1", { priority: 2 });
  });

  it("never lifts a done task above the undone ones", async () => {
    await renderTodo();
    layOutWork();
    dragBy("t3", -200);
    await act(async () => {});
    expect(tasksApi.update).not.toHaveBeenCalled();
  });

  it("offers screen readers only the moves the done barrier allows", async () => {
    await renderTodo();
    const actions = (name) =>
      screen.getByLabelText(`Reorder ${name}`).props.accessibilityActions.map((a) => a.name);
    expect(actions("Review roadmap")).toEqual(["moveDown"]);
    expect(actions("Fix flaky CI")).toEqual(["moveUp"]); // "Book flights" below is done
    expect(actions("Book flights")).toEqual([]);
  });

  it("moves a task down from the screen reader's Move down action", async () => {
    await renderTodo();
    fireEvent(screen.getByLabelText("Reorder Review roadmap"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });
    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t1", { priority: 1 }));
    await waitFor(() => expect(tasksApi.getAll).toHaveBeenCalledWith("w"));
  });

  it("shows the failure banner when a move can't be saved", async () => {
    await renderTodo();
    tasksApi.update.mockRejectedValueOnce(new Error("Server down"));
    fireEvent(screen.getByLabelText("Reorder Review roadmap"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });
    expect(await screen.findByText("Action failed: Server down")).toBeTruthy();
  });

  it("puts a grip on every header, labelled for screen readers", async () => {
    await renderTodo();
    expect(screen.getByLabelText("Reorder header Work")).toBeTruthy();
    expect(screen.getByLabelText("Reorder header One Step At A Time")).toBeTruthy();
    expect(screen.getByLabelText("Reorder header Work").props.accessibilityActions.map((a) => a.name)).toEqual([
      "moveDown",
    ]);
  });

  it("drags a header below the next one and saves the move once", async () => {
    await renderTodo();
    // The two header cards, 200pt and 100pt tall
    fireEvent(screen.getByTestId("reorder-row-w"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 200 } },
    });
    fireEvent(screen.getByTestId("reorder-row-o"), "layout", {
      nativeEvent: { layout: { x: 0, y: 200, width: 320, height: 100 } },
    });
    headersApi.getAll.mockResolvedValue([HEADERS[1], HEADERS[0]]);

    const grip = screen.getByTestId("header-grip-w");
    fireEvent(grip, "responderGrant", touch(100, 100, 1));
    expect(mainScroll().props.scrollEnabled).toBe(false);
    fireEvent(grip, "responderMove", touch(160, 100, 2));
    fireEvent(grip, "responderRelease", touch(160, 160, 3));

    await waitFor(() => expect(headersApi.update).toHaveBeenCalledWith("w", { priority: 1 }));
    expect(headersApi.update).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(headersApi.getAll).toHaveBeenCalledTimes(2)); // reloads order
    expect(mainScroll().props.scrollEnabled).toBe(true);
  });

  it("moves a header from the screen reader's Move down action", async () => {
    await renderTodo();
    fireEvent(screen.getByLabelText("Reorder header Work"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });
    await waitFor(() => expect(headersApi.update).toHaveBeenCalledWith("w", { priority: 1 }));
  });

  it("keeps the failure banner after a header move that can't be saved", async () => {
    await renderTodo();
    headersApi.update.mockRejectedValueOnce(new Error("Server down"));
    fireEvent(screen.getByLabelText("Reorder header Work"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });
    expect(await screen.findByText("Action failed: Server down")).toBeTruthy();
  });
});

describe("TodoScreen — collapsible sections", () => {
  it("starts every header open", async () => {
    await renderTodo();
    expect(screen.getByLabelText("Collapse Work").props.accessibilityState).toEqual({ expanded: true });
    expect(screen.getByLabelText("Collapse One Step At A Time")).toBeTruthy();
    expect(screen.getByText("Review roadmap")).toBeTruthy();
    expect(screen.getByText("Walk 20 min")).toBeTruthy();
  });

  it("collapses a header to a preview of its open tasks, and expands it again", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("Collapse Work"));

    const toggle = screen.getByLabelText("Expand Work");
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(screen.queryByLabelText("Reorder Review roadmap")).toBeNull();
    expect(screen.queryByText("Book flights")).toBeNull();
    // Open tasks only, in order, on one line under the name
    expect(screen.getByText("Review roadmap · Fix flaky CI")).toBeTruthy();
    // The header keeps its count, "+" and "⋯"; other headers stay open
    expect(screen.getByLabelText("Add task to Work")).toBeTruthy();
    expect(screen.getByText("Walk 20 min")).toBeTruthy();

    fireEvent.press(toggle);
    expect(screen.getByLabelText("Reorder Review roadmap")).toBeTruthy();
    expect(screen.queryByText("Review roadmap · Fix flaky CI")).toBeNull();
  });

  it("folds and unfolds a header from a tap on its name, like the chevron", async () => {
    await renderTodo();
    fireEvent.press(screen.getByRole("header", { name: "Work" }));
    expect(screen.getByLabelText("Expand Work")).toBeTruthy();
    expect(screen.queryByText("Review roadmap")).toBeNull();
    fireEvent.press(screen.getByRole("header", { name: "Work" }));
    expect(screen.getByLabelText("Collapse Work")).toBeTruthy();
    expect(screen.getByText("Review roadmap")).toBeTruthy();
  });

  it("collapses and expands a By Date group, starting open", async () => {
    await renderTodo();
    fireEvent.press(screen.getByRole("tab", { name: "By date" }));
    await screen.findByText("Review roadmap");
    const toggles = screen.getAllByLabelText(/^Collapse /);
    expect(toggles.length).toBeGreaterThan(1);
    const label = toggles[0].props.accessibilityLabel.replace(/^Collapse /, "");

    fireEvent.press(toggles[0]);
    expect(screen.getByLabelText(`Expand ${label}`)).toBeTruthy();
    expect(screen.queryByText("Review roadmap")).toBeNull();
    expect(screen.getByText(/^Review roadmap/)).toBeTruthy(); // the preview line

    fireEvent.press(screen.getByLabelText(`Expand ${label}`));
    expect(screen.getByLabelText(`Collapse ${label}`)).toBeTruthy();
  });
});
