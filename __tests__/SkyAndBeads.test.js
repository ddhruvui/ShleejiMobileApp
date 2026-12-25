import React from "react";
import { StyleSheet } from "react-native";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react-native";
import AwayCalendar from "../components/AwayCalendar";
import Mala from "../components/Mala";
import Moment from "../components/Moment";
import MonthCalendar from "../components/MonthCalendar";
import Sky from "../components/Sky";
import TabBar from "../components/TabBar";
import TodayAside from "../components/TodayAside";
import { MAIN_PAGES, MORE_PAGES } from "../pages";

const TODAY = "2026-12-24";

describe("Sky", () => {
  it("lights a bead for each thing done, and says so", () => {
    render(<Sky title="Today" description="2 to go" done={3} total={5} />);
    expect(screen.getByLabelText("3 of 5 done today")).toBeTruthy();
    expect(screen.getAllByTestId("sky-bead-lit")).toHaveLength(3);
    expect(screen.getAllByTestId("sky-bead")).toHaveLength(2);
    expect(screen.getByTestId("sky-line")).toHaveTextContent("2 to go");
    expect(screen.queryByTestId("next-bar")).toBeNull();
  });

  it("changes height at once between pages, never animated", () => {
    const height = () => StyleSheet.flatten(screen.getByTestId("sky").props.style).height;
    render(<Sky title="Today" done={1} total={2} />);
    const tall = height();
    screen.rerender(<Sky title="Goals" done={1} total={2} slim />);
    // A plain, smaller number straight away
    expect(height()).toEqual(expect.any(Number));
    expect(height()).toBeLessThan(tall);
  });

  it("offers the next task on the other pages, and has a calm empty day", () => {
    const onDone = jest.fn();
    render(<Sky title="Goals" done={0} total={1} slim next={{ name: "Dhun", onDone }} />);
    fireEvent.press(screen.getByRole("button", { name: "Done: Dhun" }));
    expect(onDone).toHaveBeenCalled();
    screen.rerender(<Sky title="Goals" done={0} total={0} slim />);
    expect(screen.getByLabelText("Nothing due today")).toBeTruthy();
  });
});

describe("Mala", () => {
  it("starts a new string after 108, and still counts the full one", () => {
    render(<Mala beads={43} />);
    expect(screen.getByLabelText("43 of 108 beads lit")).toBeTruthy();
    screen.rerender(<Mala beads={110} today />);
    expect(screen.getByLabelText("2 of 108 beads lit, 1 full before it")).toBeTruthy();
  });
});

describe("Moment", () => {
  it("shows what was reached, with one way on and a way out", () => {
    const onAct = jest.fn();
    const onClose = jest.fn();
    render(
      <Moment
        moment={{ title: "21 days of Dhun", text: "Three weeks.", action: "beads" }}
        onAct={onAct}
        onClose={onClose}
      />,
    );
    expect(screen.getByRole("header", { name: "21 days of Dhun" })).toBeTruthy();
    const [act, close] = screen.getAllByRole("button");
    fireEvent.press(act);
    fireEvent.press(close);
    expect(onAct).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("TabBar", () => {
  const flat = (node) => Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean));

  it("rounds the selected tab's highlight whichever tab is picked", () => {
    render(<TabBar page={MAIN_PAGES[0]} onOpen={jest.fn()} />);
    for (const page of [...MAIN_PAGES, MORE_PAGES[0]]) {
      screen.rerender(<TabBar page={page} onOpen={jest.fn()} />);
      // One highlight, in a view of its own that carries colour and radius
      const pill = flat(screen.getByTestId("tab-pill"));
      expect(pill.borderRadius).toBeGreaterThan(0);
      expect(pill.backgroundColor).toBeTruthy();
    }
    expect(screen.getByRole("tab", { name: "More" })).toBeSelected();
  });

  it("says what is open, the finished day, and what is live under More", async () => {
    const onOpen = jest.fn();
    render(
      <TabBar
        page={MAIN_PAGES[1]}
        onOpen={onOpen}
        marks={{
          today: { complete: true },
          tasks: { count: 4 },
          away: { live: "red", label: "on call now" },
        }}
      />,
    );
    expect(screen.getByRole("tab", { name: "Today, day complete" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tasks, 4 open" })).toBeSelected();
    fireEvent.press(screen.getByRole("tab", { name: "More, on call now" }));
    const sheet = within(screen.getByTestId("more-sheet"));
    expect(sheet.getByText("on call now")).toBeTruthy();
    fireEvent.press(sheet.getByRole("button", { name: "Time away" }));
    // The sheet closes first
    await waitFor(() =>
      expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: "away" })),
    );
  });
});

describe("MonthCalendar", () => {
  it("starts weeks on Monday, says each day's note, and turns the month", () => {
    const onMonth = jest.fn();
    const onPick = jest.fn();
    render(
      <MonthCalendar
        month="2026-12"
        today={TODAY}
        label="Pages"
        onMonth={onMonth}
        onPick={onPick}
        day={(key) => ({ picked: key === TODAY, note: key === TODAY ? "5 habits kept" : "" })}
      />,
    );
    fireEvent.press(screen.getByRole("button", { name: "Thursday, December 24, 5 habits kept" }));
    expect(onPick).toHaveBeenCalledWith(TODAY);
    fireEvent.press(screen.getByRole("button", { name: "Next month" }));
    expect(onMonth).toHaveBeenCalledWith("2027-01");
  });
});

describe("AwayCalendar", () => {
  it("puts trips, shifts and due tasks on one month, and names the picked day", () => {
    render(
      <AwayCalendar
        today={TODAY}
        vacations={[{ _id: "v", startDate: "2026-12-30", endDate: "2027-01-02", note: "Pune" }]}
        shifts={[
          { _id: "s", date: "2026-12-31", start: "22:00", end: "22:00", type: "primary", note: "" },
        ]}
        headers={[
          {
            _id: "o",
            name: "Office",
            tasks: [
              { _id: "t", name: "Send report", done: false, ecd: { type: "date", value: "2026-12-31" } },
            ],
          },
        ]}
      />,
    );
    const day = within(screen.getByTestId("away-day"));
    expect(day.getByText("Nothing on this day.")).toBeTruthy();
    fireEvent.press(
      screen.getByRole("button", {
        name: "Thursday, December 31, on a trip, on call, 1 thing due",
      }),
    );
    expect(day.getByText("Trip: Pune")).toBeTruthy();
    expect(day.getByText(/^On call, /)).toBeTruthy();
    expect(day.getByText("Due: Send report")).toBeTruthy();
  });
});

describe("TodayAside", () => {
  it("shows the next affirmation with a tap, and opens what is coming up", () => {
    const onOpen = jest.fn();
    render(
      <TodayAside
        affirmations={[
          { _id: "a", name: "I am calm" },
          { _id: "b", name: "I am steady" },
        ]}
        upcoming={[{ key: "x", page: "people", name: "Anniversary", detail: "In 5 days" }]}
        onOpen={onOpen}
      />,
    );
    const first = screen.queryByText("I am calm") ? "I am calm" : "I am steady";
    fireEvent.press(screen.getByTestId("today-affirmation"));
    expect(screen.queryByText(first)).toBeNull();
    fireEvent.press(screen.getByText("Anniversary"));
    expect(onOpen).toHaveBeenCalledWith("people");
  });

  it("shows nothing when there is nothing to show", () => {
    render(<TodayAside affirmations={[]} upcoming={[]} onOpen={jest.fn()} />);
    expect(screen.toJSON()).toBeNull();
  });
});
