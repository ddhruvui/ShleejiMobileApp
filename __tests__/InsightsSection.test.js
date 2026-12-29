import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react-native";
import InsightsSection from "../components/InsightsSection";
import * as insightsApi from "../api/insights";
import * as goalsApi from "../api/goals";
import * as restartApi from "../api/restart";
import { copyText } from "../utils/clipboard";

jest.mock("../api/insights", () => ({
  getStats: jest.fn(),
  getLatest: jest.fn(),
  generate: jest.fn(),
  getJournal: jest.fn(),
  generateJournal: jest.fn(),
  getAllTime: jest.fn(),
  getHistory: jest.fn(),
}));

jest.mock("../api/goals", () => ({ update: jest.fn() }));

jest.mock("../utils/clipboard", () => ({ copyText: jest.fn() }));

jest.mock("../api/restart", () => ({ restart: jest.fn() }));

const EMPTY_DAY = {
  date: "2026-11-09",
  timeZone: "America/New_York",
  taskCount: 0,
  groups: [],
  summary: null,
  stale: false,
};

const BUSY_DAY = {
  ...EMPTY_DAY,
  taskCount: 3,
  groups: [
    {
      name: "Task At Hand",
      tasks: [
        { taskId: "t1", name: "Duplicate a task" },
        { taskId: "t2", name: "Readable dates" },
      ],
    },
    { name: "I-140", tasks: [{ taskId: "t3", name: "Email BAL" }] },
  ],
};

const SUMMARIZED_DAY = {
  ...BUSY_DAY,
  summary: {
    generatedAt: "2026-11-09T13:00:00Z",
    model: "gemini-3.7-flash",
    groups: [
      { name: "Task At Hand", lines: ["Dates are easier to read, and any task can be duplicated."] },
      { name: "I-140", lines: ["Contacted BAL about premium processing."] },
    ],
  },
};

const STATS = {
  eventCount: 30,
  periodDays: 28,
  habits: [
    {
      taskName: "Meditate",
      headerName: "One Step At A Time",
      completionRate: 86,
      completed: 12,
      scheduled: 14,
      currentStreak: 5,
      longestStreak: 9,
      lifetimeCompleted: 40,
      beads: 43,
      bestStreak: 12,
      missedByDow: { Tue: 3, Fri: 1 },
      pausedDays: 2,
      recentResults: [
        { dueDate: "2026-11-01", completed: true },
        { dueDate: "2026-11-02", completed: false, vacation: true },
        { dueDate: "2026-11-03", completed: false },
      ],
    },
  ],
  oneTimeTasks: { completedCount: 7, onTimeCount: 5, avgSlippageDays: 2 },
  vacation: { onVacation: false, vacationDaysInWindow: 2 },
};

const LATEST = {
  generatedAt: "2026-11-08T06:00:00Z",
  report: {
    summary: "Solid week overall.",
    habitsOnTrack: ["Meditate is steady"],
    habitsSlipping: [],
    taskInsights: [],
    procrastinationFlags: ["Taxes went in late"],
    callReminders: [],
    suggestions: ["Keep the morning slot"],
  },
};

const ALL_TIME = {
  months: [
    { month: "2026-11", habitDays: 40, tasksFinished: 7, onTime: 5, late: 1, callsMade: 1 },
    { month: "2026-10", habitDays: 1, tasksFinished: 1, onTime: 0, late: 0, callsMade: 0 },
  ],
  repeating: [{ taskName: "Water plants", completed: 8, scheduled: 10 }],
  calls: [{ callName: "Dad", completed: 2, scheduled: 3 }],
};

const GOAL = {
  _id: "g1",
  name: "Health",
  steps: [
    { name: "Meditate", status: "under_progress", days: ["Tue"] },
    { name: "Swim", status: "pending" },
  ],
};

