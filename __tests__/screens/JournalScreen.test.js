import React from "react";
import { AppState, ScrollView } from "react-native";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react-native";
import JournalScreen, { unsentPages } from "../../screens/JournalScreen";
import * as journalApi from "../../api/journal";
import { longDate } from "../../utils/planner";
import { journalDateKey, shiftDay } from "../../utils/journal";

jest.mock("../../api/journal", () => ({
  get: jest.fn(),
  save: jest.fn(() => Promise.resolve({})),
  getRange: jest.fn(() => Promise.resolve([])),
  remove: jest.fn(() => Promise.resolve({})),
}));

const today = journalDateKey(new Date());
/** The server: the day's page as `get` has it, with what was sent on top. */
const saveOnServer = async (date, { base: _, ...fields }) => ({
  ...blankPage(date),
  ...(await journalApi.get.getMockImplementation()(date)),
  ...fields,
});
const blankPage = (date) => ({
  _id: null,
  date,
  habits: [],
  achieved: [],
  notes: "",
  capturedTaskIds: [],
  createdAt: null,
  updatedAt: null,
});

beforeEach(() => {
  jest.clearAllMocks();
  unsentPages.clear();
  journalApi.get.mockImplementation((date) => Promise.resolve(blankPage(date)));
  // clearAllMocks keeps implementations: reset the ones tests override
  journalApi.save.mockImplementation(saveOnServer);
  journalApi.getRange.mockImplementation(() => Promise.resolve([]));
});

async function openLine(label) {
  fireEvent.press(await screen.findByRole("button", { name: label }));
}

