import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react-native";
import JournalScreen from "../../screens/JournalScreen";
import * as journalApi from "../../api/journal";
import { journalDateKey, shiftDay } from "../../utils/journal";

jest.mock("../../api/journal", () => ({
  get: jest.fn(),
  save: jest.fn(() => Promise.resolve({})),
  sort: jest.fn(),
  summarise: jest.fn(),
  getRange: jest.fn(() => Promise.resolve([])),
  remove: jest.fn(() => Promise.resolve({})),
}));

// useFocusEffect runs once on mount (the first focus); tests re-run the
// latest callback through mockFocus() to simulate coming back to the tab.
let mockFocusCallback = null;
jest.mock("@react-navigation/native", () => {
  const React = require("react");
  return {
    useFocusEffect: (cb) =>
      React.useEffect(() => {
        mockFocusCallback = cb;
        return cb();
      }, [cb]),
  };
});
const refocus = () => act(async () => mockFocusCallback());

const today = journalDateKey(new Date());
const blankPage = (date) => ({
  _id: null,
  date,
  habits: [],
  shortTasks: [],
  longTasks: [],
  notes: "",
  unsorted: [],
  capturedTaskIds: [],
  createdAt: null,
  updatedAt: null,
});

beforeEach(() => {
  jest.clearAllMocks();
  journalApi.get.mockImplementation((date) => Promise.resolve(blankPage(date)));
  // clearAllMocks keeps implementations: reset the ones tests override
  journalApi.save.mockImplementation(() => Promise.resolve({}));
  journalApi.getRange.mockImplementation(() => Promise.resolve([]));
});

async function openLine(label) {
  fireEvent.press(await screen.findByRole("button", { name: label }));
}

