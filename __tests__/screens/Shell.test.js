import React from "react";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react-native";
import { BackHandler, ScrollView } from "react-native";
import Shell from "../../screens/Shell";
import * as headersApi from "../../api/headers";
import * as tasksApi from "../../api/tasks";
import * as vacationsApi from "../../api/vacations";
import * as restartApi from "../../api/restart";
import * as onCallApi from "../../api/oncall";
import * as countsApi from "../../api/counts";
import * as goalsApi from "../../api/goals";
import * as journalApi from "../../api/journal";
import * as projectsApi from "../../api/projects";
import * as dreamPhotos from "../../state/dreamPhotos";
import { syncDailyReminders } from "../../utils/notifications";
import { addDaysToDateKey, todayDateKey } from "../../utils/ecd";
import { longDate } from "../../utils/planner";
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
jest.mock("../../state/dreamPhotos", () => ({ sync: jest.fn(() => Promise.resolve()) }));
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

jest.mock("../../api/goals", () => ({ getAll: jest.fn(), update: jest.fn(() => Promise.resolve({})) }));
jest.mock("../../api/projects", () => ({ update: jest.fn(() => Promise.resolve({})) }));
jest.mock("../../api/lifeevents", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../../api/affirmations", () => ({ getAll: jest.fn(() => Promise.resolve([])) }));
jest.mock("../../api/counts", () => ({
  getAll: jest.fn(() => Promise.resolve([])),
  create: jest.fn((body) => Promise.resolve({ _id: `c-${body.minutes}`, ...body })),
  update: jest.fn(),
  remove: jest.fn(() => Promise.resolve({})),
}));
jest.mock("../../api/reminders", () => ({ get: jest.fn(() => Promise.reject(new Error("offline"))) }));
jest.mock("../../api/journal", () => ({
  get: jest.fn(),
  save: jest.fn(() => Promise.resolve({})),
}));

// Pages are tested on their own; here they only need to show up. Each mocked
// page's latest props are kept, so a test can play its callbacks.
const mockPageProps = {};
const mockBroken = new Set(); // pages that throw while drawing
function mockPage(label) {
  const React = require("react");
  const { Text } = require("react-native");
  return function Page(props) {
    mockPageProps[label] = props;
    if (mockBroken.has(label)) throw new Error(`${label} broke`);
    return <Text>{`${label} page`}</Text>;
  };
}
jest.mock("../../components/InsightsSection", () => mockPage("Insights"));
jest.mock("../../components/EventsSection", () => mockPage("Lists"));
jest.mock("../../components/LifeEventsSection", () => mockPage("Dates"));
jest.mock("../../components/CallsSection", () => mockPage("Calls"));
jest.mock("../../components/GoalsSection", () => mockPage("Goals"));
jest.mock("../../components/DreamBoard", () => mockPage("Dream Board"));
jest.mock("../../components/CounterPanel", () => mockPage("Counter"));
jest.mock("../../components/ProjectsSection", () => mockPage("Projects"));
jest.mock("../../components/VacationSection", () => mockPage("Trips"));
jest.mock("../../components/OnCallSection", () => mockPage("On call"));
jest.mock("../../components/RemindersPanel", () => mockPage("Reminders"));
jest.mock("../../screens/JournalScreen", () => {
  const Page = mockPage("Journal");
  return function Journal(props) {
    return (
      <>
        {props.top}
        {props.notices}
        <Page {...props} />
      </>
    );
  };
});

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
  fetchOneStepStreaks.mockResolvedValue(null);
  goalsApi.getAll.mockResolvedValue([]);
  journalApi.get.mockImplementation((date) => Promise.resolve({ ...PAGE, date }));
});

const PAGE = { habits: [], achieved: [], notes: "", worked: "", tomorrow: null };
const tab = (key) => fireEvent.press(screen.getByTestId(`tab-${key}`));
const view = (name) => fireEvent.press(screen.getByRole("tab", { name }));

// The app opens on Today; most tests exercise the Tasks view.
async function renderToday() {
  render(<Shell />);
  await screen.findByText("Review roadmap");
}

async function renderTodo() {
  await renderToday();
  tab("tasks");
  await screen.findByText("Work");
}