describe("JournalScreen", () => {
  it("opens today's page blank, with its date and the three sections", async () => {
    render(<JournalScreen />);
    expect(await screen.findByRole("button", { name: "Habits line 1, empty" })).toBeTruthy();
    expect(journalApi.get).toHaveBeenCalledWith(today);
    expect(screen.getAllByText("Today").length).toBeGreaterThan(0);
    for (const title of ["Habits", "Achieved Today", "Notes"]) {
      expect(screen.getByRole("header", { name: title })).toBeTruthy();
    }
    // The page's sections in order
    expect(screen.getAllByRole("header").slice(0, 3).map((h) => h.props.children)).toEqual([
      "Habits",
      "Achieved Today",
      "Notes",
    ]);
    expect(screen.getByRole("button", { name: "Achieved Today line 1, empty" })).toBeTruthy();
    expect(screen.getByText("Something you got done")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add an achievement" })).toBeTruthy();
    expect(screen.queryByRole("header", { name: /Short tasks|Long tasks|short or long/ })).toBeNull();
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
        base: { habits: [] },
      }),
    );
  });

  it("return adds the next pointer; backspace on an empty one removes it", async () => {
    render(<JournalScreen />);
    await openLine("Achieved Today line 1, empty");
    fireEvent.changeText(screen.getByLabelText("Achieved Today line 1"), "Call the bank");
    fireEvent(screen.getByLabelText("Achieved Today line 1"), "submitEditing");
    const second = await screen.findByLabelText("Achieved Today line 2");
    fireEvent(second, "keyPress", { nativeEvent: { key: "Backspace" } });
    await waitFor(() => expect(screen.queryByLabelText("Achieved Today line 2")).toBeNull());
    expect(screen.getByLabelText("Achieved Today line 1").props.value).toBe("Call the bank");
  });

  describe("nesting", () => {
    it("numbers lines under a pointer 1., 2. and the next level a., b.", async () => {
      journalApi.get.mockResolvedValue({
        ...blankPage(today),
        _id: "p1",
        achieved: ["Project", "\tWeb", "\t\tDates", "\t\tCopy", "\tPhone", "Other", "\tSheet"],
      });
      render(<JournalScreen />);
      expect(await screen.findByRole("button", { name: "Achieved Today: Project" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Achieved Today, point 1.: Web" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Achieved Today, point a.: Dates" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Achieved Today, point b.: Copy" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Achieved Today, point 2.: Phone" })).toBeTruthy();
      // numbering restarts under the next "–" line
      expect(screen.getByRole("button", { name: "Achieved Today, point 1.: Sheet" })).toBeTruthy();
      expect(screen.getAllByText("1.")).toHaveLength(2);
    });

    it("moves a line in and out from the toolbar and saves its level as tabs", async () => {
      journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", achieved: ["Project", "Web"] });
      render(<JournalScreen />);
      await openLine("Achieved Today: Web");
      fireEvent.press(screen.getByRole("button", { name: "Move line in" }));
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenLastCalledWith(
          today,
          expect.objectContaining({ achieved: ["Project", "\tWeb"] }),
        ),
      );
      expect(screen.getByLabelText("Achieved Today line 2, point 1.")).toBeTruthy();
      // never more than one level deeper than the line above
      fireEvent.press(screen.getByRole("button", { name: "Move line in" }));
      expect(screen.getByLabelText("Achieved Today line 2, point 1.")).toBeTruthy();
      fireEvent.press(screen.getByRole("button", { name: "Move line out" }));
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenLastCalledWith(
          today,
          expect.objectContaining({ achieved: ["Project", "Web"] }),
        ),
      );
    });

    it("the first line of a section can't be moved in", async () => {
      journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", achieved: ["Project"] });
      render(<JournalScreen />);
      await openLine("Achieved Today: Project");
      fireEvent.press(screen.getByRole("button", { name: "Move line in" }));
      expect(screen.getByLabelText("Achieved Today line 1")).toBeTruthy();
    });

    it("return keeps the level; backspace on an empty nested line moves it out first", async () => {
      journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", achieved: ["Project", "\tWeb"] });
      render(<JournalScreen />);
      await openLine("Achieved Today, point 1.: Web");
      fireEvent(screen.getByLabelText("Achieved Today line 2, point 1."), "submitEditing");
      const third = await screen.findByLabelText("Achieved Today line 3, point 2.");
      fireEvent(third, "keyPress", { nativeEvent: { key: "Backspace" } });
      const outdented = await screen.findByLabelText("Achieved Today line 3");
      fireEvent(outdented, "keyPress", { nativeEvent: { key: "Backspace" } });
      await waitFor(() => expect(screen.queryByLabelText("Achieved Today line 3")).toBeNull());
    });

    it("shows no nesting buttons while Notes is being edited", async () => {
      render(<JournalScreen />);
      fireEvent.press(await screen.findByRole("button", { name: "Notes, empty" }));
      expect(screen.getByRole("button", { name: "Bold" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Move line in" })).toBeNull();
    });
  });

  it("the B / U / S toolbar toggles markers around the selection", async () => {
    journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", achieved: ["Read Gita"] });
    render(<JournalScreen />);
    await openLine("Achieved Today: Read Gita");
    const input = screen.getByLabelText("Achieved Today line 1");
    fireEvent(input, "selectionChange", { nativeEvent: { selection: { start: 5, end: 9 } } });
    fireEvent.press(screen.getByRole("button", { name: "Bold" }));
    expect(screen.getByLabelText("Achieved Today line 1").props.value).toBe("Read **Gita**");
    fireEvent.press(screen.getByRole("button", { name: "Bold" }));
    expect(screen.getByLabelText("Achieved Today line 1").props.value).toBe("Read Gita");
    fireEvent.press(screen.getByRole("button", { name: "Strikethrough" }));
    await waitFor(() =>
      expect(journalApi.save).toHaveBeenLastCalledWith(
        today,
        expect.objectContaining({ achieved: ["Read ~~Gita~~"] }),
      ),
    );
    expect(await screen.findByText(/· Saved$/)).toBeTruthy();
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
      await act(async () => resolveSave({ ...blankPage(today), habits: ["Walk"] }));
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
      await act(async () => resolvers[0]({ ...blankPage(today), habits: ["Walk"] }));
      await waitFor(() => expect(journalApi.save).toHaveBeenCalledTimes(2));
      expect(journalApi.save).toHaveBeenLastCalledWith(
        today,
        { habits: ["Walk far"], base: { habits: ["Walk"] } },
      );
      await act(async () => resolvers[1]({ ...blankPage(today), habits: ["Walk far"] }));
      expect(await screen.findByText(/· Saved$/)).toBeTruthy();
    });
  });

  describe("turning pages", () => {
    it("keeps the current page until the next one has loaded", async () => {
      let resolveNext;
      journalApi.get.mockImplementation((date) =>
        date === today
          ? Promise.resolve({ ...blankPage(today), _id: "p1", habits: ["Walk"] })
          : new Promise((r) => (resolveNext = r)),
      );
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
      journalApi.get.mockImplementation((date) =>
        date === today
          ? Promise.resolve({ ...blankPage(today), _id: "p1", habits: ["Walk"] })
          : Promise.reject(new Error("Network down")),
      );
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
        achieved: ["Call the bank", "Groceries"],
      });
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Achieved Today: Call the bank" });
      fireEvent.press(screen.getByRole("button", { name: "Delete achieved today line 1" }));
      expect(screen.queryByRole("button", { name: "Achieved Today: Call the bank" })).toBeNull();
      expect(screen.getByRole("button", { name: "Achieved Today: Groceries" })).toBeTruthy();
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(
          today,
          expect.objectContaining({ achieved: ["Groceries"] }),
        ),
      );
    });

    it("leaves a blank pointer when the last line goes, and blank lines have no ×", async () => {
      journalApi.get.mockResolvedValue({ ...blankPage(today), _id: "p1", habits: ["Walk"] });
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits: Walk" });
      expect(screen.queryByRole("button", { name: "Delete achieved today line 1" })).toBeNull();
      fireEvent.press(screen.getByRole("button", { name: "Delete habits line 1" }));
      expect(screen.getByRole("button", { name: "Habits line 1, empty" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Delete habits line 1" })).toBeNull();
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(today, expect.objectContaining({ habits: [] })),
      );
    });
  });

  describe("the month below the page", () => {
    const month = () => within(screen.getByTestId("journal-month"));
    const firstOfMonth = (key) => `${key.slice(0, 8)}01`;

    it("shows how much was kept each day, and turns to a picked one", async () => {
      const first = firstOfMonth(today);
      const written = today === first ? shiftDay(today, 1) : first;
      journalApi.getRange.mockResolvedValue([
        { ...blankPage(written), habits: ["Walk", "Read"] },
        { ...blankPage(today), notes: "Quiet day" },
      ]);
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      expect(journalApi.getRange).toHaveBeenCalledWith(first, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
      expect(await month().findByRole("button", { name: new RegExp(`${longDate(today)}.*written`) })).toBeSelected();
      fireEvent.press(
        month().getByRole("button", { name: new RegExp(`${longDate(written)}.*2 habits kept`) }),
      );
      await waitFor(() => expect(screen.getByRole("button", { name: "Today" })).not.toBeDisabled());
      expect(journalApi.get).toHaveBeenCalledWith(written);
    });

    it("pages back a month and fetches its written days", async () => {
      render(<JournalScreen />);
      await screen.findByRole("button", { name: "Habits line 1, empty" });
      fireEvent.press(month().getByRole("button", { name: "Previous month" }));
      const lastOfPrev = shiftDay(firstOfMonth(today), -1);
      await waitFor(() =>
        expect(journalApi.getRange).toHaveBeenLastCalledWith(firstOfMonth(lastOfPrev), lastOfPrev),
      );
    });

    it("reads the month again once a page is saved", async () => {
      render(<JournalScreen />);
      await openLine("Habits line 1, empty");
      expect(journalApi.getRange).toHaveBeenCalledTimes(1);
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
      await waitFor(() => expect(journalApi.getRange).toHaveBeenCalledTimes(2));
    });
  });

  describe("the end of the day", () => {
    const evening = async () => within(await screen.findByTestId("journal-evening"));

    it("saves what made the day work, apart from the page's lines", async () => {
      render(<JournalScreen />);
      const field = (await evening()).getByLabelText("What made today work?");
      fireEvent.changeText(field, " Phone in the other room ");
      fireEvent(field, "blur");
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(today, { worked: "Phone in the other room" }),
      );
    });

    it("picks tomorrow's first task and when, and lets it go again", async () => {
      journalApi.save.mockImplementation((date, body) =>
        Promise.resolve({ ...blankPage(date), ...body }),
      );
      render(<JournalScreen firstChoices={["Dhun", "Read"]} />);
      fireEvent.press((await evening()).getByRole("button", { name: "Read" }));
      // Nothing is a plan until it has a time
      expect(journalApi.save).not.toHaveBeenCalled();
      fireEvent.press((await evening()).getByRole("button", { name: "After breakfast" }));
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(today, {
          tomorrow: { name: "Read", when: "After breakfast" },
        }),
      );
      expect(await screen.findByText("After breakfast, Read.")).toBeTruthy();
      fireEvent.press((await evening()).getByRole("button", { name: "Read" }));
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenLastCalledWith(today, { tomorrow: null }),
      );
    });

    it("saves the line on a pause in typing, and at once when the app is left", async () => {
      const listeners = [];
      const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
        listeners.push(fn);
        return { remove: jest.fn() };
      });
      render(<JournalScreen />);
      const field = (await evening()).getByLabelText("What made today work?");
      fireEvent.changeText(field, "Early start");
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(today, { worked: "Early start" }),
      );
      fireEvent.changeText(field, "Early start and a walk");
      await act(async () => listeners.forEach((fn) => fn("background")));
      expect(journalApi.save).toHaveBeenLastCalledWith(today, { worked: "Early start and a walk" });
      spy.mockRestore();
    });

    it("saves the line when the Journal closes with the field still focused", async () => {
      const view = render(<JournalScreen />);
      fireEvent.changeText((await evening()).getByLabelText("What made today work?"), "Early start");
      view.unmount();
      expect(journalApi.save).toHaveBeenCalledWith(today, { worked: "Early start" });
    });
  });

  describe("a page that could not be saved", () => {
    it("is still there when the Journal is opened again, and is sent then", async () => {
      journalApi.save.mockRejectedValueOnce(new Error("offline"));
      const view = render(<JournalScreen />);
      await openLine("Habits line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk far");
      expect(await screen.findByText("Action failed: offline")).toBeTruthy();
      view.unmount();
      expect(journalApi.save).toHaveBeenCalledTimes(1);

      render(<JournalScreen />);
      expect(await screen.findByRole("button", { name: "Habits: Walk far" })).toBeTruthy();
      await waitFor(() => expect(journalApi.save).toHaveBeenCalledTimes(2));
      // Still against the page as it was when this was written
      expect(journalApi.save).toHaveBeenLastCalledWith(today, {
        habits: ["Walk far"],
        base: { habits: [] },
      });
      await waitFor(() => expect(unsentPages.size).toBe(0));
    });
  });

  describe("captured done tasks", () => {
    const captured = (date = today) => ({
      ...blankPage(date),
      _id: "p1",
      habits: ["Walk"],
      achieved: ["Call the bank", "Fix snake\\_case \\*bug\\*"],
      capturedTaskIds: ["t0", "t1", "t2"],
    });

    it("shows them as Achieved Today lines, with no tray to sort them", async () => {
      journalApi.get.mockResolvedValue(captured());
      render(<JournalScreen />);
      expect(await screen.findByRole("button", { name: "Achieved Today: Call the bank" })).toBeTruthy();
      // Escaped marker characters read as plain text, not markup
      expect(screen.getByRole("button", { name: "Achieved Today: Fix snake_case *bug*" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Habits: Walk" })).toBeTruthy();
      expect(screen.queryByText(/short or long\?/)).toBeNull();
      expect(screen.queryByRole("button", { name: /^File "/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /out of the journal/ })).toBeNull();
    });

    it("keeps captured lines when another line is added", async () => {
      journalApi.get.mockResolvedValue(captured());
      render(<JournalScreen />);
      fireEvent.press(await screen.findByRole("button", { name: "Add an achievement" }));
      fireEvent.changeText(screen.getByLabelText("Achieved Today line 3"), "Groceries");
      await waitFor(() =>
        expect(journalApi.save).toHaveBeenCalledWith(today, {
          achieved: ["Call the bank", "Fix snake\\_case \\*bug\\*", "Groceries"],
          base: { achieved: ["Call the bank", "Fix snake\\_case \\*bug\\*"] },
        }),
      );
    });
  });

  describe("pull to refresh", () => {
    const pull = () =>
      act(async () => {
        const list = screen.UNSAFE_getAllByType(ScrollView).find((v) => v.props.refreshControl);
        await list.props.refreshControl.props.onRefresh();
      });

    it("saves unsaved edits, then reads the page and the rest of the app", async () => {
      const onRefresh = jest.fn(() => Promise.resolve());
      render(<JournalScreen onRefresh={onRefresh} />);
      await openLine("Habits line 1, empty");
      fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Dhun");
      journalApi.get.mockResolvedValue({
        ...blankPage(today),
        habits: ["Dhun"],
        achieved: ["Renew passport"],
      });
      const reads = journalApi.get.mock.calls.length;
      await pull();
      expect(onRefresh).toHaveBeenCalled();
      expect(journalApi.save.mock.invocationCallOrder[0]).toBeLessThan(
        journalApi.get.mock.invocationCallOrder[reads],
      );
      expect(screen.getByRole("button", { name: "Achieved Today: Renew passport" })).toBeTruthy();
    });
  });
});

describe("JournalScreen — a line added on another device while the page is open", () => {
  it("is kept by a save here, and shown beside what is being typed", async () => {
    render(<JournalScreen />);
    await openLine("Habits line 1, empty");
    fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk");
    // The server had a habit the page never saw, and kept it
    journalApi.save.mockImplementation((date, body) =>
      Promise.resolve({ ...blankPage(date), habits: [...body.habits, "Dhun"] }),
    );
    expect(await screen.findByRole("button", { name: "Habits: Dhun" })).toBeTruthy();
    // Still typing in the same line
    fireEvent.changeText(screen.getByLabelText("Habits line 1"), "Walk far");
    await waitFor(() =>
      expect(journalApi.save).toHaveBeenLastCalledWith(today, {
        habits: ["Walk far", "Dhun"],
        base: { habits: ["Walk", "Dhun"] },
      }),
    );
  });

  it("is left out of a save that only touches the notes", async () => {
    render(<JournalScreen />);
    await openLine("Notes, empty");
    fireEvent.changeText(screen.getByLabelText("Notes"), "Quiet day");
    await waitFor(() => expect(journalApi.save).toHaveBeenCalledWith(today, { notes: "Quiet day" }));
  });
});

describe("JournalScreen — coming back to the app", () => {
  let handlers;
  let spy;
  beforeEach(() => {
    handlers = [];
    spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
      handlers.push(fn);
      return { remove: () => handlers.splice(handlers.indexOf(fn), 1) };
    });
  });
  afterEach(() => spy.mockRestore());
  const comeBack = () => act(async () => Promise.all([...handlers].map((fn) => fn("active"))));

  it("shows lines the server added overnight", async () => {
    render(<JournalScreen />);
    await screen.findByRole("button", { name: "Achieved Today line 1, empty" });
    journalApi.get.mockImplementation((date) =>
      Promise.resolve({ ...blankPage(date), achieved: ["Groceries", "\tFixed the tap."] }),
    );
    await comeBack();
    expect(screen.getByText("Fixed the tap.")).toBeTruthy();
    expect(journalApi.save).not.toHaveBeenCalled();
  });

  it("shows what a tick or a count wrote while the page is open", async () => {
    const { rerender } = render(<JournalScreen writes={0} />);
    await screen.findByRole("button", { name: "Achieved Today line 1, empty" });
    journalApi.get.mockImplementation((date) =>
      Promise.resolve({ ...blankPage(date), habits: ["Dhun - 790 in 10 min"] }),
    );
    rerender(<JournalScreen writes={1} />);
    expect(await screen.findByText("Dhun - 790 in 10 min")).toBeTruthy();
    expect(journalApi.save).not.toHaveBeenCalled();
  });

  it("keeps the page when it can't be read again", async () => {
    journalApi.get.mockImplementation((date) =>
      Promise.resolve({ ...blankPage(date), achieved: ["Groceries"] }),
    );
    render(<JournalScreen />);
    await screen.findByText("Groceries");
    journalApi.get.mockImplementation(() => Promise.reject(new Error("offline")));
    await comeBack();
    expect(screen.getByText("Groceries")).toBeTruthy();
  });
});