describe("JournalScreen", () => {
  it("opens today's page blank, with its date and the four sections", async () => {
    render(<JournalScreen />);
    expect(await screen.findByRole("button", { name: "Habits line 1, empty" })).toBeTruthy();
    expect(journalApi.get).toHaveBeenCalledWith(today);
    expect(screen.getAllByText("Today").length).toBeGreaterThan(0);
    for (const title of ["Habits", "Short tasks", "Long tasks", "Notes"]) {
      expect(screen.getByRole("header", { name: title })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: "Short tasks line 1, empty" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Notes, empty" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Today" })).toBeDisabled();
  });

  it("shows stored lines with their markers rendered, not printed", async () => {
    journalApi.get.mockResolvedValue({
      ...blankPage(today),
      _id: "p1",
      habits: ["**Dhun** - 100ct"],
      notes: "Quiet ~~day~~",
    });
    render(<JournalScreen />);
    expect(await screen.findByRole("button", { name: "Habits: Dhun - 100ct" })).toBeTruthy();
    expect(screen.getByText("Dhun")).toBeTruthy();
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  it("saves a typed line after a pause, without blank lines", async () => {
    render(<JournalScreen />);
    await openLine("Habits line 1, empty");
    fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
    await waitFor(() =>
      expect(journalApi.save).toHaveBeenCalledWith(today, {
        habits: ["Walk"],
        shortTasks: [],
        longTasks: [],
        notes: "",
      }),
    );
  });

  it("return adds the next pointer; backspace on an empty one removes it", async () => {
    render(<JournalScreen />);
    await openLine("Short tasks line 1, empty");
    fireEvent.changeText(screen.getByLabelText("Short tasks line 1"), "Call the bank");
    fireEvent(screen.getByLabelText("Short tasks line 1"), "submitEditing");
    const second = await screen.findByLabelText("Short tasks line 2");
    fireEvent(second, "keyPress", { nativeEvent: { key: "Backspace" } });
    await waitFor(() => expect(screen.queryByLabelText("Short tasks line 2")).toBeNull());
    expect(screen.getByLabelText("Short tasks line 1").props.value).toBe("Call the bank");
  });

  it("the B / U / S toolbar toggles markers around the selection", async () => {
    journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", longTasks: ["Read Gita"] });
    render(<JournalScreen />);
    await openLine("Long tasks: Read Gita");
    const input = screen.getByLabelText("Long tasks line 1");
    fireEvent(input, "selectionChange", { nativeEvent: { selection: { start: 5, end: 9 } } });
    fireEvent.press(screen.getByRole("button", { name: "Bold" }));
    expect(screen.getByLabelText("Long tasks line 1").props.value).toBe("Read **Gita**");
    fireEvent.press(screen.getByRole("button", { name: "Bold" }));
    expect(screen.getByLabelText("Long tasks line 1").props.value).toBe("Read Gita");
    fireEvent.press(screen.getByRole("button", { name: "Strikethrough" }));
    await waitFor(() =>
      expect(journalApi.save).toHaveBeenLastCalledWith(
        today,
        expect.objectContaining({ longTasks: ["Read ~~Gita~~"] }),
      ),
    );
  });

  it("writes free-form notes", async () => {
    render(<JournalScreen />);
    await openLine("Notes, empty");
    fireEvent.changeText(screen.getByLabelText("Notes"), "Good day.\nEarly night.");
    await waitFor(() =>
      expect(journalApi.save).toHaveBeenCalledWith(
        today,
        expect.objectContaining({ notes: "Good day.\nEarly night." }),
      ),
    );
  });

  it("turns to the next day's blank page", async () => {
    render(<JournalScreen />);
    await screen.findByRole("button", { name: "Habits line 1, empty" });
    fireEvent.press(screen.getByRole("button", { name: "Next day" }));
    await waitFor(() => expect(journalApi.get).toHaveBeenCalledWith(shiftDay(today, 1)));
    await waitFor(() => expect(screen.getByRole("button", { name: "Today" })).not.toBeDisabled());
    // A future page carries no stamp (only Today / Yesterday are stamped).
    expect(screen.queryByText("Planned")).toBeNull();
  });

  it("flushes a pending save when the page is turned", async () => {
    render(<JournalScreen />);
    await openLine("Habits line 1, empty");
    fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Dhun");
    fireEvent.press(screen.getByRole("button", { name: "Previous day" }));
    expect(journalApi.save).toHaveBeenCalledWith(today, expect.objectContaining({ habits: ["Dhun"] }));
    await waitFor(() => expect(journalApi.get).toHaveBeenCalledWith(shiftDay(today, -1)));
    expect(await screen.findAllByText("Yesterday")).toBeTruthy();
  });

  it("shows a load failure with Retry", async () => {
    journalApi.get.mockRejectedValueOnce(new Error("Network down"));
    render(<JournalScreen />);
    expect(await screen.findByText("Network down")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Habits line 1, empty" })).toBeTruthy();
    expect(journalApi.get).toHaveBeenCalledTimes(2);
  });

  it("surfaces a failed save as a dismissible banner", async () => {
    journalApi.save.mockRejectedValueOnce(new Error("Journal habits must be an array of strings"));
    render(<JournalScreen />);
    await openLine("Habits line 1, empty");
    fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
    expect(
      await screen.findByText("Action failed: Journal habits must be an array of strings"),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/Action failed/)).toBeNull();
  });

  describe("save status", () => {
    it("shows Saving… while an edit is pending and Saved once it lands", async () => {
      let resolveSave;
      journalApi.save.mockImplementationOnce(() => new Promise((r) => (resolveSave = r)));
      render(<JournalScreen />);
      await openLine("Habits line 1, empty");
      expect(screen.queryByText(/Saving…|Saved/)).toBeNull();
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
      expect(screen.getByText(/· Saving…$/)).toBeTruthy();
      await waitFor(() => expect(journalApi.save).toHaveBeenCalled());
      expect(screen.getByText(/· Saving…$/)).toBeTruthy();
      await act(async () => resolveSave({}));
      expect(await screen.findByText(/· Saved$/)).toBeTruthy();
    });

    it("drops the status after a failed save", async () => {
      journalApi.save.mockRejectedValueOnce(new Error("Server down"));
      render(<JournalScreen />);
      await openLine("Habits line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
      expect(await screen.findByText("Action failed: Server down")).toBeTruthy();
      expect(screen.queryByText(/Saving…|Saved/)).toBeNull();
    });

    it("sends saves one at a time, in the order they were written", async () => {
      const resolvers = [];
      journalApi.save.mockImplementation(() => new Promise((r) => resolvers.push(r)));
      render(<JournalScreen />);
      await openLine("Habits line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
      await waitFor(() => expect(journalApi.save).toHaveBeenCalledTimes(1));
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk far");
      // Debounce passes, but the second PUT waits for the first to finish.
      await act(() => new Promise((r) => setTimeout(r, 800)));
      expect(journalApi.save).toHaveBeenCalledTimes(1);
      await act(async () => resolvers[0]({}));
      await waitFor(() => expect(journalApi.save).toHaveBeenCalledTimes(2));
      expect(journalApi.save).toHaveBeenLastCalledWith(
        today,
        expect.objectContaining({ habits: ["Walk far"] }),
      );
      await act(async () => resolvers[1]({}));
      expect(await screen.findByText(/· Saved$/)).toBeTruthy();
    });
  });

  describe("turning pages", () => {
    it("keeps the current page until the next one has loaded", async () => {
      journalApi.get.mockResolvedValueOnce({ ...blankPage(today), _id: "p1", habits: ["Walk"] });
      let resolveNext;
      journalApi.get.mockImplementationOnce(() => new Promise((r) => (resolveNext = r)));
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits: Walk" });
      fireEvent.press(screen.getByRole("button", { name: "Previous day" }));
      await waitFor(() => expect(journalApi.get).toHaveBeenCalledWith(shiftDay(today, -1)));
      // Still today's page, under today's date, while yesterday loads.
      expect(screen.getByRole("button", { name: "Today" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Habits: Walk" })).toBeTruthy();
      await act(async () =>
        resolveNext({ ...blankPage(shiftDay(today, -1)), _id: "p0", habits: ["Read"] }),
      );
      expect(await screen.findByRole("button", { name: "Habits: Read" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Habits: Walk" })).toBeNull();
      expect(screen.getByRole("button", { name: "Today" })).not.toBeDisabled();
    });

    it("stays on the page when the next one fails to load", async () => {
      journalApi.get.mockResolvedValueOnce({ ...blankPage(today), _id: "p1", habits: ["Walk"] });
      journalApi.get.mockRejectedValueOnce(new Error("Network down"));
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits: Walk" });
      fireEvent.press(screen.getByRole("button", { name: "Next day" }));
      expect(await screen.findByText("Action failed: Network down")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Habits: Walk" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Today" })).toBeDisabled();
    });

    it("saves edits for the page they were typed on", async () => {
      render(<JournalScreen />);
      await openLine("Habits line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Dhun");
      fireEvent.press(screen.getByRole("button", { name: "Next day" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Today" })).not.toBeDisabled());
      await openLine("Habits line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(
          shiftDay(today, 1),
          expect.objectContaining({ habits: ["Walk"] }),
        ),
      );
      expect(journalApi.save).toHaveBeenCalledWith(today, expect.objectContaining({ habits: ["Dhun"] }));
      expect(journalApi.save).not.toHaveBeenCalledWith(
        shiftDay(today, 1),
        expect.objectContaining({ habits: ["Dhun"] }),
      );
    });
  });

  describe("deleting a line", () => {
    it("removes a written line in one tap and saves", async () => {
      journalApi.get.mockResolvedValue({
        ...blankPage(today),
        _id: "p1",
        shortTasks: ["Call the bank", "Groceries"],
      });
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Short tasks: Call the bank" });
      fireEvent.press(screen.getByRole("button", { name: "Delete short tasks line 1" }));
      expect(screen.queryByRole("button", { name: "Short tasks: Call the bank" })).toBeNull();
      expect(screen.getByRole("button", { name: "Short tasks: Groceries" })).toBeTruthy();
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(
          today,
          expect.objectContaining({ shortTasks: ["Groceries"] }),
        ),
      );
    });

    it("leaves a blank pointer when the last line goes, and blank lines have no ×", async () => {
      journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", habits: ["Walk"] });
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits: Walk" });
      expect(screen.queryByRole("button", { name: "Delete short tasks line 1" })).toBeNull();
      fireEvent.press(screen.getByRole("button", { name: "Delete habits line 1" }));
      expect(screen.getByRole("button", { name: "Habits line 1, empty" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Delete habits line 1" })).toBeNull();
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(today, expect.objectContaining({ habits: [] })),
      );
    });
  });

  describe("pick a page", () => {
    const longDay = (key) =>
      new Date(...key.split("-").map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)))).toLocaleDateString(
        "en-GB",
        { weekday: "long", day: "numeric", month: "long" },
      );
    const firstOfMonth = (key) => `${key.slice(0, 8)}01`;

    it("opens this month, marks written days and turns to a picked one", async () => {
      const first = firstOfMonth(today);
      const written = today === first ? shiftDay(today, 1) : first;
      journalApi.getRange.mockResolvedValue([{ ...blankPage(written), habits: ["Walk"] }]);
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      fireEvent.press(screen.getByRole("button", { name: "Pick a page" }));
      await waitFor(() =>
        expect(journalApi.getRange).toHaveBeenCalledWith(first, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)),
      );
      const day = await screen.findByRole(
        "button",
        { name: `${longDay(written)}, written` },
        { includeHiddenElements: true },
      );
      expect(
        screen.getByRole("button", { name: longDay(today), selected: true }, { includeHiddenElements: true }),
      ).toBeTruthy();
      fireEvent.press(day);
      await waitFor(() => expect(journalApi.get).toHaveBeenCalledWith(written));
      await waitFor(() => expect(screen.getByRole("button", { name: "Today" })).not.toBeDisabled());
    });

    it("pages back a month and fetches its written days", async () => {
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      fireEvent.press(screen.getByRole("button", { name: "Pick a page" }));
      await waitFor(() => expect(journalApi.getRange).toHaveBeenCalledTimes(1));
      fireEvent.press(
        screen.getByRole("button", { name: "Previous month" }, { includeHiddenElements: true }),
      );
      const prevFirst = firstOfMonth(shiftDay(firstOfMonth(today), -1));
      await waitFor(() => expect(journalApi.getRange).toHaveBeenLastCalledWith(prevFirst, shiftDay(firstOfMonth(today), -1)));
    });
  });

  describe("done-task tray", () => {
    const captured = (date = today) => ({
      ...blankPage(date),
      _id: "p1",
      habits: ["Walk"],
      unsorted: [
        { taskId: "t1", text: "Call the bank" },
        { taskId: "t2", text: "Fix snake\\_case \\*bug\\*" },
      ],
      capturedTaskIds: ["t0", "t1", "t2"],
    });

    it("lists captured done tasks above Habits, with plain-text labels", async () => {
      journalApi.get.mockResolvedValue(captured());
      render(<JournalScreen />);
      expect(await screen.findByRole("header", { name: "Done today — short or long?" })).toBeTruthy();
      expect(screen.getByRole("button", { name: 'File "Call the bank" as a short task' })).toBeTruthy();
      expect(screen.getByRole("button", { name: 'File "Call the bank" as a long task' })).toBeTruthy();
      expect(screen.getByRole("button", { name: 'Leave "Call the bank" out of the journal' })).toBeTruthy();
      // Escaped marker characters read as plain text, not markup
      expect(screen.getByRole("button", { name: 'File "Fix snake_case *bug*" as a short task' })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Habits: Walk" })).toBeTruthy();
    });

    it("says 'this day' on a page that isn't today", async () => {
      journalApi.get.mockImplementation((date) =>
        Promise.resolve(date === today ? blankPage(date) : captured(date)),
      );
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      fireEvent.press(screen.getByRole("button", { name: "Previous day" }));
      expect(await screen.findByRole("header", { name: "Done this day — short or long?" })).toBeTruthy();
    });

    it("hides the tray when nothing is waiting", async () => {
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      expect(screen.queryByText(/short or long\?/)).toBeNull();
    });

    it("files a task as short and shows the page the server returns", async () => {
      journalApi.get.mockResolvedValue(captured());
      journalApi.sort.mockResolvedValue({
        ...captured(),
        shortTasks: ["Call the bank"],
        unsorted: [{ taskId: "t2", text: "Fix snake\\_case \\*bug\\*" }],
      });
      render(<JournalScreen />);
      fireEvent.press(await screen.findByRole("button", { name: 'File "Call the bank" as a short task' }));
      await waitFor(() => expect(journalApi.sort).toHaveBeenCalledWith(today, "t1", "shortTasks"));
      expect(await screen.findByRole("button", { name: "Short tasks: Call the bank" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: 'File "Call the bank" as a short task' })).toBeNull();
    });

    it("files a task as long", async () => {
      journalApi.get.mockResolvedValue(captured());
      journalApi.sort.mockResolvedValue({
        ...captured(),
        longTasks: ["Call the bank"],
        unsorted: [{ taskId: "t2", text: "x" }],
      });
      render(<JournalScreen />);
      fireEvent.press(await screen.findByRole("button", { name: 'File "Call the bank" as a long task' }));
      await waitFor(() => expect(journalApi.sort).toHaveBeenCalledWith(today, "t1", "longTasks"));
      expect(await screen.findByRole("button", { name: "Long tasks: Call the bank" })).toBeTruthy();
    });

    it("leaves a task out, and the tray goes when it empties", async () => {
      journalApi.get.mockResolvedValue({ ...captured(), unsorted: [{ taskId: "t1", text: "Call the bank" }] });
      journalApi.sort.mockResolvedValue({ ...captured(), unsorted: [] });
      render(<JournalScreen />);
      fireEvent.press(
        await screen.findByRole("button", { name: 'Leave "Call the bank" out of the journal' }),
      );
      await waitFor(() => expect(journalApi.sort).toHaveBeenCalledWith(today, "t1", "skip"));
      await waitFor(() => expect(screen.queryByText(/short or long\?/)).toBeNull());
    });

    it("saves pending edits before filing, and disables the item while it's in flight", async () => {
      journalApi.get.mockResolvedValue(captured());
      let resolveSort;
      journalApi.sort.mockImplementation(() => new Promise((r) => (resolveSort = r)));
      render(<JournalScreen />);
      await openLine("Short tasks line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Short tasks line 1"), "Groceries");
      fireEvent.press(screen.getByRole("button", { name: 'File "Call the bank" as a short task' }));
      await waitFor(() => expect(journalApi.sort).toHaveBeenCalled());
      expect(journalApi.save).toHaveBeenCalledWith(
        today,
        expect.objectContaining({ shortTasks: ["Groceries"] }),
      );
      expect(journalApi.save.mock.invocationCallOrder[0]).toBeLessThan(
        journalApi.sort.mock.invocationCallOrder[0],
      );
      expect(screen.getByRole("button", { name: 'File "Call the bank" as a long task' })).toBeDisabled();
      expect(screen.getByRole("button", { name: 'File "Fix snake_case *bug*" as a long task' })).not.toBeDisabled();
      await act(async () =>
        resolveSort({
          ...captured(),
          shortTasks: ["Groceries", "Call the bank"],
          unsorted: [{ taskId: "t2", text: "Fix snake\\_case \\*bug\\*" }],
        }),
      );
      expect(await screen.findByRole("button", { name: "Short tasks: Call the bank" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Short tasks: Groceries" })).toBeTruthy();
    });

    it("shows a failed filing as the Action failed banner", async () => {
      journalApi.get.mockResolvedValue(captured());
      journalApi.sort.mockRejectedValue(new Error("Task is not waiting to be sorted"));
      render(<JournalScreen />);
      fireEvent.press(await screen.findByRole("button", { name: 'File "Call the bank" as a long task' }));
      expect(await screen.findByText("Action failed: Task is not waiting to be sorted")).toBeTruthy();
      expect(screen.getByRole("button", { name: 'File "Call the bank" as a long task' })).not.toBeDisabled();
    });
  });

  describe("AI summary of the tray", () => {
    const captured = (date = today) => ({
      ...blankPage(date),
      _id: "p1",
      unsorted: [
        { taskId: "t1", text: "Call the bank", header: "Home", notes: "" },
        { taskId: "t2", text: "Finish tax documents", header: "Home", notes: "" },
      ],
      capturedTaskIds: ["t1", "t2"],
    });
    const LINES = ["__Home__:", "Called the bank and finished the tax documents."];
    const summarised = (extra = []) => ({
      page: { ...captured(), shortTasks: [...extra, ...LINES], unsorted: [] },
      lines: LINES,
    });
    const summariseBtn = () => screen.getByRole("button", { name: "Summarise done tasks with AI" });

    it("offers Summarise all only while done tasks are waiting", async () => {
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      expect(screen.queryByRole("button", { name: "Summarise done tasks with AI" })).toBeNull();
    });

    it("replaces the tray with the summary the server filed under Short tasks", async () => {
      journalApi.get.mockResolvedValue(captured());
      journalApi.summarise.mockResolvedValue(summarised());
      render(<JournalScreen />);
      await screen.findByRole("header", { name: "Done today — short or long?" });
      fireEvent.press(summariseBtn());
      await waitFor(() => expect(journalApi.summarise).toHaveBeenCalledWith(today));
      // The header line is underlined markup, read as plain text
      expect(await screen.findByRole("button", { name: "Short tasks: Home:" })).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Short tasks: Called the bank and finished the tax documents." }),
      ).toBeTruthy();
      expect(screen.queryByText(/short or long\?/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Summarise done tasks with AI" })).toBeNull();
      // The server wrote the lines: nothing is saved back from here
      expect(journalApi.save).not.toHaveBeenCalled();
    });

    it("saves pending edits first, then holds the page still until the summary is back", async () => {
      journalApi.get.mockResolvedValue(captured());
      let resolveSummary;
      journalApi.summarise.mockImplementation(() => new Promise((r) => (resolveSummary = r)));
      render(<JournalScreen />);
      await openLine("Short tasks line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Short tasks line 1"), "Groceries");
      fireEvent.press(summariseBtn());
      await waitFor(() => expect(journalApi.summarise).toHaveBeenCalled());
      expect(journalApi.save).toHaveBeenCalledWith(today, expect.objectContaining({ shortTasks: ["Groceries"] }));
      expect(journalApi.save.mock.invocationCallOrder[0]).toBeLessThan(
        journalApi.summarise.mock.invocationCallOrder[0],
      );

      // Busy: the button says so, the page takes no touches, and it cannot turn
      expect(summariseBtn()).toBeDisabled();
      expect(screen.getByText("Summarising…")).toBeTruthy();
      expect(screen.getByTestId("journal-page").props.pointerEvents).toBe("none");
      expect(screen.getByRole("button", { name: 'File "Call the bank" as a short task' })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Next day" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled();
      // A second press while it is out does nothing
      fireEvent.press(summariseBtn());
      expect(journalApi.summarise).toHaveBeenCalledTimes(1);

      await act(async () => resolveSummary(summarised(["Groceries"])));
      expect(await screen.findByRole("button", { name: "Short tasks: Groceries" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Short tasks: Home:" })).toBeTruthy();
      expect(screen.getByTestId("journal-page").props.pointerEvents).toBe("auto");
      expect(screen.getByRole("button", { name: "Next day" })).not.toBeDisabled();
    });

    it("keeps the tray and shows why when the summary fails", async () => {
      journalApi.get.mockResolvedValue(captured());
      journalApi.summarise.mockRejectedValue(
        new Error("The AI model is busy right now — nothing was changed. Try again in a minute."),
      );
      render(<JournalScreen />);
      await screen.findByRole("header", { name: "Done today — short or long?" });
      fireEvent.press(summariseBtn());
      expect(
        await screen.findByText(
          "Action failed: The AI model is busy right now — nothing was changed. Try again in a minute.",
        ),
      ).toBeTruthy();
      expect(screen.getByRole("button", { name: 'File "Call the bank" as a short task' })).not.toBeDisabled();
      expect(summariseBtn()).not.toBeDisabled();
      expect(screen.getByText("Summarise all")).toBeTruthy();
    });

    it("waits for a filing in flight before it can be pressed", async () => {
      journalApi.get.mockResolvedValue(captured());
      let resolveSort;
      journalApi.sort.mockImplementation(() => new Promise((r) => (resolveSort = r)));
      render(<JournalScreen />);
      fireEvent.press(await screen.findByRole("button", { name: 'File "Call the bank" as a short task' }));
      await waitFor(() => expect(journalApi.sort).toHaveBeenCalled());
      expect(summariseBtn()).toBeDisabled();
      await act(async () =>
        resolveSort({ ...captured(), shortTasks: ["Call the bank"], unsorted: [captured().unsorted[1]] }),
      );
      await waitFor(() => expect(summariseBtn()).not.toBeDisabled());
    });
  });

  describe("coming back to the tab", () => {
    it("reloads the page so tasks ticked elsewhere appear", async () => {
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      expect(journalApi.get).toHaveBeenCalledTimes(1); // the first focus is the mount
      journalApi.get.mockResolvedValue({
        ...blankPage(today),
        _id: "p1",
        unsorted: [{ taskId: "t9", text: "Renew passport" }],
      });
      await refocus();
      expect(journalApi.get).toHaveBeenCalledTimes(2);
      expect(journalApi.get).toHaveBeenLastCalledWith(today);
      expect(await screen.findByRole("button", { name: 'File "Renew passport" as a short task' })).toBeTruthy();
    });

    it("saves unsaved edits before reloading", async () => {
      render(<JournalScreen />);
      await openLine("Habits line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Dhun - 100ct");
      journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", habits: ["Dhun - 100ct"] });
      await refocus();
      expect(journalApi.save).toHaveBeenCalledWith(
        today,
        expect.objectContaining({ habits: ["Dhun - 100ct"] }),
      );
      expect(journalApi.save.mock.invocationCallOrder[0]).toBeLessThan(
        journalApi.get.mock.invocationCallOrder[1],
      );
      expect(await screen.findByRole("button", { name: "Habits: Dhun - 100ct" })).toBeTruthy();
    });
  });
});
