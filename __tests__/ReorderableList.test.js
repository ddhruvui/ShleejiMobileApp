import React from "react";
import { Text, View } from "react-native";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import ReorderableList from "../components/ReorderableList";

// A one-finger touch at page y, as React Native's responder system reports it
// (the PanResponder reads the gesture from touchHistory).
const touch = (y, prevY, t, x = 0) => ({
  nativeEvent: { touches: [{ pageX: x, pageY: y }], changedTouches: [], pageX: x, pageY: y, timestamp: t },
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
        currentPageX: x,
        currentPageY: y,
        currentTimeStamp: t,
        previousPageX: 0,
        previousPageY: prevY,
        previousTimeStamp: t - 1,
      },
    ],
  },
});

function dragBy(id, dy) {
  const grip = screen.getByTestId(`grip-${id}`);
  fireEvent(grip, "responderGrant", touch(100, 100, 1));
  fireEvent(grip, "responderMove", touch(100 + dy, 100, 2));
  fireEvent(grip, "responderRelease", touch(100 + dy, 100 + dy, 3));
}

function dragTo(id, dx, dy) {
  const grip = screen.getByTestId(`grip-${id}`);
  fireEvent(grip, "responderGrant", touch(100, 100, 1));
  fireEvent(grip, "responderMove", touch(100 + dy, 100, 2, dx));
  fireEvent(grip, "responderRelease", touch(100 + dy, 100 + dy, 3, dx));
}

function layOut(id, y, height) {
  fireEvent(screen.getByTestId(`reorder-row-${id}`), "layout", {
    nativeEvent: { layout: { x: 0, y, width: 320, height } },
  });
}

function List({ items, onMove, ...rest }) {
  return (
    <ReorderableList
      items={items}
      getId={(item) => item}
      getLabel={(item) => item}
      onMove={onMove}
      {...rest}
    >
      {(item, _i, handle) => (
        <View key={item}>
          <View {...handle.gripProps} testID={`grip-${item}`} />
          <Text>{item}</Text>
        </View>
      )}
    </ReorderableList>
  );
}

describe("ReorderableList", () => {
  it("drops a row by the rows' heights, whatever y onLayout last reported", async () => {
    const onMove = jest.fn(() => Promise.resolve());
    render(<List items={["A", "B", "C"]} onMove={onMove} />);
    // Stale positions (every row claims y 0) — only the heights are right
    ["A", "B", "C"].forEach((id) => layOut(id, 0, 50));

    // A's bottom edge (50 + 110) passes C's midpoint (100 + 25)
    dragBy("A", 110);
    await waitFor(() => expect(onMove).toHaveBeenCalledWith("A", 2));
  });

  it("still drops correctly after a reorder that fired no new layout events", async () => {
    const onMove = jest.fn(() => Promise.resolve());
    const { rerender } = render(
      <List items={["Movie", "Burger", "Pizza", "Taco"]} onMove={onMove} />,
    );
    // A tall open card first, then three short ones
    layOut("Movie", 0, 200);
    layOut("Burger", 200, 60);
    layOut("Pizza", 260, 60);
    layOut("Taco", 320, 60);

    // Burger moves to the top; react-native-web reports no layout for a row
    // that only moved, so the stored y values are now all wrong
    rerender(<List items={["Burger", "Movie", "Pizza", "Taco"]} onMove={onMove} />);

    // Dragging the tall card (now second) down past both short ones must
    // land it last — the bug put it first
    dragBy("Movie", 150);
    await waitFor(() => expect(onMove).toHaveBeenCalledWith("Movie", 3));
  });

  describe("in two columns", () => {
    // A (tall) fills the left; B, C and D stack beside it, then under it
    const SIZES = { A: 200, B: 100, C: 100, D: 100 };
    const columns = { width: 150, gap: 10, sizeOf: (id) => SIZES[id] };
    // Let the items glide to their places before the test ends
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      act(() => jest.runAllTimers());
      jest.useRealTimers();
    });
    const show = (props) => {
      const onMove = jest.fn(() => Promise.resolve());
      render(<List items={Object.keys(SIZES)} onMove={onMove} columns={columns} {...props} />);
      for (const [id, height] of Object.entries(SIZES)) layOut(id, 0, height);
      return onMove;
    };

    it("drops an item in the other column, where the finger left it", async () => {
      const onMove = show();
      dragTo("B", -160, 0);
      await waitFor(() => expect(onMove).toHaveBeenCalledWith("B", 0));
    });

    it("saves nothing for an item let go near its own place", () => {
      const onMove = show();
      dragTo("C", 20, -20);
      expect(onMove).not.toHaveBeenCalled();
    });

    it("stays in its group however far it is dragged", async () => {
      const onMove = show({ groupOf: (id) => id === "A" });
      dragTo("D", -160, -400);
      await waitFor(() => expect(onMove).toHaveBeenCalled());
      expect(onMove.mock.calls[0][1]).toBeGreaterThan(0);
    });
  });
});
