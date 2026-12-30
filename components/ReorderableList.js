import React, { useLayoutEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, PanResponder, StyleSheet, View } from "react-native";
import {
  clampMove,
  dropIndex,
  masonry,
  masonryAfterMove,
  moveBounds,
  rowPitch,
  rowShift,
  travel,
} from "../utils/reorder";
import { shadows } from "../theme";

/**
 * A header's task list whose rows reorder by dragging their grip — mirrors the
 * web FE's `ReorderableList` / `useDragReorder`.
 *
 * Touch: press the grip and drag; the other rows slide out of the way once the
 * dragged row's leading edge reaches their midpoints, and letting go saves the
 * move once (`onMove(item, to)`). Screen readers: the grip carries "Move up" /
 * "Move down" actions, offered only where the move is allowed.
 *
 * A row never leaves its group — `groupOf(item)`, e.g. `task.done` for a
 * header's tasks (`utils/reorder.js`); no `groupOf` means no barrier. The
 * screen refetches after a move (no optimistic updates), so rows are held where they were
 * dropped until the list re-renders in its new order; the offsets are then
 * zeroed before paint. `onDragStateChange(true|false)` lets the screen stop its
 * ScrollView from scrolling while a row is dragged.
 *
 * `children(item, index, handle)` renders one row: spread `handle.gripProps`
 * on the grip (or pass the handle to `DragGrip`) and use `handle.lifted` to
 * style the row being dragged. `gripLabel(item)` names the grip for screen
 * readers ("Reorder <label>" by default). Used for a header's tasks and for
 * the headers themselves.
 *
 * `columns` lays the items out in two columns, each under the shorter one
 * (the Dream Board's pictures): `{ width, gap, sizeOf }`, where `width` is one
 * column's and `sizeOf(item)` an item's height before it is drawn. The dragged
 * item then follows the finger both ways, and the others move to where they
 * will sit once it is dropped.
 */
const noGroup = () => 0;

