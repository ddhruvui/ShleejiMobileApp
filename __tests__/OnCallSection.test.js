import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react-native";
import OnCallSection from "../components/OnCallSection";
import * as onCallApi from "../api/oncall";

jest.mock("../api/oncall", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));

jest.mock("../api/tasks", () => ({}));
jest.mock("../api/headers", () => ({}));

// Mon 9 Nov 2026, 08:00 local — before the first shift starts.
const NOW = new Date(2026, 10, 9, 8, 0, 0);

const MORNING = {
  _id: "s1",
  date: "2026-11-09",
  start: "09:00",
  end: "17:00",
  type: "primary",
  note: "",
};
const TOMORROW = {
  _id: "s2",
  date: "2026-11-10",
  start: "09:00",
  end: "22:00",
  type: "secondary",
  note: "backup",
};

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  onCallApi.getAll.mockResolvedValue([MORNING, TOMORROW]);
  onCallApi.create.mockResolvedValue({});
  onCallApi.remove.mockResolvedValue({});
});

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("OnCallSection", () => {
  it("shows the agenda with a Not on call gap between two shifts", async () => {
    // Wed, not Tue: a gap for the night between consecutive dates is hidden
    onCallApi.getAll.mockResolvedValue([MORNING, { ...TOMORROW, date: "2026-11-11" }]);
    render(<OnCallSection addRef={React.createRef()} />);
    expect(screen.getByText("Loading on-call shifts…")).toBeTruthy();

    expect(await screen.findByText("Upcoming")).toBeTruthy();
    expect(screen.getByText("2 shifts · 21h on call")).toBeTruthy();

    // Opening gap: not covered right now.
    expect(screen.getByText("Not on call now")).toBeTruthy();
    expect(screen.getByText("until Today 09:00")).toBeTruthy();

    // The gap between the two shifts.
    expect(screen.getByText("Not on call")).toBeTruthy();
    expect(screen.getByText("from Today 17:00 to Wed 11/11 09:00")).toBeTruthy();
    expect(screen.getByText("1d 16h")).toBeTruthy();

    // Shift cards, in time order, with the secondary one marked.
    expect(screen.getByText("09:00 – 17:00")).toBeTruthy();
    expect(screen.getByText("09:00 – 22:00")).toBeTruthy();
    expect(screen.getByText("secondary")).toBeTruthy();
    expect(screen.getByText("Today · Mon, Nov 9, 2026 · 8h")).toBeTruthy();
    expect(screen.getByText("Nothing scheduled after Wed 11/11 22:00")).toBeTruthy();

    // Agenda order: gap now → shift → gap → shift
    const order = screen
      .getAllByTestId(/^(oncall-gap|shift-)/)
      .map((n) => n.props.testID);
    expect(order).toEqual(["oncall-gap-now", "shift-s1", "oncall-gap", "shift-s2"]);
  });

  it("shows no Not on call row for the night between consecutive dates", async () => {
    render(<OnCallSection addRef={React.createRef()} />);
    await screen.findByText("Upcoming");
    // Mon 17:00 → Tue 09:00 is hidden; only the "now" gap opens the agenda
    expect(screen.queryByText("Not on call")).toBeNull();
    const order = screen
      .getAllByTestId(/^(oncall-gap|shift-)/)
      .map((n) => n.props.testID);
    expect(order).toEqual(["oncall-gap-now", "shift-s1", "shift-s2"]);
  });

  it("shows the empty state when nothing is upcoming", async () => {
    onCallApi.getAll.mockResolvedValue([]);
    render(<OnCallSection addRef={React.createRef()} />);
    expect(
      await screen.findByText("No upcoming on-call shifts — add one with the + above."),
    ).toBeTruthy();
  });

  it("deletes a shift from its ⋯ menu after confirmation", async () => {
    const onShiftsChanged = jest.fn(() => Promise.resolve());
    render(<OnCallSection addRef={React.createRef()} onShiftsChanged={onShiftsChanged} />);

    fireEvent.press(await screen.findByLabelText("More actions for on-call shift 2026-11-09"));
    fireEvent.press(screen.getByRole("button", { name: "Delete shift" }));

    // The menu action runs after the sheet closes, then ConfirmModal asks.
    expect(
      await screen.findByText("Delete the primary on-call shift on Mon, Nov 9, 2026 (09:00–17:00)?"),
    ).toBeTruthy();
    expect(onCallApi.remove).not.toHaveBeenCalled();

    onCallApi.getAll.mockResolvedValue([TOMORROW]);
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onCallApi.remove).toHaveBeenCalledWith("s1"));
    await waitFor(() => expect(onShiftsChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId("shift-s1")).toBeNull());
  });

  it("copies a shift's hours, type and note to the next day from its ⋯ menu", async () => {
    const onShiftsChanged = jest.fn(() => Promise.resolve());
    render(<OnCallSection addRef={React.createRef()} onShiftsChanged={onShiftsChanged} />);

    fireEvent.press(await screen.findByLabelText("More actions for on-call shift 2026-11-10"));
    fireEvent.press(screen.getByRole("button", { name: "Copy shift" }));

    expect(await screen.findByText("Add on-call shift")).toBeTruthy();
    expect(
      screen.getByText("Same hours as the Tue, Nov 10, 2026 shift — pick the new date"),
    ).toBeTruthy();
    expect(screen.getByLabelText("Starts, Wed, Nov 11, 2026")).toBeTruthy();
    expect(screen.getByLabelText("Ends, same day")).toBeTruthy();
    expect(screen.getByLabelText("Start").props.value).toBe("09:00");
    expect(screen.getByLabelText("End").props.value).toBe("22:00");
    expect(screen.getByLabelText("Note").props.value).toBe("backup");
    expect(screen.getByRole("radio", { name: "Secondary" })).toBeChecked();

    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(onCallApi.create).toHaveBeenCalledWith({
        date: "2026-11-11",
        endDate: "2026-11-11",
        start: "09:00",
        end: "22:00",
        type: "secondary",
        note: "backup",
      }),
    );
    expect(onCallApi.update).not.toHaveBeenCalled();
    await waitFor(() => expect(onShiftsChanged).toHaveBeenCalledTimes(1));
  });

  it("adds a shift from the quick-add shorthand via addRef.openAdd()", async () => {
    const addRef = React.createRef();
    const onShiftsChanged = jest.fn(() => Promise.resolve());
    render(<OnCallSection addRef={addRef} onShiftsChanged={onShiftsChanged} />);
    await screen.findByText("Upcoming");

    act(() => addRef.current.openAdd());
    expect(screen.getByText("Add on-call shift")).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText("Quick add on-call shift"), "11/16 9-22 s");
    expect(screen.getByText("Mon, Nov 16, 2026 · 09:00 → 22:00 · 13h · secondary")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Secondary" })).toBeChecked();

    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(onCallApi.create).toHaveBeenCalledWith({
        date: "2026-11-16",
        endDate: "2026-11-16",
        start: "09:00",
        end: "22:00",
        type: "secondary",
        note: "",
      }),
    );
    await waitFor(() => expect(onShiftsChanged).toHaveBeenCalledTimes(1));
  });

  it("adds one multi-day shift from a range typed in quick add", async () => {
    const addRef = React.createRef();
    render(<OnCallSection addRef={addRef} />);
    await screen.findByText("Upcoming");
    act(() => addRef.current.openAdd());

    fireEvent.changeText(
      screen.getByLabelText("Quick add on-call shift"),
      "11/13-11/16 18-9",
    );
    expect(
      screen.getByText("Fri, Nov 13, 2026 18:00 → Mon, Nov 16, 2026 09:00 · 2d 15h · primary"),
    ).toBeTruthy();
    expect(screen.getByLabelText("Ends, Mon, Nov 16, 2026")).toBeTruthy();
    expect(screen.getByText("2d 15h · ends Mon, Nov 16")).toBeTruthy();

    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(onCallApi.create).toHaveBeenCalledWith({
        date: "2026-11-13",
        endDate: "2026-11-16",
        start: "18:00",
        end: "09:00",
        type: "primary",
        note: "",
      }),
    );
  });

  it("picks the end day with Ends, and moving Starts keeps the length", async () => {
    const addRef = React.createRef();
    render(<OnCallSection addRef={addRef} />);
    await screen.findByText("Upcoming");
    act(() => addRef.current.openAdd());

    // Ends: Thu Nov 12 → a Mon 09:00 → Thu 22:00 shift
    fireEvent.press(screen.getByLabelText("Ends, same day"));
    fireEvent(
      screen.getByTestId("oncall-date-picker"),
      "onChange",
      { type: "set" },
      new Date(2026, 10, 12),
    );
    expect(screen.getByLabelText("Ends, Thu, Nov 12, 2026")).toBeTruthy();
    expect(screen.getByText("3d 13h · ends Thu, Nov 12")).toBeTruthy();

    // Starts: Wed Nov 11 → the shift moves to Wed–Sat
    fireEvent.press(screen.getByLabelText("Starts, Mon, Nov 9, 2026"));
    fireEvent(
      screen.getByTestId("oncall-date-picker"),
      "onChange",
      { type: "set" },
      new Date(2026, 10, 11),
    );
    expect(screen.getByLabelText("Ends, Sat, Nov 14, 2026")).toBeTruthy();

    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(onCallApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ date: "2026-11-11", endDate: "2026-11-14" }),
      ),
    );
  });

  it("shows a multi-day shift as one card with its end day", async () => {
    onCallApi.getAll.mockResolvedValue([
      {
        _id: "w1",
        date: "2026-11-13",
        endDate: "2026-11-16",
        start: "18:00",
        end: "09:00",
        type: "primary",
        note: "",
      },
    ]);
    render(<OnCallSection addRef={React.createRef()} />);
    expect(await screen.findByText("+3")).toBeTruthy();
    expect(
      screen.getByText("Fri, Nov 13, 2026 → Mon, Nov 16, 2026 · 2d 15h"),
    ).toBeTruthy();
    expect(screen.getByText("1 shift · 2d 15h on call")).toBeTruthy();
  });

  it("explains the quick-add shorthand while the field is empty", async () => {
    const addRef = React.createRef();
    render(<OnCallSection addRef={addRef} />);
    await screen.findByText("Upcoming");
    act(() => addRef.current.openAdd());
    expect(
      screen.getByText(
        "Month/day and hours fill the fields below — end with 's' for a secondary shift, or give two days (12/18-12/21 18-9) for several days.",
      ),
    ).toBeTruthy();
  });

  it("keeps the sheet open when the save fails", async () => {
    onCallApi.create.mockRejectedValueOnce(new Error("Server down"));
    const addRef = React.createRef();
    render(<OnCallSection addRef={addRef} />);
    await screen.findByText("Upcoming");
    act(() => addRef.current.openAdd());
    fireEvent.changeText(screen.getByLabelText("Quick add on-call shift"), "11/16 9-22");
    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
    expect(screen.getByText("Add on-call shift")).toBeTruthy();
  });

  it("rejects quick-add text that doesn't parse", async () => {
    const addRef = React.createRef();
    render(<OnCallSection addRef={addRef} />);
    await screen.findByText("Upcoming");
    act(() => addRef.current.openAdd());

    fireEvent.changeText(screen.getByLabelText("Quick add on-call shift"), "tomorrow-ish");
    expect(
      screen.getByText(
        "Use M/D start-end, like 11/16 9-22 or 11/12 22-6 (add s for secondary), or 12/18-12/21 18-9 for several days",
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    expect(
      screen.getByText("Use M/D start-end, like 11/16 9-22 (add s for secondary)."),
    ).toBeTruthy();
    expect(onCallApi.create).not.toHaveBeenCalled();
  });
});
