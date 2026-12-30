import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react-native";
import GoalsSection from "../components/GoalsSection";
import * as goalsApi from "../api/goals";
import * as tasksApi from "../api/tasks";
import * as headersApi from "../api/headers";
import * as insightsApi from "../api/insights";
import * as photosApi from "../api/photos";
import * as dreamPhotos from "../state/dreamPhotos";

// Every network-backed module the panel (and utils/goalSync) imports — no
// test ever reaches the backend.
jest.mock("../api/goals", () => ({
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
jest.mock("../api/headers", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));
jest.mock("../api/insights", () => ({
  getStats: jest.fn(),
  getLatest: jest.fn(),
  generate: jest.fn(),
}));
jest.mock("../api/photos", () => ({
  getAll: jest.fn(),
  sized: (url, width) => `${url}?w=${width}`,
}));

const HEALTH = {
  _id: "g1",
  name: "Improve Health and Energy Every Single Day",
  priority: 0,
  // Stored unsorted on purpose: the started step must still render first.
  steps: [
    { name: "Have 1 fruit a day", status: "pending" },
    { name: "Wake up at 6", status: "under_progress", days: ["Mon", "Wed", "Fri"] },
    { name: "Walk 10k steps", status: "pending" },
  ],
};

const READING = {
  _id: "g2",
  name: "Read more",
  priority: 1,
  steps: [],
};

const ONE_STEP = { _id: "h1", name: "One Step At A Time" };

function renderPanel(props = {}) {
  const onTasksChanged = jest.fn();
  render(
    <GoalsSection
      onTasksChanged={onTasksChanged}
      withToday={(_name, streak) => streak}
      beadsOf={(name) => (name === "Wake up at 6" ? 43 : 0)}
      isDoneToday={() => false}
      counts={[]}
      {...props}
    />,
  );
  return { onTasksChanged };
}

/** Rows render in sorted (started-first) order; read the step names off them. */
function stepNamesInOrder() {
  return screen
    .getAllByRole("checkbox")
    .map((cb) => cb.props.accessibilityLabel.replace(/^(Start|Pause) "(.*)"$/, "$2"));
}

beforeEach(() => {
  jest.clearAllMocks();
  goalsApi.getAll.mockResolvedValue([HEALTH, READING]);
  goalsApi.create.mockResolvedValue({});
  goalsApi.update.mockResolvedValue({});
  goalsApi.remove.mockResolvedValue({});
  dreamPhotos.restart();
  photosApi.getAll.mockResolvedValue([]);
  headersApi.getAll.mockResolvedValue([ONE_STEP]);
  headersApi.create.mockResolvedValue(ONE_STEP);
  tasksApi.getAll.mockResolvedValue([
    { _id: "t1", name: "wake up at 6", headerId: "h1" },
  ]);
  tasksApi.create.mockResolvedValue({});
  tasksApi.update.mockResolvedValue({});
  tasksApi.remove.mockResolvedValue({});
  insightsApi.getStats.mockResolvedValue({
    habits: [
      {
        headerName: "One Step At A Time",
        taskName: "Wake up at 6",
        currentStreak: 4,
        longestStreak: 9,
      },
    ],
  });
});

describe("GoalsSection — rendering", () => {
  it("renders goals from the API with progress, badges and the streak", async () => {
    renderPanel();

    // Full goal name, not truncated to a single line
    const name = await screen.findByText(HEALTH.name);
    expect(name.props.numberOfLines).toBe(2);
    expect(screen.getByText("Read more")).toBeTruthy();

    // Same numbers as the old "1/3 under progress" pill
    expect(screen.getByText("1 of 3 under progress")).toBeTruthy();
    expect(screen.getByText("33%")).toBeTruthy();
    expect(screen.getByTestId("goal-g1-progress").props.accessibilityValue.now).toBe(33);

    // Under-progress steps sort above the pending backlog
    expect(stepNamesInOrder()).toEqual([
      "Wake up at 6",
      "Have 1 fruit a day",
      "Walk 10k steps",
    ]);
    expect(screen.getByRole("checkbox", { name: 'Pause "Wake up at 6"' })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: 'Start "Have 1 fruit a day"' })).not.toBeChecked();

    expect(screen.getByText("Under progress")).toBeTruthy();
    expect(screen.getAllByText("Not started")).toHaveLength(2);
    expect(screen.getByText("Mon, Wed, Fri")).toBeTruthy();

    // Streak from GET /insights/stats, matched by task name
    expect(
      await screen.findByLabelText(
        "Current streak: 4 scheduled days in a row (best 9), counting only Mon, Wed, Fri",
      ),
    ).toBeTruthy();

    // A goal with no steps says so, and has no progress line
    expect(screen.getByText("No steps yet — add one!")).toBeTruthy();
    expect(screen.queryByText("0 of 0 under progress")).toBeNull();
  });

  it("shows no flame for a streak of nothing", async () => {
    insightsApi.getStats.mockResolvedValue({
      habits: [
        {
          taskName: "Wake up at 6",
          headerName: "One Step At A Time",
          currentStreak: 0,
          longestStreak: 9,
          beads: 20,
        },
      ],
    });
    renderPanel();
    await screen.findByText(HEALTH.name);
    await act(async () => {}); // the streaks have arrived
    expect(insightsApi.getStats).toHaveBeenCalled();
    expect(screen.queryByLabelText(/Current streak/)).toBeNull();
  });

  it("hides the streak badge silently when stats fail", async () => {
    insightsApi.getStats.mockRejectedValue(new Error("stats down"));
    renderPanel();
    await screen.findByText(HEALTH.name);
    expect(screen.queryByLabelText(/Current streak/)).toBeNull();
    expect(screen.queryByText(/stats down/)).toBeNull();
  });

  it("shows the empty state when there are no goals", async () => {
    goalsApi.getAll.mockResolvedValue([]);
    renderPanel();
    expect(await screen.findByText("No goals yet — add one!")).toBeTruthy();
    expect(screen.getByText(/Pause anytime to shelve one\./)).toBeTruthy();
  });

  it("gives every icon-only control an accessible name", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);
    expect(screen.getByLabelText(`Add step to ${HEALTH.name}`)).toBeTruthy();
    expect(screen.getByLabelText(`More actions for ${HEALTH.name}`)).toBeTruthy();
    expect(screen.getByLabelText("More actions for Walk 10k steps")).toBeTruthy();
  });
});

