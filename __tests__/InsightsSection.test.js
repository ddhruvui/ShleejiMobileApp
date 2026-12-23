import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react-native";
import InsightsSection from "../components/InsightsSection";
import * as insightsApi from "../api/insights";
import * as restartApi from "../api/restart";
import { copyText } from "../utils/clipboard";

jest.mock("../api/insights", () => ({
  getStats: jest.fn(),
  getLatest: jest.fn(),
  generate: jest.fn(),
  getJournal: jest.fn(),
  generateJournal: jest.fn(),
}));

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
      pausedDays: 2,
      recentResults: [
        { dueDate: "2026-11-01", completed: true },
        { dueDate: "2026-11-02", completed: false, vacation: true },
        { dueDate: "2026-11-03", completed: false },
      ],
    },
  ],
  oneTimeTasks: { completedCount: 7, onTimeCount: 5, avgSlippageDays: 2 },
  reschedules: [
    { taskName: "File taxes", headerName: "Admin", total: 4, pushedLater: 3 },
  ],
  vacation: { onVacation: false, vacationDaysInWindow: 2 },
};

const LATEST = {
  generatedAt: "2026-11-08T06:00:00Z",
  report: {
    summary: "Solid week overall.",
    habitsOnTrack: ["Meditate is steady"],
    habitsSlipping: [],
    taskInsights: [],
    procrastinationFlags: ["Taxes keep moving"],
    callReminders: [],
    suggestions: ["Keep the morning slot"],
  },
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 9, 8, 0, 0) });
  insightsApi.getStats.mockResolvedValue(STATS);
  insightsApi.getLatest.mockResolvedValue(LATEST);
  insightsApi.generate.mockResolvedValue(LATEST);
  insightsApi.getJournal.mockResolvedValue(EMPTY_DAY);
  insightsApi.generateJournal.mockResolvedValue(SUMMARIZED_DAY);
  restartApi.restart.mockResolvedValue({ _id: "r1", date: "2026-11-09" });
});

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("InsightsSection", () => {
  it("shows the loading text, then the key numbers from the stats", async () => {
    render(<InsightsSection />);
    expect(screen.getByText("Loading insights…")).toBeTruthy();

    // Habit card
    expect(await screen.findByText("86%")).toBeTruthy();
    expect(screen.getByText("Meditate")).toBeTruthy();
    expect(screen.getByText("12/14")).toBeTruthy();
    expect(screen.getByText("streak 5 (best 9)")).toBeTruthy();
    expect(screen.getByText("Done 40 times all-time")).toBeTruthy();
    expect(screen.getByText("2 vacation days excluded")).toBeTruthy();
    expect(screen.getByText(/in this period are excluded from the rates below/)).toBeTruthy();

    // Tasks card
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getByText("one-time tasks completed in the last 28 days")).toBeTruthy();
    expect(screen.getByText("5")).toBeTruthy();
    expect(screen.getByText("on or before the planned date")).toBeTruthy();
    expect(screen.getByText("2 days")).toBeTruthy();
    expect(screen.getByText("Most rescheduled:")).toBeTruthy();
    expect(screen.getByText("File taxes")).toBeTruthy();
    expect(screen.getByText("moved 4× (3× pushed later)")).toBeTruthy();

    // Ratios become progress bars: habit rate 86%, on-time 5/7 ≈ 71%
    const pct = (id) => screen.getByTestId(id).props.accessibilityValue.now;
    expect(pct("habit-rate-Meditate")).toBe(86);
    expect(pct("insights-on-time-bar")).toBe(71);

    // Coach report
    expect(screen.getByText("Solid week overall.")).toBeTruthy();
    expect(screen.getByText("• Taxes keep moving")).toBeTruthy();

    // Same order as the web FE: Habits, Tasks, Coach, Journal
    const headers = screen.getAllByRole("header").map((h) => h.props.children);
    expect(headers).toEqual(["Habits", "Tasks", "Coach", "Journal"]);
  });

  it("generates a fresh report on demand", async () => {
    render(<InsightsSection />);
    fireEvent.press(await screen.findByRole("button", { name: "Generate now" }));
    await waitFor(() => expect(insightsApi.generate).toHaveBeenCalledTimes(1));
  });

  it("says each habit dot's day and status, and lists them on tap", async () => {
    render(<InsightsSection />);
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

  it("shows the habit count and the window the rates cover", async () => {
    render(<InsightsSection />);
    expect(await screen.findByText("Last 28 days")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
  });

  it("pauses Generate now while on vacation (web parity: backend 409s)", async () => {
    insightsApi.getStats.mockResolvedValue({
      ...STATS,
      vacation: { onVacation: true, vacationDaysInWindow: 2, active: null },
    });
    render(<InsightsSection />);
    const btn = await screen.findByRole("button", { name: "Generate now" });
    expect(btn.props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText("Paused while you're on vacation")).toBeTruthy();
    fireEvent.press(btn);
    expect(insightsApi.generate).not.toHaveBeenCalled();
  });

  it("surfaces a stats failure as a dismissible error banner", async () => {
    insightsApi.getStats.mockRejectedValue(new Error("boom"));
    insightsApi.getLatest.mockRejectedValue(new Error("none"));
    render(<InsightsSection />);
    expect(await screen.findByText("Insights error: boom")).toBeTruthy();
    expect(screen.getByText("No habit history yet")).toBeTruthy();
    expect(screen.getByText("No task history yet")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText("Insights error: boom")).toBeNull();
  });

  describe("Restart", () => {
    const TITLE = "Restart and wipe your history?";
    // TodoScreen's title-bar "Restart" opens the dialog through restartRef;
    // the dialog's own "Restart" confirms
    const renderSection = (onRestarted) => {
      const restartRef = React.createRef();
      render(<InsightsSection restartRef={restartRef} onRestarted={onRestarted} />);
      return restartRef;
    };
    const openDialog = async (restartRef) => {
      await screen.findByText("Habits");
      act(() => restartRef.current.openRestart());
      expect(await screen.findByText(TITLE)).toBeTruthy();
    };
    const confirm = () =>
      fireEvent.press(screen.getByRole("button", { name: "Restart" }));

    it("asks first, then wipes the history, tells the screen and reloads the stats", async () => {
      const onRestarted = jest.fn();
      await openDialog(renderSection(onRestarted));
      expect(screen.getByText("This can't be undone.")).toBeTruthy();
      expect(restartApi.restart).not.toHaveBeenCalled();

      confirm();
      await waitFor(() => expect(restartApi.restart).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(onRestarted).toHaveBeenCalledTimes(1));
      // Once on load, once after the wipe
      await waitFor(() => expect(insightsApi.getStats).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
    });

    it("wipes nothing when the dialog is cancelled", async () => {
      const onRestarted = jest.fn();
      await openDialog(renderSection(onRestarted));
      fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
      expect(restartApi.restart).not.toHaveBeenCalled();
      expect(onRestarted).not.toHaveBeenCalled();
    });

    it("keeps the dialog open and says why when the restart fails", async () => {
      restartApi.restart.mockRejectedValue(new Error("Failed to restart"));
      const onRestarted = jest.fn();
      await openDialog(renderSection(onRestarted));
      confirm();
      expect(await screen.findByText("Action failed: Failed to restart")).toBeTruthy();
      expect(screen.getByText(TITLE)).toBeTruthy();
      expect(onRestarted).not.toHaveBeenCalled();
      expect(insightsApi.getStats).toHaveBeenCalledTimes(1);
    });
  });

  describe("Journal", () => {
    it("asks for today in the phone's time zone and shows the empty state", async () => {
      render(<InsightsSection />);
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
      render(<InsightsSection />);
      expect(await screen.findByText("Email BAL")).toBeTruthy();
      expect(screen.getByText("Task At Hand")).toBeTruthy();
      expect(screen.getByText("I-140")).toBeTruthy();
      expect(screen.getByText("Duplicate a task")).toBeTruthy();
      expect(screen.getByText(/this can take a minute/)).toBeTruthy();
    });

    it("writes the summary on its own and shows its lines", async () => {
      insightsApi.getJournal.mockResolvedValue(BUSY_DAY);
      render(<InsightsSection />);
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
      render(<InsightsSection />);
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
      render(<InsightsSection />);
      fireEvent.press(await screen.findByRole("button", { name: "Copy journal" }));
      expect(copyText).toHaveBeenCalledWith(
        "Task At Hand:\n- Dates are easier to read, and any task can be duplicated.\n\nI-140:\n- Contacted BAL about premium processing.",
      );
      expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    });

    it("rewrites a summary that is out of date", async () => {
      insightsApi.getJournal.mockResolvedValue({ ...SUMMARIZED_DAY, stale: true });
      render(<InsightsSection />);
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
      render(<InsightsSection />);
      expect(
        await screen.findByText("Journal error: The AI model is busy right now."),
      ).toBeTruthy();
      expect(screen.getByText("Email BAL")).toBeTruthy();
      expect(screen.getByText(/not summarized yet/)).toBeTruthy();
    });
  });
});