const renderView = (view, props = {}) =>
  render(
    <InsightsSection
      view={view}
      goals={[GOAL]}
      onGoalsChanged={jest.fn()}
      onRestarted={jest.fn()}
      {...props}
    />,
  );

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 9, 8, 0, 0) });
  insightsApi.getStats.mockResolvedValue(STATS);
  insightsApi.getLatest.mockResolvedValue(LATEST);
  insightsApi.generate.mockResolvedValue(LATEST);
  insightsApi.getJournal.mockResolvedValue(EMPTY_DAY);
  insightsApi.generateJournal.mockResolvedValue(SUMMARIZED_DAY);
  insightsApi.getAllTime.mockResolvedValue(ALL_TIME);
  insightsApi.getHistory.mockResolvedValue([]);
  goalsApi.update.mockResolvedValue({});
  restartApi.restart.mockResolvedValue({ _id: "r1", date: "2026-11-09" });
});

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("InsightsSection", () => {
  it("shows each habit's numbers under Patterns", async () => {
    renderView("patterns");
    expect(screen.getByText("Loading insights…")).toBeTruthy();
    expect(await screen.findByText("86%")).toBeTruthy();
    expect(screen.getByText("Meditate")).toBeTruthy();
    expect(screen.getByText("12/14")).toBeTruthy();
    // The best ever, not only since the last fresh start
    expect(screen.getByText("streak 5 (best 12)")).toBeTruthy();
    expect(screen.getByText("43 kept all-time")).toBeTruthy();
    expect(screen.getByText("2 vacation days excluded")).toBeTruthy();
    expect(screen.getByText("Last 28 days: 12 of 14 kept")).toBeTruthy();
    expect(screen.getByText(/in this period are excluded from the rates below/)).toBeTruthy();
    expect(screen.getByTestId("habit-rate-Meditate").props.accessibilityValue.now).toBe(86);
    expect(screen.getByLabelText("Tuesday: 3 misses")).toBeTruthy();
    expect(screen.getByLabelText("Friday: 1 miss")).toBeTruthy();
    // The other two views keep their own
    expect(screen.queryByText("Tasks")).toBeNull();
    expect(screen.queryByText("Coach")).toBeNull();
  });

  it("offers one smaller version of the day that slips, and undoes one", async () => {
    const onGoalsChanged = jest.fn();
    const { rerender } = renderView("patterns", { onGoalsChanged });
    const card = await screen.findByTestId("small-change");
    expect(within(card).getByText("Tuesdays are where “Meditate” slips")).toBeTruthy();
    fireEvent.changeText(
      screen.getByLabelText("What would be enough on a Tuesday?"),
      " 5 minutes ",
    );
    fireEvent.press(screen.getByRole("button", { name: "Make Tuesdays smaller" }));
    const steps = [
      { ...GOAL.steps[0], smaller: [{ day: "Tue", text: "5 minutes" }] },
      GOAL.steps[1],
    ];
    await waitFor(() => expect(goalsApi.update).toHaveBeenCalledWith("g1", { steps }));
    await waitFor(() => expect(onGoalsChanged).toHaveBeenCalled());

    rerender(
      <InsightsSection
        view="patterns"
        goals={[{ ...GOAL, steps }]}
        onGoalsChanged={onGoalsChanged}
      />,
    );
    expect(screen.queryByTestId("small-change")).toBeNull();
    expect(screen.getByText("Tuesdays: 5 minutes")).toBeTruthy();
    fireEvent.press(
      screen.getByRole("button", { name: "Undo the smaller Tuesday for Meditate" }),
    );
    await waitFor(() => expect(goalsApi.update).toHaveBeenCalledTimes(2));
    expect(goalsApi.update.mock.calls[1][1].steps[0].smaller ?? []).toEqual([]);
  });

  it("keeps All time up when the backend leaves a list out", async () => {
    // An installed app outlives the backend it was built with: a list that is
    // no longer sent once froze the whole phone here
    const { months } = ALL_TIME;
    insightsApi.getAllTime.mockResolvedValue({ months });
    const { unmount } = renderView("alltime");
    expect(await screen.findByText("November 2026")).toBeTruthy();
    expect(screen.queryByText("Repeating tasks")).toBeNull();
    expect(screen.queryByText("Calls")).toBeNull();
    unmount();

    insightsApi.getAllTime.mockResolvedValue({});
    renderView("alltime");
    expect(await screen.findByText(/Nothing here ever goes back to zero/)).toBeTruthy();
    expect(screen.queryByTestId("alltime-months")).toBeNull();
  });

  it("adds everything up under All time", async () => {
    renderView("alltime");
    expect(await screen.findByText(/Nothing here ever goes back to zero/)).toBeTruthy();
    expect(await screen.findByText("November 2026")).toBeTruthy();
    expect(
      screen.getByText("40 habit days, 7 tasks finished, 5 of 6 on time or early, 1 call made"),
    ).toBeTruthy();
    // Nothing dated finished: no "0 of 0"
    expect(screen.getByText("1 habit day, 1 task finished, 0 calls made")).toBeTruthy();

    expect(screen.getByText("one-time tasks completed in the last 28 days")).toBeTruthy();
    expect(screen.getByText("on or before the planned date")).toBeTruthy();
    expect(screen.getByText("2 days")).toBeTruthy();
    expect(screen.getByTestId("insights-on-time-bar").props.accessibilityValue.now).toBe(71);

    expect(screen.getByText("Done 8 of 10 times")).toBeTruthy();
    expect(screen.getByText("Called in 2 of 3 stretches")).toBeTruthy();
  });

  it("keeps every coach report, a tap away", async () => {
    insightsApi.getHistory.mockResolvedValue([
      { _id: "i1", ...LATEST },
      {
        _id: "i2",
        generatedAt: "2026-11-01T12:00:00Z",
        report: { ...LATEST.report, summary: "A slow start.", suggestions: ["Sleep first"] },
      },
    ]);
    renderView("coach");
    expect(await screen.findByText("Solid week overall.")).toBeTruthy();
    expect(screen.getByText("• Taxes went in late")).toBeTruthy();
    expect(screen.getAllByRole("header").map((h) => h.props.children)).toEqual([
      "Today in words",
      "Coach",
      "Every report, kept",
    ]);
    fireEvent.press(screen.getByText("Sunday, November 1"));
    expect(screen.getByText("A slow start.")).toBeTruthy();
    expect(screen.getByText("• Sleep first")).toBeTruthy();
  });

  it("generates a fresh report on demand", async () => {
    renderView("coach");
    fireEvent.press(await screen.findByRole("button", { name: "Write a new report" }));
    await waitFor(() => expect(insightsApi.generate).toHaveBeenCalledTimes(1));
  });

  it("says each habit dot's day and status, and lists them on tap", async () => {
    renderView("patterns");
    const row = await screen.findByRole("button", {
      name: "Recent scheduled days, oldest to newest: Sun 1 Nov: done, Mon 2 Nov: on vacation — not counted, Tue 3 Nov: missed",
    });
    expect(screen.queryByText("Sun 1 Nov")).toBeNull();
    fireEvent.press(row);
    expect(row).toHaveProp("accessibilityState", expect.objectContaining({ expanded: true }));
    expect(screen.getByText("Sun 1 Nov")).toBeTruthy();
    expect(screen.getByText(/— on vacation — not counted/)).toBeTruthy();
    expect(screen.getByText(/— missed/)).toBeTruthy();
    fireEvent.press(row);
    expect(screen.queryByText("Sun 1 Nov")).toBeNull();
  });

  it("pauses Write a new report while on vacation (web parity: backend 409s)", async () => {
    insightsApi.getStats.mockResolvedValue({
      ...STATS,
      vacation: { onVacation: true, vacationDaysInWindow: 2, active: null },
    });
    renderView("coach");
    const btn = await screen.findByRole("button", { name: "Write a new report" });
    expect(btn.props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText("Paused while you're on vacation")).toBeTruthy();
    fireEvent.press(btn);
    expect(insightsApi.generate).not.toHaveBeenCalled();
  });

  it("surfaces a stats failure as a dismissible error banner", async () => {
    insightsApi.getStats.mockRejectedValue(new Error("boom"));
    insightsApi.getLatest.mockRejectedValue(new Error("none"));
    renderView("patterns");
    expect(await screen.findByText("Insights error: boom")).toBeTruthy();
    expect(screen.getByText("No habit history yet")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText("Insights error: boom")).toBeNull();
  });

  describe("A fresh start", () => {
    const TITLE = "Start fresh from today?";
    // The section's button opens the dialog; the dialog's own one confirms
    const openDialog = async (onRestarted) => {
      renderView("patterns", { onRestarted });
      fireEvent.press(await screen.findByRole("button", { name: "Start fresh" }));
      expect(await screen.findByText(TITLE)).toBeTruthy();
    };
    const confirm = () =>
      fireEvent.press(screen.getAllByRole("button", { name: "Start fresh" }).at(-1));

    it("says that everything stays, then starts over and tells the shell", async () => {
      const onRestarted = jest.fn();
      await openDialog(onRestarted);
      expect(
        screen.getByText(/Your beads, best streaks, counts, finished work and reports all stay/),
      ).toBeTruthy();
      // Nothing is deleted, so nothing "can't be undone"
      expect(screen.queryByText("This can't be undone.")).toBeNull();
      expect(restartApi.restart).not.toHaveBeenCalled();

      confirm();
      await waitFor(() => expect(restartApi.restart).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(onRestarted).toHaveBeenCalledTimes(1));
      // Once on load, once after
      await waitFor(() => expect(insightsApi.getStats).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
      expect(screen.getByText("43 kept all-time")).toBeTruthy();
    });

    it("changes nothing when the dialog is cancelled", async () => {
      const onRestarted = jest.fn();
      await openDialog(onRestarted);
      fireEvent.press(screen.getAllByRole("button", { name: "Cancel" }).at(-1));
      await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
      expect(restartApi.restart).not.toHaveBeenCalled();
      expect(onRestarted).not.toHaveBeenCalled();
    });

    it("keeps the dialog open and says why when it fails", async () => {
      restartApi.restart.mockRejectedValue(new Error("Failed to restart"));
      const onRestarted = jest.fn();
      await openDialog(onRestarted);
      confirm();
      expect(await screen.findByText("Action failed: Failed to restart")).toBeTruthy();
      expect(screen.getByText(TITLE)).toBeTruthy();
      expect(onRestarted).not.toHaveBeenCalled();
      expect(insightsApi.getStats).toHaveBeenCalledTimes(1);
    });
  });

  describe("Today in words", () => {
    it("asks for today in the phone's time zone and shows the empty state", async () => {
      renderView("coach");
      expect(
        await screen.findByText(/Nothing ticked off yet today/),
      ).toBeTruthy();
      expect(insightsApi.getJournal).toHaveBeenCalledWith(
        "2026-11-09",
        expect.any(String),
      );
      expect(screen.queryByRole("button", { name: "Summarize" })).toBeNull();
      expect(insightsApi.generateJournal).not.toHaveBeenCalled();
    });

    it("lists today's done tasks under their project headings while the summary is written", async () => {
      insightsApi.getJournal.mockResolvedValue(BUSY_DAY);
      insightsApi.generateJournal.mockReturnValue(new Promise(() => {}));
      renderView("coach");
      expect(await screen.findByText("Email BAL")).toBeTruthy();
      expect(screen.getByText("Task At Hand")).toBeTruthy();
      expect(screen.getByText("I-140")).toBeTruthy();
      expect(screen.getByText("Duplicate a task")).toBeTruthy();
      expect(screen.getByText(/this can take a minute/)).toBeTruthy();
    });

    it("writes the summary on its own and shows its lines", async () => {
      insightsApi.getJournal.mockResolvedValue(BUSY_DAY);
      renderView("coach");
      expect(
        await screen.findByText("Contacted BAL about premium processing."),
      ).toBeTruthy();
      expect(insightsApi.generateJournal).toHaveBeenCalledTimes(1);
      expect(insightsApi.generateJournal).toHaveBeenCalledWith(
        "2026-11-09",
        expect.any(String),
      );
      expect(screen.queryByText("Email BAL")).toBeNull();
      expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();
    });

    it("shows a stored summary without writing a new one, and rewrites on Refresh", async () => {
      insightsApi.getJournal.mockResolvedValue(SUMMARIZED_DAY);
      renderView("coach");
      expect(
        await screen.findByText("Contacted BAL about premium processing."),
      ).toBeTruthy();
      expect(insightsApi.generateJournal).not.toHaveBeenCalled();
      fireEvent.press(screen.getByRole("button", { name: "Refresh" }));
      await waitFor(() =>
        expect(insightsApi.generateJournal).toHaveBeenCalledTimes(1),
      );
    });

    it("copies the shown journal as plain text", async () => {
      insightsApi.getJournal.mockResolvedValue(SUMMARIZED_DAY);
      renderView("coach");
      fireEvent.press(await screen.findByRole("button", { name: "Copy today in words" }));
      expect(copyText).toHaveBeenCalledWith(
        "Task At Hand:\n- Dates are easier to read, and any task can be duplicated.\n\nI-140:\n- Contacted BAL about premium processing.",
      );
      expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    });

    it("rewrites a summary that is out of date", async () => {
      insightsApi.getJournal.mockResolvedValue({ ...SUMMARIZED_DAY, stale: true });
      renderView("coach");
      await waitFor(() =>
        expect(insightsApi.generateJournal).toHaveBeenCalledTimes(1),
      );
      await waitFor(() =>
        expect(screen.queryByText(/You've ticked off more/)).toBeNull(),
      );
    });

    it("shows why the summary failed and keeps the task list", async () => {
      insightsApi.getJournal.mockResolvedValue(BUSY_DAY);
      insightsApi.generateJournal.mockRejectedValue(new Error("The AI model is busy right now."));
      renderView("coach");
      expect(
        await screen.findByText("Today in words: The AI model is busy right now."),
      ).toBeTruthy();
      expect(screen.getByText("Email BAL")).toBeTruthy();
      expect(screen.getByText(/not summarized yet/)).toBeTruthy();
    });
  });
});