describe("GoalsSection — pictures", () => {
  it("shows every picture of a goal, on its own card only", async () => {
    photosApi.getAll.mockResolvedValue([
      { _id: "p1", url: "https://ik.io/sea.jpg", caption: "The sea", goalId: "g1" },
      { _id: "p2", url: "https://ik.io/hut.jpg", caption: "", goalId: null },
      { _id: "p3", url: "https://ik.io/run.jpg", caption: "", goalId: "g1" },
    ]);
    renderPanel();
    const grid = await screen.findByTestId("goal-g1-photos");
    expect(within(grid).getByText("The sea")).toBeTruthy();
    expect(within(grid).getByLabelText(`A picture for ${HEALTH.name}`)).toBeTruthy();
    expect(screen.queryAllByTestId(/^goal-.*-photos$/)).toHaveLength(1);
  });
});

describe("GoalsSection — add goal", () => {
  it("opens the sheet with its Add button and creates the goal with pending steps", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByRole("button", { name: "Add goal" }));
    expect(screen.getByText("Add goal")).toBeTruthy();

    // Add stays disabled until the goal has a name
    const add = screen.getByRole("button", { name: "Add" });
    expect(add).toBeDisabled();

    fireEvent.changeText(screen.getByLabelText("Goal name"), "  Run a marathon  ");
    fireEvent.changeText(screen.getByLabelText("Steps"), "Jog 1k\n\n  Jog 5k  \n");
    expect(screen.getByText(/— 2 steps/)).toBeTruthy();

    fireEvent.press(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(goalsApi.create).toHaveBeenCalledWith({
        name: "Run a marathon",
        steps: [
          { name: "Jog 1k", status: "pending" },
          { name: "Jog 5k", status: "pending" },
        ],
      }),
    );
    // Reloads, then closes the sheet
    await waitFor(() => expect(screen.queryByText("Add goal")).toBeNull());
    expect(goalsApi.getAll).toHaveBeenCalledTimes(2);
  });

  it("surfaces a failed create in a dismissible danger banner", async () => {
    goalsApi.create.mockRejectedValue(new Error("Name taken"));
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByRole("button", { name: "Add goal" }));
    fireEvent.changeText(screen.getByLabelText("Goal name"), "Read more");
    fireEvent.press(screen.getByRole("button", { name: "Add" }));

    // On the panel behind the sheet, and inside the still-open sheet
    expect(await screen.findAllByText("Action failed: Name taken")).toHaveLength(2);
    expect(screen.getByLabelText("Goal name").props.value).toBe("Read more");
    fireEvent.press(screen.getByLabelText("Dismiss error"));
    expect(screen.getAllByText("Action failed: Name taken")).toHaveLength(1);
    fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Action failed: Name taken")).toBeNull();
  });

  it("adds one step through the goal's + button", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByLabelText(`Add step to ${HEALTH.name}`));
    fireEvent.changeText(screen.getByLabelText("Step name"), " Stretch ");
    fireEvent.press(screen.getByRole("button", { name: "Add step" }));

    await waitFor(() =>
      expect(goalsApi.update).toHaveBeenCalledWith("g1", {
        steps: [...HEALTH.steps, { name: "Stretch", status: "pending" }],
      }),
    );
  });
});