/** Pick a grouping from the Tasks view's "View by" dropdown. */
async function viewTasksBy(label) {
  fireEvent.press(screen.getByTestId("view-by"));
  fireEvent.press(screen.getByRole("button", { name: label }));
  // On iOS the choice runs once the sheet has closed
  await screen.findByLabelText(`View by: ${label}`);
}

describe("Today", () => {
  it("opens on Today: open tasks due today or earlier, names only", async () => {
    await renderToday();
    expect(screen.getByRole("tab", { name: /^Today/ })).toBeSelected();
    const list = screen.getByTestId("today-list");
    // Header order, then task order — the done and undated task stay off.
    expect(within(list).getAllByRole("checkbox").map((c) => c.props.accessibilityLabel)).toEqual([
      'Mark "Review roadmap" as done',
      'Mark "Fix flaky CI" as done',
      'Mark "Walk 20 min" as done',
    ]);
    expect(screen.queryByText("Book flights")).toBeNull();
    // No headers, dates or menus on Today.
    expect(screen.queryByText("Work")).toBeNull();
    expect(screen.queryByText(/^Overdue/)).toBeNull();
    expect(screen.queryByLabelText(/^More actions/)).toBeNull();
  });

  it("shows the quote, and the restart line after a fresh start", async () => {
    restartApi.getLatest.mockResolvedValue({ _id: "r1", date: addDaysToDateKey(today, -1) });
    await renderToday();
    expect(screen.getByTestId("today-quote")).toBeTruthy();
    expect(await screen.findByTestId("today-restart")).toBeTruthy();
    expect(screen.getByText(/· Day 2$/)).toBeTruthy();
  });

  it("shows no restart line when there has never been one", async () => {
    await renderToday();
    await waitFor(() => expect(restartApi.getLatest).toHaveBeenCalled());
    expect(screen.queryByTestId("today-restart")).toBeNull();
  });

  it("marks a task done from Today and mirrors it like the task list does", async () => {
    await renderToday();
    tasksApi.getAll.mockImplementation((id) =>
      Promise.resolve(
        id === "w"
          ? TASKS.w.map((t) =>
              t._id === "t1" ? { ...t, done: true, doneAt: new Date().toISOString() } : t,
            )
          : TASKS[id],
      ),
    );
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Review roadmap" as done' }));
    // It counts at once, before the save comes back
    expect(screen.getByLabelText("1 of 3 done today")).toBeTruthy();
    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t1", { done: true }));
    await waitFor(() => expect(syncProjectTasksForTodoDone).toHaveBeenCalledWith("t1", true));
    // …and the row moves to Done today a moment later
    const done = await screen.findByTestId("today-done");
    expect(within(done).getByText("Review roadmap")).toBeTruthy();
    const list = within(screen.getByTestId("today-list"));
    expect(list.queryByText("Review roadmap")).toBeNull();
    expect(list.getByText("Fix flaky CI")).toBeTruthy();
  });

  it("puts the row back when the save fails", async () => {
    await renderToday();
    tasksApi.update.mockRejectedValueOnce(new Error("offline"));
    fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Review roadmap" as done' }));
    expect(screen.getByLabelText("1 of 3 done today")).toBeTruthy();
    expect(await screen.findByText(/Action failed: offline/)).toBeTruthy();
    expect(screen.getByLabelText("0 of 3 done today")).toBeTruthy();
    expect(syncProjectTasksForTodoDone).not.toHaveBeenCalled();
  });

  it("stays on Today when its tab is tapped again, and returns from Tasks", async () => {
    await renderToday();
    tab("today");
    expect(screen.getByTestId("today-list")).toBeTruthy();
    tab("tasks");
    expect(await screen.findByText("Work")).toBeTruthy();
    tab("today");
    expect(screen.getByTestId("today-list")).toBeTruthy();
    expect(screen.queryByText("Work")).toBeNull();
    await act(async () => {}); // each page change re-reads the quieter data
  });
});

