import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  waitForElementToBeRemoved,
} from "@testing-library/react-native";
import CounterPanel from "../components/CounterPanel";
import * as countsApi from "../api/counts";

jest.mock("../api/counts", () => ({
  getAll: jest.fn(() => Promise.resolve([])),
  create: jest.fn(() => Promise.resolve({})),
  update: jest.fn(() => Promise.resolve({})),
  remove: jest.fn(() => Promise.resolve({})),
}));

const TODAY = "2026-12-24";
const count = (id, value, minutes, date, over = {}) => ({
  _id: id,
  habitName: "Dhun",
  count: value,
  minutes,
  date,
  source: "app",
  createdAt: `${date}T10:00:00.000Z`,
  ...over,
});
const COUNTS = [
  count("a", 780, 10, "2026-12-10"),
  count("b", 790, 10, "2026-12-20"),
  // A long day: it moves the total, never the average
  count("c", 5400, null, "2026-12-20"),
  count("d", 2000, null, "2026-11-30"),
];

const onSave = jest.fn(() => Promise.resolve(true));
const onCountsChanged = jest.fn();
const onDelete = jest.fn(() => Promise.resolve());
const renderPanel = (props) =>
  render(
    <CounterPanel
      counts={COUNTS}
      habits={["Dhun"]}
      today={TODAY}
      onSave={onSave}
      onDelete={onDelete}
      onCountsChanged={onCountsChanged}
      {...props}
    />,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("CounterPanel", () => {
  it("won't save a count for a day that hasn't come yet", async () => {
    renderPanel();
    fireEvent.changeText(await screen.findByLabelText("Add to count"), "500");
    fireEvent.press(screen.getByRole("button", { name: /^Day,/ }));
    fireEvent(screen.getByTestId("datetimepicker"), "onChange", { type: "set" }, new Date(2026, 11, 25));
    expect(screen.getByText("Pick today or an earlier day.")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Save count" }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("averages the ten-minute counts only, and adds up the totals only", async () => {
    renderPanel();
    expect(screen.getByText("About 785")).toBeTruthy();
    expect(screen.getByText(/Lowest 780, highest 790/)).toBeTruthy();
    // Totals read as malas and the count left over; the average never does
    expect(screen.getAllByText("50 malas")).toHaveLength(2); // this month, and its row
    expect(screen.getByText("68 malas")).toBeTruthy(); // all time: 7,400
    expect(screen.getByText("56 counts")).toBeTruthy();
    expect(screen.getByText("18 malas, 56 counts")).toBeTruthy(); // the row of 2,000
    await waitFor(() => expect(AsyncStorage.multiGet).toHaveBeenCalled());
  });

  it("says there are no totals yet instead of showing zero", async () => {
    renderPanel({ counts: COUNTS.filter((c) => c.minutes !== null) });
    expect(screen.getByText(/^No totals yet/)).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
    await waitFor(() => expect(AsyncStorage.multiGet).toHaveBeenCalled());
  });

  it("is typed in, never tapped or timed", async () => {
    renderPanel();
    expect(screen.queryByTestId("counter-trackpad")).toBeNull();
    const save = () => screen.getByRole("button", { name: "Save count" });
    expect(save()).toBeDisabled();
    fireEvent.changeText(screen.getByLabelText("Add to count"), "1,200");
    fireEvent.press(save());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        habitName: "Dhun",
        date: TODAY,
        total: 1200,
        inTen: null,
      }),
    );
    // Saved: ready for the next one
    await waitFor(() => expect(screen.getByLabelText("Add to count").props.value).toBe(""));

    fireEvent.changeText(screen.getByLabelText("10-minute average"), "78x");
    expect(screen.getByText("Use whole numbers above zero.")).toBeTruthy();
    expect(save()).toBeDisabled();
  });

  it("says what the day has so far, and that a new number is added", async () => {
    renderPanel({
      counts: [count("x", 2400, null, TODAY), count("y", 600, null, TODAY)],
    });
    expect(screen.getByText("3,000 so far that day. This is added to it.")).toBeTruthy();
    await waitFor(() => expect(AsyncStorage.multiGet).toHaveBeenCalled());
  });

  it("clears what was saved, not what was typed since", async () => {
    let finish;
    onSave.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    renderPanel();
    fireEvent.changeText(screen.getByLabelText("Add to count"), "1200");
    fireEvent.press(screen.getByRole("button", { name: "Save count" }));
    fireEvent.changeText(screen.getByLabelText("10-minute average"), "785");
    await act(async () => finish(true));
    expect(screen.getByLabelText("Add to count").props.value).toBe("");
    expect(screen.getByLabelText("10-minute average").props.value).toBe("785");
  });

  it("keeps what was typed when the save fails", async () => {
    onSave.mockResolvedValueOnce(false);
    renderPanel();
    fireEvent.changeText(screen.getByLabelText("10-minute average"), "785");
    fireEvent.press(screen.getByRole("button", { name: "Save count" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.getByLabelText("10-minute average").props.value).toBe("785");
  });

  it("lists every count by its kind, newest first, and deletes one after asking", async () => {
    renderPanel();
    expect(screen.getByText("10-minute average, Thursday, December 10")).toBeTruthy();
    expect(screen.getByText("Added to count, Monday, November 30")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete 780 from Thursday, December 10" }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(COUNTS[0]));
  });

  it("says how to start when there is nothing to count", async () => {
    renderPanel({ counts: [], habits: [] });
    expect(screen.getByText("Nothing to count yet.")).toBeTruthy();
    await waitFor(() => expect(AsyncStorage.multiGet).toHaveBeenCalled());
  });

  describe("the old tap counter's total", () => {
    const left = () => AsyncStorage.multiGet(["clickCount", "madaCount"]);
    const leaveOld = () =>
      AsyncStorage.multiSet([
        ["clickCount", "37"],
        ["madaCount", "4"],
      ]);

    it("is offered, and leaves the phone only once saved", async () => {
      await leaveOld();
      countsApi.create.mockRejectedValueOnce(new Error("offline"));
      renderPanel({ counts: [] });
      expect(await screen.findByText("469 from the old tap counter")).toBeTruthy();
      fireEvent.press(screen.getByRole("button", { name: "Add to today's total" }));
      expect(await screen.findByText("Action failed: offline")).toBeTruthy();
      expect((await left()).map(([, v]) => v)).toEqual(["37", "4"]);

      fireEvent.press(screen.getByRole("button", { name: "Add to today's total" }));
      await waitForElementToBeRemoved(() => screen.queryByTestId("old-count"));
      expect(countsApi.create).toHaveBeenLastCalledWith({
        date: TODAY,
        habitName: "Dhun",
        count: 469,
        minutes: null,
      });
      expect((await left()).map(([, v]) => v)).toEqual([null, null]);
    });

    it("is added to a total the day already has", async () => {
      await leaveOld();
      renderPanel({ counts: [count("t", 1000, null, TODAY)] });
      fireEvent.press(await screen.findByRole("button", { name: "Add to today's total" }));
      await waitFor(() => expect(countsApi.create).toHaveBeenCalledWith({
          date: TODAY,
          habitName: "Dhun",
          count: 469,
          minutes: null,
        }),
      );
      expect(countsApi.update).not.toHaveBeenCalled();
    });

    it("is dropped only after asking", async () => {
      await leaveOld();
      renderPanel();
      fireEvent.press(await screen.findByRole("button", { name: "Don't keep it" }));
      expect((await left())[0][1]).toBe("37");
      fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
      await waitForElementToBeRemoved(() => screen.queryByTestId("old-count"));
      expect((await left())[0][1]).toBeNull();
      expect(countsApi.create).not.toHaveBeenCalled();
    });
  });
});