describe("GoalsSection — menus", () => {
  it("moves a goal card by its grip (screen reader's Move down)", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    const grip = screen.getByLabelText(`Reorder goal ${HEALTH.name}`);
    // First goal: can only move down
    expect(grip.props.accessibilityActions.map((a) => a.name)).toEqual(["moveDown"]);
    fireEvent(grip, "accessibilityAction", { nativeEvent: { actionName: "moveDown" } });

    await waitFor(() =>
      expect(goalsApi.update).toHaveBeenCalledWith("g1", { priority: 1 }),
    );
    // No Move up/down in the goal's ⋯ menu
    fireEvent.press(screen.getByLabelText(`More actions for ${HEALTH.name}`));
    expect(await screen.findByRole("button", { name: "Delete goal" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
  });

  it("keeps the error banner after a failed move (the reload must not clear it)", async () => {
    goalsApi.update.mockRejectedValueOnce(new Error("Server down"));
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent(screen.getByLabelText(`Reorder goal ${HEALTH.name}`), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });

    expect(await screen.findByText("Action failed: Server down")).toBeTruthy();
    // The move's reload has finished and the banner is still there
    await waitFor(() => expect(goalsApi.getAll).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Action failed: Server down")).toBeTruthy();
  });

  it("deletes a goal through the menu and the centred confirm", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByLabelText("More actions for Read more"));
    fireEvent.press(await screen.findByRole("button", { name: "Delete goal" }));

    expect(
      await screen.findByText('Delete goal "Read more"? Tasks already added to the todo stay.'),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(goalsApi.remove).toHaveBeenCalledWith("g2"));
    await waitFor(() => expect(screen.queryByText("Read more")).toBeNull());
  });

  it("moves steps by their grip — no Move up/down in a step's ⋯ menu", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByLabelText("More actions for Have 1 fruit a day"));
    expect(await screen.findByRole("button", { name: "Delete step" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
    // Pending steps have no schedule to change yet
    expect(screen.queryByRole("button", { name: "Set days" })).toBeNull();
    await act(async () => {}); // the streaks may still be on their way
  });

  it("never offers a grip move across the started/pending barrier", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);
    const actions = (name) =>
      screen.getByLabelText(`Reorder step ${name}`).props.accessibilityActions.map((a) => a.name);

    // The one started step is alone in its group; the first pending step
    // can only go down
    expect(actions("Wake up at 6")).toEqual([]);
    expect(actions("Have 1 fruit a day")).toEqual(["moveDown"]);
    expect(actions("Walk 10k steps")).toEqual(["moveUp"]);
  });

  it("moves a step within its own group, persisting the sorted list", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent(screen.getByLabelText("Reorder step Have 1 fruit a day"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });

    await waitFor(() =>
      expect(goalsApi.update).toHaveBeenCalledWith("g1", {
        steps: [HEALTH.steps[1], HEALTH.steps[2], HEALTH.steps[0]],
      }),
    );
  });

  it("deleting a started step also deletes its One Step At A Time task", async () => {
    const { onTasksChanged } = renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByLabelText("More actions for Wake up at 6"));
    fireEvent.press(screen.getByRole("button", { name: "Delete step" }));
    expect(
      await screen.findByText(
        `Delete step "Wake up at 6" from "${HEALTH.name}"? Its daily task in "One Step At A Time" is removed too.`,
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(tasksApi.remove).toHaveBeenCalledWith("t1"));
    await waitFor(() =>
      expect(goalsApi.update).toHaveBeenCalledWith("g1", {
        steps: [HEALTH.steps[0], HEALTH.steps[2]],
      }),
    );
    expect(tasksApi.remove.mock.invocationCallOrder[0]).toBeLessThan(
      goalsApi.update.mock.invocationCallOrder[0],
    );
    await waitFor(() => expect(onTasksChanged).toHaveBeenCalled());
  });

  it("opens the same menu from a long press on the row", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);
    fireEvent(screen.getByLabelText(/^Walk 10k steps, Not started/), "longPress");
    expect(screen.getByRole("button", { name: "Delete step" })).toBeTruthy();
  });
});