describe("Tasks", () => {
  it("sums up the list over it", async () => {
    await renderTodo();
    expect(screen.getByTestId("task-summary")).toHaveTextContent("3 open · 3 due");
    expect(screen.getByText("Work")).toBeTruthy();
    expect(
      screen.getByText("Overdue · " + addDaysToDateKey(today, -2).slice(5).replace("-", "/")),
    ).toBeTruthy();
  });

  it("groups by headers by default and switches from the View by dropdown", async () => {
    await renderTodo();
    expect(screen.getByLabelText("View by: Headers")).toBeTruthy();
    expect(screen.getByLabelText("Collapse Work")).toBeTruthy();

    await viewTasksBy("Date");
    expect(screen.getByText("Overdue")).toBeTruthy();
    expect(screen.queryByLabelText("Collapse Work")).toBeNull();

    // The choice survives a visit to Today
    tab("today");
    tab("tasks");
    expect(screen.getByLabelText("View by: Date")).toBeTruthy();

    await viewTasksBy("Headers");
    expect(screen.getByLabelText("Collapse Work")).toBeTruthy();
  });

  it("groups open tasks by date into Today and Overdue, hiding done ones", async () => {
    await renderTodo();
    await viewTasksBy("Date");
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

  it("names no header on cards grouped by headers", async () => {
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

  it("deletes an unfinished task without asking why", async () => {
    await renderTodo();
    fireEvent.press(screen.getByLabelText("More actions for Fix flaky CI"));
    fireEvent.press(screen.getByRole("button", { name: "Delete task" }));
    expect(await screen.findByText('Delete task "Fix flaky CI"?')).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(tasksApi.remove).toHaveBeenCalledWith("t2"));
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
    render(<Shell />);
    expect(await screen.findByText("Network request failed")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Review roadmap")).toBeTruthy();
  });

  it("keeps the other pages usable when the list can't load", async () => {
    headersApi.getAll.mockRejectedValue(new Error("Network request failed"));
    render(<Shell />);
    expect(await screen.findByText("Network request failed")).toBeTruthy();
    tab("goals");
    expect(screen.getByText("Goals page")).toBeTruthy();
    expect(screen.queryByText("Network request failed")).toBeNull();
    await act(async () => {});
  });
});

describe("Tasks — dialogs keep their failures", () => {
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

describe("Tasks — vacations and reminders", () => {
  it("silences reminders for a trip as soon as it is booked", async () => {
    await renderTodo();
    fireEvent.press(screen.getByTestId("tab-more"));
    fireEvent.press(screen.getByRole("button", { name: "Time away" }));
    await screen.findByText("Trips page");
    const trip = { _id: "v1", startDate: today, endDate: today, note: "" };
    vacationsApi.getAll.mockResolvedValue([trip]);
    syncDailyReminders.mockClear();
    await act(() => mockPageProps.Trips.onVacationsChanged());
    await waitFor(() =>
      expect(syncDailyReminders).toHaveBeenLastCalledWith(
        expect.objectContaining({ headers: expect.any(Array), vacations: [trip] }),
      ),
    );
    vacationsApi.getAll.mockResolvedValue([]);
  });

  it("pull-to-refresh also refreshes vacations and on-call shifts", async () => {
    await renderTodo();
    const vacationLoads = vacationsApi.getAll.mock.calls.length;
    const onCallLoads = onCallApi.getAll.mock.calls.length;
    const list = screen.UNSAFE_getAllByType(ScrollView).find((v) => v.props.refreshControl);
    expect(dreamPhotos.sync).toHaveBeenCalledTimes(1); // at the start of the app
    await act(async () => list.props.refreshControl.props.onRefresh());
    expect(dreamPhotos.sync).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(vacationsApi.getAll.mock.calls.length).toBe(vacationLoads + 1));
    expect(onCallApi.getAll.mock.calls.length).toBe(onCallLoads + 1);
  });
});

describe("Tasks — drag to reorder", () => {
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
    await viewTasksBy("Date");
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
    // …and a drag down from the top never pulls to refresh (Android)
    expect(mainScroll().props.refreshControl.props.enabled).toBe(false);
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

describe("Tasks — collapsible sections", () => {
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
    await viewTasksBy("Date");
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

describe("Pages", () => {
  it("keeps every page a tap or two away", async () => {
    await renderToday();
    expect(screen.getByText(longDate(today))).toBeTruthy();

    tab("tasks");
    view("Projects");
    expect(screen.getByText("Projects page")).toBeTruthy();
    view("Lists");
    expect(screen.getByText("Lists page")).toBeTruthy();
    act(() => mockPageProps.Lists.onViewTodo());
    expect(screen.getByTestId("task-summary")).toBeTruthy();

    tab("goals");
    expect(screen.getByText("Goals page")).toBeTruthy();
    view("Dream Board");
    expect(screen.getByText("Dream Board page")).toBeTruthy();
    view("Counter");
    expect(screen.getByText("Counter page")).toBeTruthy();

    tab("insights");
    expect(mockPageProps.Insights.view).toBe("patterns");
    view("All time");
    expect(mockPageProps.Insights.view).toBe("alltime");
    view("Coach");
    expect(mockPageProps.Insights.view).toBe("coach");

    tab("journal");
    expect(screen.getByText("Journal page")).toBeTruthy();

    for (const [name, page] of [
      ["People", "Calls page"],
      ["Time away", "Trips page"],
      ["Reminders", "Reminders page"],
    ]) {
      fireEvent.press(screen.getByTestId("tab-more"));
      fireEvent.press(screen.getByRole("button", { name }));
      expect(await screen.findByText(page)).toBeTruthy();
    }
    await act(async () => {});
  });

  it("keeps the rest of the app working when one page breaks", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    mockBroken.add("Insights").add("Journal");
    await renderToday();
    tab("insights");
    expect(screen.getByText(/Insights broke/)).toBeTruthy();
    tab("journal");
    expect(screen.getByText(/Journal broke/)).toBeTruthy();
    tab("today");
    expect(screen.getByTestId("today-list")).toBeTruthy();

    // Mended by the time the page is opened again
    mockBroken.clear();
    tab("insights");
    expect(screen.getByText("Insights page")).toBeTruthy();
    logged.mockRestore();
    await act(async () => {});
  });

  it("goes back to Today first, and leaves the app from there", async () => {
    const add = jest.spyOn(BackHandler, "addEventListener");
    await renderToday();
    expect(add).not.toHaveBeenCalled();
    tab("goals");
    const [, goBack] = add.mock.calls.at(-1);
    act(() => expect(goBack()).toBe(true));
    expect(screen.getByTestId("today-list")).toBeTruthy();
    add.mockRestore();
    await act(async () => {});
  });

  it("ticks the next task from any page, and the same sun moves", async () => {
    await renderToday();
    expect(screen.queryByTestId("next-bar")).toBeNull();
    tab("goals");
    expect(screen.getByLabelText("0 of 3 done today")).toBeTruthy();
    expect(screen.getByTestId("next-bar")).toHaveTextContent("Next: Review roadmapDone");
    tasksApi.getAll.mockImplementation((id) =>
      Promise.resolve(
        id === "w"
          ? TASKS.w.map((t) =>
              t._id === "t1" ? { ...t, done: true, doneAt: new Date().toISOString() } : t,
            )
          : TASKS[id],
      ),
    );
    fireEvent.press(screen.getByRole("button", { name: "Done: Review roadmap" }));
    expect(screen.getByLabelText("1 of 3 done today")).toBeTruthy();
    expect(screen.getByTestId("next-bar")).toHaveTextContent("Next: Fix flaky CIDone");
    await waitFor(() => expect(tasksApi.update).toHaveBeenCalledWith("t1", { done: true }));
  });

  it("asks about yesterday before the bar ticks a habit that can still be saved", async () => {
    tasksApi.getAll.mockImplementation((id) => Promise.resolve(id === "o" ? TASKS.o : []));
    fetchOneStepStreaks.mockResolvedValue({
      "walk 20 min": {
        current: 0,
        longest: 4,
        makeUp: { dueDate: "2026-11-30", restores: 4 },
      },
    });
    render(<Shell />);
    await screen.findByText("Walk 20 min");
    tab("goals");
    fireEvent.press(screen.getByRole("button", { name: "Done: Walk 20 min" }));
    expect(tasksApi.update).not.toHaveBeenCalled();
    fireEvent.press(await screen.findByRole("button", { name: "Yes, I did both" }));
    await waitFor(() => expect(tasksApi.makeUp).toHaveBeenCalledWith("h1"));
  });

  it("puts what is open on the bar, and a dot on More during a trip or a shift", async () => {
    await renderToday();
    expect(screen.getByRole("tab", { name: "Today, 3 open" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tasks, 3 open" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "More" })).toBeTruthy();
    screen.unmount();

    onCallApi.getAll.mockResolvedValueOnce([
      { _id: "s1", type: "primary", date: today, start: "00:00", end: "23:59", note: "" },
    ]);
    await renderToday();
    expect(await screen.findByRole("tab", { name: "More, on call now" })).toBeTruthy();
    fireEvent.press(screen.getByTestId("oncall-banner"));
    expect(screen.getByText("On call page")).toBeTruthy();
    await act(async () => {});
  });

  it("shows an active trip on every page but Time away, where it leads", async () => {
    vacationsApi.getStatus.mockResolvedValue({
      onVacation: true,
      active: { dayOfVacation: 2, totalDays: 5, note: "Goa" },
    });
    await renderToday();
    const banner = await screen.findByTestId("vacation-banner");
    expect(within(banner).getByText(/day 2 of 5 · Goa/)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "More, on vacation now" })).toBeTruthy();
    fireEvent.press(banner);
    expect(screen.getByText("Trips page")).toBeTruthy();
    expect(screen.queryByTestId("vacation-banner")).toBeNull();
    await act(async () => {});
  });

  it("tells a fresh start to Today and the streaks", async () => {
    await renderToday();
    tab("insights");
    await act(async () => {});
    const before = restartApi.getLatest.mock.calls.length;
    fetchOneStepStreaks.mockClear();
    await act(async () => mockPageProps.Insights.onRestarted());
    expect(restartApi.getLatest.mock.calls.length).toBe(before + 1);
    expect(fetchOneStepStreaks).toHaveBeenCalled();
  });
});

describe("Moments", () => {
  const DHUN = { ...TASKS.o[0], _id: "h2", name: "Dhun" };
  const doneNow = (t) => ({ ...t, done: true, doneAt: new Date().toISOString() });

  it("stops for a milestone, and leads to its beads", async () => {
    tasksApi.getAll.mockImplementation((id) => Promise.resolve(id === "o" ? [DHUN] : []));
    fetchOneStepStreaks.mockResolvedValue({
      dhun: { current: 6, longest: 6, makeUp: null, results: [], beads: 6 },
    });
    render(<Shell />);
    fireEvent.press(await screen.findByRole("checkbox", { name: 'Mark "Dhun" as done' }));
    const moment = await screen.findByTestId("moment");
    expect(within(moment).getByText("7 days of Dhun")).toBeTruthy();
    fireEvent.press(within(moment).getByRole("button", { name: "See its beads" }));
    expect(screen.getByText("Goals page")).toBeTruthy();
    expect(screen.queryByTestId("moment")).toBeNull();
    await act(async () => {});
  });

  it("stops for a finished project, which goes on the shelf in Goals", async () => {
    await renderToday();
    tab("tasks");
    view("Projects");
    const project = {
      _id: "p1",
      name: "Kitchen shelves",
      tasks: [{ name: "Buy wood", done: true }, { name: "Paint", done: true }],
    };
    await act(async () => mockPageProps.Projects.onProjectTicked(project));
    expect(screen.getByText("Kitchen shelves is finished")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Put it on the shelf" }));
    await waitFor(() =>
      expect(projectsApi.update).toHaveBeenCalledWith("p1", { finished: true }),
    );
    expect(await screen.findByText("Goals page")).toBeTruthy();
  });

  it("takes both counts of the day beside Dhun, kept apart", async () => {
    tasksApi.getAll.mockImplementation((id) =>
      Promise.resolve(id === "o" ? [doneNow(DHUN), TASKS.o[0]] : []),
    );
    fetchOneStepStreaks.mockResolvedValue({
      dhun: { current: 6, longest: 6, makeUp: null, results: [] },
    });
    render(<Shell />);
    fireEvent.press(await screen.findByRole("button", { name: "Add count for Dhun" }));
    // The list is read again once both are saved
    countsApi.getAll.mockImplementation(() =>
      Promise.all(countsApi.create.mock.results.map((r) => r.value)),
    );
    const sheet = within(await screen.findByTestId("count-sheet"));
    fireEvent.changeText(sheet.getByLabelText("Add to count"), "2,400");
    fireEvent.changeText(sheet.getByLabelText(/10-minute average/i), "785");
    fireEvent.press(sheet.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(countsApi.create).toHaveBeenCalledTimes(2));
    expect(countsApi.create.mock.calls.map(([c]) => [c.count, c.minutes])).toEqual(
      expect.arrayContaining([
        [2400, null],
        [785, 10],
      ]),
    );
    await waitFor(() => expect(screen.queryByTestId("count-sheet")).toBeNull());
    expect(journalApi.save).toHaveBeenCalledWith(today, {
      habits: ["Dhun - 2,400 total · 785 in 10 min"],
      base: { habits: [] },
    });
  });

  describe("adding to the count", () => {
    const entry = { habitName: "Dhun", date: "2026-12-20", total: 600, inTen: null };
    const first = { _id: "c1", ...entry, count: 2400, minutes: null, source: "app" };
    const openCounter = async (saved) => {
      countsApi.getAll.mockImplementation(() => Promise.resolve([...saved]));
      countsApi.create.mockImplementation((body) => {
        const made = { _id: `c${saved.length + 1}`, source: "app", ...body };
        saved.push(made);
        return Promise.resolve(made);
      });
      await renderToday();
      tab("goals");
      view("Counter");
      await waitFor(() => expect(mockPageProps.Counter.counts).toHaveLength(saved.length));
    };

    it("adds every total of a day, never over an earlier one", async () => {
      await openCounter([first]);
      await act(async () => mockPageProps.Counter.onSave(entry));
      await act(async () => mockPageProps.Counter.onSave({ ...entry, total: 100 }));
      expect(countsApi.update).not.toHaveBeenCalled();
      expect(mockPageProps.Counter.counts.map((c) => c.count)).toEqual([2400, 600, 100]);
      expect(journalApi.save).toHaveBeenLastCalledWith(entry.date, {
        habits: ["Dhun - 3,100 total"],
        base: { habits: [] },
      });
    });

    it("never asks for a number again once it was added", async () => {
      await openCounter([first]);
      journalApi.get.mockRejectedValueOnce(new Error("offline"));
      let saved;
      await act(async () => (saved = await mockPageProps.Counter.onSave(entry)));
      expect(saved).toBe(true);
      expect(screen.getByText(/your count was added, but not everything else: offline/)).toBeTruthy();

      // Not added: the form keeps the number
      countsApi.create.mockRejectedValueOnce(new Error("offline"));
      await act(async () => (saved = await mockPageProps.Counter.onSave(entry)));
      expect(saved).toBe(false);
    });

    it("takes a deleted count out of the Journal line", async () => {
      const wrong = { ...first, _id: "c2", count: 1 };
      await openCounter([first, wrong]);
      journalApi.get.mockResolvedValueOnce({ habits: ["Dhun - 2,401 total"] });
      await act(async () => mockPageProps.Counter.onDelete(wrong));
      expect(countsApi.remove).toHaveBeenCalledWith("c2");
      expect(mockPageProps.Counter.counts).toEqual([first]);
      expect(journalApi.save).toHaveBeenLastCalledWith(entry.date, {
        habits: ["Dhun - 2,400 total"],
        base: { habits: ["Dhun - 2,401 total"] },
      });
    });
  });
});

describe("Adding", () => {
  it("adds a task for today under a header picked in the sheet, keeping the words", async () => {
    headersApi.getAll.mockResolvedValue([...HEADERS, { _id: "e", name: "Errands", priority: 2 }]);
    tasksApi.getAll.mockImplementation((id) => Promise.resolve(TASKS[id] || []));
    await renderToday();
    fireEvent.press(screen.getByRole("button", { name: "Add a task for today" }));
    fireEvent.changeText(screen.getByLabelText("Task name"), "Buy milk");
    fireEvent.press(screen.getByRole("button", { name: "Errands" }));
    expect(screen.getByLabelText("Task name").props.value).toBe("Buy milk");
    // Habits belong to a goal, so their header is not on offer
    expect(screen.queryByRole("button", { name: "One Step At A Time" })).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    await waitFor(() =>
      expect(tasksApi.create).toHaveBeenCalledWith({
        name: "Buy milk",
        headerId: "e",
        notes: "",
        ecd: { type: "date", value: today },
      }),
    );
  });

  it("starts the day with what last night's page picked", async () => {
    journalApi.get.mockImplementation((date) =>
      Promise.resolve({
        ...PAGE,
        date,
        tomorrow: date < today ? { name: "Walk 20 min", when: "After waking" } : null,
      }),
    );
    await renderToday();
    expect(await screen.findByTestId("today-first")).toHaveTextContent(
      "Start with Walk 20 min. You said after waking.",
    );
    tab("goals");
    expect(screen.getByTestId("next-bar")).toHaveTextContent("Next: Walk 20 minDone");
    await act(async () => {});
  });
});
