import React from "react";
import { Text, View } from "react-native";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import ReorderableList from "../components/ReorderableList";

// A one-finger touch at page y, as React Native's responder system reports it
// (the PanResponder reads the gesture from touchHistory).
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

function dragBy(id, dy) {
  const grip = screen.getByTestId(`grip-${id}`);
  fireEvent(grip, "responderGrant", touch(100, 100, 1));
  fireEvent(grip, "responderMove", touch(100 + dy, 100, 2));
  fireEvent(grip, "responderRelease", touch(100 + dy, 100 + dy, 3));
}

function layOut(id, y, height) {
  fireEvent(screen.getByTestId(`reorder-row-${id}`), "layout", {
    nativeEvent: { layout: { x: 0, y, width: 320, height } },
  });
}

function List({ items, onMove }) {
  return (
    <ReorderableList
      items={items}
      getId={(item) => item}
      getLabel={(item) => item}
      onMove={onMove}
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
});