describe("GoalsSection — step lifecycle", () => {
  it("checking a pending step asks for days, then starts it", async () => {
    const { onTasksChanged } = renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByRole("checkbox", { name: 'Start "Have 1 fruit a day"' }));
    // Sheet opens on the whole week (a step with no days means every day)
    expect(screen.getByRole("button", { name: "Every day" })).toBeSelected();

    fireEvent.press(screen.getByRole("button", { name: "Weekends" }));
    expect(screen.getByRole("button", { name: "Sat" })).toBeSelected();
    expect(screen.getByRole("button", { name: "Mon" })).not.toBeSelected();
    fireEvent.press(screen.getByRole("button", { name: "Start step" }));

    await waitFor(() =>
      expect(tasksApi.create).toHaveBeenCalledWith({
        name: "Have 1 fruit a day",
        headerId: "h1",
        notes: "",
        ecd: { type: "day_of_week", value: ["Sun", "Sat"] },
      }),
    );
    await waitFor(() =>
      expect(goalsApi.update).toHaveBeenCalledWith("g1", {
        steps: [
          HEALTH.steps[1],
          { ...HEALTH.steps[0], status: "under_progress", days: ["Sun", "Sat"], cue: "" },
          HEALTH.steps[2],
        ],
      }),
    );
    expect(
      await screen.findByText(
        'Started "Have 1 fruit a day" — under progress every Sun, Sat in "One Step At A Time".',
      ),
    ).toBeTruthy();
    expect(onTasksChanged).toHaveBeenCalled();
  });

  it("keeps Start disabled until at least one day is picked", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByRole("checkbox", { name: 'Start "Walk 10k steps"' }));
    fireEvent.press(screen.getByRole("button", { name: "Weekends" }));
    fireEvent.press(screen.getByRole("button", { name: "Sat" }));
    fireEvent.press(screen.getByRole("button", { name: "Sun" }));
    expect(
      screen.getByText("Pick at least one day — a habit needs a day to run on."),
    ).toBeTruthy();
    const start = screen.getByRole("button", { name: "Start step" });
    expect(start).toBeDisabled();
    fireEvent.press(start);
    expect(tasksApi.create).not.toHaveBeenCalled();
  });

  it("keeps the days sheet open, with the picked days and the error, when starting fails", async () => {
    tasksApi.create.mockRejectedValueOnce(new Error("Server down"));
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByRole("checkbox", { name: 'Start "Have 1 fruit a day"' }));
    fireEvent.press(screen.getByRole("button", { name: "Weekends" }));
    fireEvent.press(screen.getByRole("button", { name: "Start step" }));

    expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
    // The failed save's re-renders must not reset the pick to the whole week
    expect(screen.getByRole("button", { name: "Sat" })).toBeSelected();
    expect(screen.getByRole("button", { name: "Mon" })).not.toBeSelected();
    expect(screen.getByRole("button", { name: "Start step" })).not.toBeDisabled();
  });

  it("unchecking a started step pauses it and removes its task", async () => {
    const { onTasksChanged } = renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByRole("checkbox", { name: 'Pause "Wake up at 6"' }));

    await waitFor(() => expect(tasksApi.remove).toHaveBeenCalledWith("t1"));
    await waitFor(() =>
      expect(goalsApi.update).toHaveBeenCalledWith("g1", {
        // Patched in the sorted list, then re-sorted (stable): the paused
        // step heads the backlog
        steps: [
          { ...HEALTH.steps[1], status: "pending" },
          HEALTH.steps[0],
          HEALTH.steps[2],
        ],
      }),
    );
    expect(
      await screen.findByText(
        '"Wake up at 6" paused — moved back to the backlog and removed from the daily list.',
      ),
    ).toBeTruthy();
    expect(onTasksChanged).toHaveBeenCalled();
  });

  it("Set days reschedules a started step and rewrites its task's ECD", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);

    fireEvent.press(screen.getByLabelText("More actions for Wake up at 6"));
    fireEvent.press(screen.getByRole("button", { name: "Set days" }));

    // Runs after the action sheet has closed
    const save = await screen.findByRole("button", { name: "Save days" });
    expect(screen.getByText("Change days")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wed" })).toBeSelected();
    fireEvent.press(screen.getByRole("button", { name: "Tue" }));
    fireEvent.press(save);

    await waitFor(() =>
      expect(tasksApi.update).toHaveBeenCalledWith("t1", {
        ecd: { type: "day_of_week", value: ["Mon", "Tue", "Wed", "Fri"] },
      }),
    );
    expect(
      await screen.findByText(
        '"Wake up at 6" is now due every Mon, Tue, Wed, Fri — its streak counts those days.',
      ),
    ).toBeTruthy();
    // The notice banner can be dismissed
    fireEvent.press(screen.getByLabelText("Dismiss notice"));
    expect(screen.queryByText(/is now due every/)).toBeNull();
  });
});