export default function ReorderableList({
  items,
  getId,
  groupOf = noGroup,
  getLabel,
  gripLabel,
  onMove,
  onDragStateChange,
  columns,
  children,
}) {
  const ids = items.map(getId);
  const groups = items.map(groupOf);
  const orderKey = ids.join("|") + "/" + groups.map(String).join("|");

  // id → row height, from onLayout. Only heights are kept: positions are
  // rebuilt from them at drag start (see `begin`), because onLayout is not
  // reliably re-fired when a row only *moves* (react-native-web reports size
  // changes only), so a stored `y` goes stale after the first reorder.
  const heights = useRef({});
  const offsets = useRef(new Map()); // id → Animated.ValueXY
  const responders = useRef([]); // index → PanResponder, created once
  const session = useRef(null);
  const saving = useRef(false);
  const [activeId, setActiveId] = useState(null);

  // Handlers outlive renders (a PanResponder keeps its gesture state), so they
  // read the current list through this ref.
  const latest = useRef(null);
  latest.current = { ids, groups, items, orderKey, onMove, onDragStateChange, getLabel, columns };

  const offsetFor = (id) => {
    if (!offsets.current.has(id)) offsets.current.set(id, new Animated.ValueXY({ x: 0, y: 0 }));
    return offsets.current.get(id);
  };

  // In columns the offsets stay on the JS side: the native driver keeps its own
  // copy, and puts it back when an item is mounted afresh in the other column.
  const useNativeDriver = !columns;

  const glide = (id, toValue, duration) =>
    Animated.timing(offsetFor(id), { toValue, duration, useNativeDriver }).start();

  const resetOffsets = (animated) => {
    for (const value of offsets.current.values()) {
      value.stopAnimation();
      if (animated) {
        Animated.spring(value, {
          toValue: { x: 0, y: 0 },
          speed: 24,
          bounciness: 0,
          useNativeDriver,
        }).start();
      } else {
        value.setValue({ x: 0, y: 0 });
      }
    }
  };

  // New order (or new rows) rendered: drop the held offsets before paint.
  useLayoutEffect(() => {
    if (!session.current) resetOffsets(false);
  }, [orderKey]);

  const commitMove = async (from, to) => {
    const { items: list, onMove: save, orderKey: keyBefore } = latest.current;
    saving.current = true;
    try {
      await save(list[from], to);
    } finally {
      saving.current = false;
      // A move that left the order as it was (a failed save) glides back;
      // the layout effect above handles the usual re-render.
      if (latest.current.orderKey === keyBefore) resetOffsets(true);
    }
  };

  const begin = (index) => {
    if (session.current) return; // one drag at a time
    const { ids: list, items: all, groups: groupList, columns: grid } = latest.current;
    const sizes = list.map((id) => heights.current[id]);
    if (sizes.some((h) => h == null)) return; // not laid out yet
    if (grid) {
      const estimates = all.map(grid.sizeOf);
      const home = masonry(estimates, sizes);
      const [lo, hi] = moveBounds(groupList, index);
      // For each place it may land: how far every item is from home
      const landings = [];
      for (let to = lo; to <= hi; to++) {
        landings.push({
          to,
          shifts: masonryAfterMove(estimates, sizes, index, to).map((slot, i) => ({
            x: (slot.column - home[i].column) * (grid.width + grid.gap),
            y: slot.top - home[i].top,
          })),
        });
      }
      session.current = {
        from: index,
        to: index,
        landings,
        landing: landings[index - lo],
      };
      setActiveId(list[index]);
      latest.current.onDragStateChange?.(true);
      return;
    }
    // Rows are stacked edge to edge in render order (each wrapper holds its
    // card's margin), so each top is the sum of the heights above it.
    let top = 0;
    const rows = sizes.map((height) => {
      const box = { top, height };
      top += height;
      return box;
    });
    session.current = { from: index, to: index, rows, shifts: list.map(() => 0) };
    setActiveId(list[index]);
    latest.current.onDragStateChange?.(true);
  };

  const dragInColumns = (s, dx, dy) => {
    const { ids: list } = latest.current;
    offsetFor(list[s.from]).setValue({ x: dx, y: dy });
    const distance = ({ shifts }) =>
      Math.hypot(shifts[s.from].x - dx, shifts[s.from].y - dy);
    const nearest = s.landings.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    if (nearest === s.landing) return;
    s.landing = nearest;
    s.to = nearest.to;
    list.forEach((id, i) => {
      if (i !== s.from) glide(id, nearest.shifts[i], 160);
    });
  };

  const drag = (dx, dy) => {
    const s = session.current;
    if (!s) return;
    if (s.landings) {
      dragInColumns(s, dx, dy);
      return;
    }
    const { ids: list, groups: groupList } = latest.current;
    const { rows, from } = s;
    const [lo, hi] = moveBounds(groupList, from);
    const min = rows[lo].top - rows[from].top;
    const max = rows[hi].top + rows[hi].height - (rows[from].top + rows[from].height);
    const clamped = Math.max(min, Math.min(max, dy));
    offsetFor(list[from]).setValue({ x: 0, y: clamped });

    const to = dropIndex(rows, groupList, from, clamped);
    if (to === s.to) return;
    s.to = to;
    list.forEach((id, i) => {
      if (i === from) return;
      const shift = rowShift(i, from, to, rowPitch(rows, from));
      if (shift === s.shifts[i]) return;
      s.shifts[i] = shift;
      glide(id, { x: 0, y: shift }, 160);
    });
  };

  const end = (commit) => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    setActiveId(null);
    latest.current.onDragStateChange?.(false);
    if (!commit || s.to === s.from) {
      resetOffsets(true);
      return;
    }
    // Settle the dragged row into its slot and hold it there until the save
    // and refetch re-render the list.
    glide(
      latest.current.ids[s.from],
      s.landings ? s.landing.shifts[s.from] : { x: 0, y: travel(s.rows, s.from, s.to) },
      120,
    );
    commitMove(s.from, s.to);
  };

  const responderFor = (index) => {
    if (!responders.current[index]) {
      responders.current[index] = PanResponder.create({
        onStartShouldSetPanResponder: () => !saving.current,
        onMoveShouldSetPanResponder: () => false,
        // Keep the gesture once it started: the ScrollView must not steal it.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => begin(index),
        onPanResponderMove: (_, g) => drag(g.dx, g.dy),
        onPanResponderRelease: () => end(true),
        onPanResponderTerminate: () => end(false),
      });
    }
    return responders.current[index];
  };

  /** Screen-reader move by one place, within the row's group. */
  const stepMove = (index, step) => {
    if (saving.current || session.current) return;
    const { groups: groupList, ids: list, getLabel: labelOf, items: rows } = latest.current;
    const to = index + step;
    if (clampMove(groupList, index, to) !== to) return;
    AccessibilityInfo.announceForAccessibility?.(
      `${labelOf(rows[index])} moved to position ${to + 1} of ${list.length}.`,
    );
    commitMove(index, to);
  };

  const handleFor = (index) => {
    const label = getLabel(items[index]);
    const [lo, hi] = moveBounds(groups, index);
    const actions = [
      ...(index > lo ? [{ name: "moveUp", label: columns ? "Move earlier" : "Move up" }] : []),
      ...(index < hi ? [{ name: "moveDown", label: columns ? "Move later" : "Move down" }] : []),
    ];
    return {
      lifted: activeId === ids[index],
      gripProps: {
        ...responderFor(index).panHandlers,
        accessible: true,
        accessibilityRole: "button",
        accessibilityLabel: gripLabel ? gripLabel(items[index]) : `Reorder ${label}`,
        accessibilityHint: columns ? "Drag to move it." : "Drag up or down to move it.",
        accessibilityActions: actions,
        onAccessibilityAction: (e) => {
          if (e.nativeEvent.actionName === "moveUp") stepMove(index, -1);
          if (e.nativeEvent.actionName === "moveDown") stepMove(index, 1);
        },
      },
    };
  };

  const renderItem = (item, index) => {
    const id = ids[index];
    return (
      <Animated.View
        key={id}
        testID={`reorder-row-${id}`}
        onLayout={(e) => {
          heights.current[id] = e.nativeEvent.layout.height;
        }}
        style={[
          { transform: offsetFor(id).getTranslateTransform() },
          activeId === id && styles.lifted,
        ]}
      >
        {children(item, index, handleFor(index))}
      </Animated.View>
    );
  };

  if (!columns) return <View>{items.map(renderItem)}</View>;

  const slots = masonry(items.map(columns.sizeOf));
  return (
    <View style={[styles.columns, { gap: columns.gap }]}>
      {[0, 1].map((column) => (
        <View
          key={column}
          // The dragged item's column goes over the other one
          style={[styles.column, slots[ids.indexOf(activeId)]?.column === column && styles.above]}
        >
          {items.map((item, i) => (slots[i].column === column ? renderItem(item, i) : null))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Above the rows it slides over (zIndex on iOS, elevation on Android)
  lifted: {
    zIndex: 2,
    ...shadows.raised,
  },
  columns: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  column: {
    flex: 1,
  },
  above: {
    zIndex: 1,
  },
});