describe("GoalsSection — layout", () => {
  it("puts each goal on its own card", async () => {
    renderPanel();
    await screen.findByText(HEALTH.name);
    const card = screen.getByTestId("goal-g1");
    expect(within(card).getByText(HEALTH.name)).toBeTruthy();
    expect(within(card).queryByText("Read more")).toBeNull();
  });
});

describe("GoalsSection — collapse", () => {
  it("starts open and collapses a goal to a preview of its steps", async () => {
    renderPanel();
    const toggle = await screen.findByLabelText(`Collapse ${HEALTH.name}`);
    expect(screen.getByText("Wake up at 6")).toBeTruthy();

    fireEvent.press(toggle);
    expect(screen.getByLabelText(`Expand ${HEALTH.name}`).props.accessibilityState).toEqual({
      expanded: false,
    });
    expect(screen.queryByText("Wake up at 6")).toBeNull();
    // Started step first, like the rows
    expect(
      screen.getByText("Wake up at 6 · Have 1 fruit a day · Walk 10k steps"),
    ).toBeTruthy();
    // The progress stays visible
    expect(screen.getByText("1 of 3 under progress")).toBeTruthy();

    fireEvent.press(screen.getByLabelText(`Expand ${HEALTH.name}`));
    expect(screen.getByText("Wake up at 6")).toBeTruthy();
  });

  it("folds and unfolds the goal from a tap on its name, like the chevron", async () => {
    renderPanel();
    const name = await screen.findByRole("header", { name: HEALTH.name });
    fireEvent.press(name);
    expect(screen.getByLabelText(`Expand ${HEALTH.name}`)).toBeTruthy();
    expect(screen.queryByText("Wake up at 6")).toBeNull();
    fireEvent.press(screen.getByRole("header", { name: HEALTH.name }));
    expect(screen.getByLabelText(`Collapse ${HEALTH.name}`)).toBeTruthy();
    expect(screen.getByText("Wake up at 6")).toBeTruthy();
  });
});
