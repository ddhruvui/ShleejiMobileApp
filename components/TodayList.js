import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Block, Button, Card, Checkbox, EmptyState } from "./ui";
import { colors, radii, spacing, type, themed } from "../theme";
import { TODAY_QUOTE } from "../utils/restart";
import { makeUpDayPhrase } from "../utils/goalSync";
import { isMilestone, liveStreak, nextTargetLabel, withSettling } from "../utils/progress";
import MakeUpTickModal from "./MakeUpTickModal";
import Pop from "./Pop";
import ReorderableList from "./ReorderableList";
import DragGrip from "./DragGrip";
import { targetPriority } from "../utils/reorder";

/** How long a ticked row stays put, checked, before it moves to "Done today". */
export const SETTLE_MS = 700;

/** "🔥 6": grey until today's tick, lit (and springing in) after it. */
function StreakCount({ count, label = count, lit = false, pop = false }) {
  const Wrap = pop ? Pop : View;
  return (
    <Wrap
      style={styles.streak}
      accessible
      accessibilityLabel={`Current streak ${label}`}
      testID={lit ? "today-streak-lit" : "today-streak"}
    >
      <Ionicons name="flame" size={17} color={lit ? colors.accent : colors.textDisabled} />
      <Text style={[styles.streakCount, lit && styles.streakCountLit]}>{label}</Text>
    </Wrap>
  );
}

/**
 * Today (mirrors web FE `TodayList`): one flat list of the open tasks due today
 * or overdue — no headers, dates, edit, delete or repeat info. A row is a grip,
 * a checkbox and the task name, plus a habit's streak, its next target and the
 * goal it is for; while its missed day can still be covered it says "Do it
 * twice today to save this streak" and the tick asks about that day first. The
 * day's progress is the sunrise above (`Sky`).
 *
 * A ticked row keeps its place for a moment, checked and with its new streak,
 * then moves to "Done today" (`done`, from `doneTodayTasks`), where only its
 * Undo button undoes it and a habit can take a detail or a count (`onDetail`).
 * When the last task is ticked the list becomes the "Day complete" card with
 * what every streak grew to, and leads on to Goals and the Journal.
 *
 * With `onMove`, a row's grip reorders it among **its own header's** tasks
 * (Today lists each header's tasks together): `onMove(task, priority)` saves
 * it as that header's task order. `onDragStateChange` stops the page's
 * scrolling while a row is dragged.
 *
 * `first` ({ name, when }) is what was picked last night to start with.
 */
export default function TodayList({
  tasks,
  done = [],
  today,
  tally = "",
  first = null,
  goalOf,
  smallerFor,
  detailFor,
  onDetail,
  isCounted,
  onAdd,
  onSeeBuilt,
  onCloseDay,
  onToggleDone,
  streakFor,
  onMove,
  onDragStateChange,
}) {
  const [asking, setAsking] = useState(null);
  // Rows ticked a moment ago, still shown where they were: { task, index }
  const [settling, setSettling] = useState([]);
  const timers = useRef([]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const rows = withSettling(tasks, settling);
  const settlingIds = new Set(settling.map((s) => s.task._id));
  const doneRows = done.filter((t) => !settlingIds.has(t._id));
  const complete = rows.length === 0 && doneRows.length > 0;

  const markDone = (task, ...answer) => {
    const index = rows.findIndex((t) => t._id === task._id);
    setSettling((prev) => [...prev, { task, index }]);
    timers.current.push(
      setTimeout(
        () => setSettling((prev) => prev.filter((s) => s.task._id !== task._id)),
        SETTLE_MS,
      ),
    );
    onToggleDone(task, ...answer);
  };

  const tick = (task) => {
    if (settlingIds.has(task._id)) return;
    const makeUp = streakFor?.(task)?.makeUp ?? null;
    if (makeUp) setAsking({ task, makeUp });
    else markDone(task);
  };

  const answer = (alsoMakeUp) => {
    if (!asking) return;
    const { task } = asking;
    setAsking(null);
    markDone(task, alsoMakeUp);
  };

  const quote = (
    <Text style={styles.quote} testID="today-quote">
      “{TODAY_QUOTE}”
    </Text>
  );

  const renderRow = (task, idx, reorder) => {
    const isTicked = settlingIds.has(task._id);
    const streak = streakFor?.(task);
    const makeUp = isTicked ? null : (streak?.makeUp ?? null);
    // While a miss can still be covered, the streak at stake is the one the
    // make-up brings back, not the archive's 0
    const count = makeUp
      ? makeUp.restores
      : streak
        ? liveStreak(streak, isTicked, today)
        : 0;
    return (
      <View
        key={task._id}
        style={[
          styles.row,
          onMove && styles.rowSortable,
          idx === 0 && styles.firstRow,
          reorder.lifted && styles.rowLifted,
        ]}
      >
        {onMove ? <DragGrip handle={reorder} testID={`today-grip-${task._id}`} /> : null}
        <Checkbox
          checked={isTicked}
          label={isTicked ? `"${task.name}" done` : `Mark "${task.name}" as done`}
          onPress={() => tick(task)}
          style={styles.checkbox}
        />
        <View style={styles.text}>
          <Text style={styles.name}>{task.name}</Text>
          {makeUp ? (
            <Text
              style={styles.rescue}
              accessibilityLabel={`You missed ${makeUpDayPhrase(makeUp.dueDate)}. Do it twice today to save this streak`}
            >
              Do it twice today to save this streak
            </Text>
          ) : streak ? (
            <Text style={styles.target}>
              {smallerFor?.(task)
                ? `${smallerFor(task)} is enough today`
                : nextTargetLabel(count)}
              {goalOf?.(task) ? ` · for ${goalOf(task)}` : ""}
            </Text>
          ) : null}
        </View>
        {streak && count > 0 ? (
          <StreakCount
            key={isTicked ? "lit" : "unlit"}
            count={count}
            lit={isTicked}
            pop={isTicked}
          />
        ) : null}
      </View>
    );
  };

  const renderDoneRow = (task) => {
    const streak = streakFor?.(task);
    const now = streak ? liveStreak(streak, true, today) : 0;
    const detail = streak ? (detailFor?.(task) ?? "") : "";
    const counted = isCounted?.(task) ?? false;
    const change = detail && !counted;
    return (
      <View key={task._id} style={styles.doneItem}>
        <View style={[styles.doneRow, streak && onDetail && styles.doneRowFull]}>
          <Ionicons name="checkmark" size={22} color={colors.primaryText} />
          <Text style={styles.doneName}>
            {task.name}
            {detail ? <Text style={styles.doneDetail}> · {detail}</Text> : null}
          </Text>
          {streak && isMilestone(now) ? <Text style={styles.milestone}>Milestone</Text> : null}
          {streak ? (
            <StreakCount
              count={now}
              label={!complete ? now : now === 1 ? "New start: 1" : `${now - 1} → ${now}`}
              lit
            />
          ) : null}
        </View>
        <View style={styles.doneActions}>
          {streak && onDetail ? (
            <Button
              title={change ? "Change" : counted ? "Add count" : "Add detail"}
              accessibilityLabel={`${change ? "Change detail" : counted ? "Add count" : "Add detail"} for ${task.name}`}
              variant="ghost"
              size="sm"
              onPress={() => onDetail(task)}
              style={styles.doneButton}
            />
          ) : null}
          <Button
            title="Undo"
            accessibilityLabel={`Undo "${task.name}"`}
            variant="ghost"
            size="sm"
            onPress={() => onToggleDone(task)}
            style={styles.doneButton}
          />
        </View>
      </View>
    );
  };

  const renderList = () => {
    if (tasks.length + done.length === 0) {
      return (
        <EmptyState
          compact
          icon="sunny-outline"
          title="Nothing due today."
          message="A free day. Your streaks and beads stay exactly where they are."
          actionLabel={onAdd ? "Add something" : undefined}
          onAction={onAdd}
        />
      );
    }
    if (complete) {
      return (
        <Card padded={false} style={styles.complete} testID="day-complete">
          <Text style={styles.completeTitle} accessibilityRole="header">
            The sun is up. Day complete.
          </Text>
          <Text style={styles.completeDetail}>
            {tally || "Here is what you finished today."}
          </Text>
          <View style={styles.completeRows}>{doneRows.map(renderDoneRow)}</View>
          <View style={styles.completeQuote}>{quote}</View>
          <View style={styles.next}>
            <Button title="See what it built" onPress={onSeeBuilt} style={styles.nextButton} />
            <Button
              title="Close the day"
              variant="secondary"
              onPress={onCloseDay}
              style={styles.nextButton}
            />
          </View>
        </Card>
      );
    }
    return (
      <>
        {first ? (
          <Text style={styles.first} testID="today-first">
            <Text style={styles.firstName}>Start with {first.name}.</Text>
            {first.when ? ` You said ${first.when.toLowerCase()}.` : ""}
          </Text>
        ) : null}
        <Block
          title="Still open"
          style={styles.block}
          right={
            onAdd ? (
              <Button
                title="Add"
                icon="add"
                variant="tonal"
                size="sm"
                accessibilityLabel="Add a task for today"
                onPress={onAdd}
              />
            ) : null
          }
        >
          <Card padded={false} style={styles.card} testID="today-list">
            <ReorderableList
              items={rows}
              getId={(task) => task._id}
              groupOf={(task) => task.headerId}
              getLabel={(task) => task.name}
              onDragStateChange={onDragStateChange}
              onMove={(task, to) =>
                onMove?.(
                  task,
                  targetPriority(
                    rows.map((t) => t.priority),
                    to,
                  ),
                )
              }
            >
              {renderRow}
            </ReorderableList>
          </Card>
        </Block>
        {doneRows.length > 0 && (
          <Block
            title={`Done today${tally ? `: ${tally}` : ""}`}
            style={styles.block}
            testID="today-done"
          >
            {doneRows.map(renderDoneRow)}
          </Block>
        )}
      </>
    );
  };

  return (
    <>
      {renderList()}
      {!complete && quote}
      {asking ? (
        <MakeUpTickModal
          visible
          taskName={asking.task.name}
          dayLabel={makeUpDayPhrase(asking.makeUp.dueDate)}
          restores={asking.makeUp.restores}
          onConfirm={() => answer(true)}
          onDecline={() => answer(false)}
          onCancel={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  // In line with the card's own text
  completeQuote: {
    paddingHorizontal: spacing.lg - spacing.xs,
  },
  quote: {
    ...type.hand,
    fontSize: 18,
    lineHeight: 26,
    color: colors.textSecondary,
    marginBottom: spacing.xl,
    marginHorizontal: spacing.xs,
  },
  first: {
    ...type.callout,
    fontWeight: "400",
    marginBottom: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.accentSoft,
    overflow: "hidden",
  },
  firstName: {
    fontWeight: "700",
  },
  block: {
    marginBottom: spacing.lg,
  },
  complete: {
    marginBottom: spacing.xl,
    paddingTop: spacing.lg,
    borderRadius: radii.lg,
  },
  completeTitle: {
    ...type.hand,
    fontSize: 26,
    lineHeight: 36,
    marginHorizontal: spacing.lg,
  },
  completeDetail: {
    ...type.subhead,
    marginHorizontal: spacing.lg,
  },
  completeRows: {
    marginVertical: spacing.md,
  },
  next: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    padding: spacing.lg,
    paddingTop: 0,
  },
  nextButton: {
    flexGrow: 1,
  },
  card: {
    overflow: "hidden",
    borderRadius: radii.lg,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingRight: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    backgroundColor: colors.surface,
  },
  firstRow: {
    borderTopWidth: 0,
  },
  // The grip takes the checkbox's left inset
  rowSortable: {
    paddingLeft: 0,
  },
  // The row being dragged, outlined in the brand colour
  rowLifted: {
    borderRadius: radii.md,
    borderTopColor: "transparent",
    borderWidth: 1.5,
    borderColor: colors.primaryText,
  },
  checkbox: {
    marginLeft: spacing.xs,
  },
  text: {
    flex: 1,
    gap: spacing.xxs,
  },
  name: {
    ...type.body,
    fontWeight: "500",
  },
  target: {
    ...type.footnote,
  },
  rescue: {
    ...type.footnote,
    fontWeight: "500",
    color: colors.accentText,
  },
  streak: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginLeft: spacing.sm,
  },
  streakCount: {
    ...type.callout,
    fontWeight: "600",
    color: colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  streakCountLit: {
    fontWeight: "700",
    color: colors.accentText,
  },
  doneItem: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  doneRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 46,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.lg,
  },
  // A habit's two buttons go on their own line: beside a streak they would
  // squeeze its name to a few letters (native does not wrap on its own here)
  doneRowFull: {
    flex: 0,
    flexBasis: "auto",
    width: "100%",
  },
  doneActions: {
    flexDirection: "row",
    marginRight: spacing.sm,
  },
  doneButton: {
    paddingHorizontal: spacing.sm,
  },
  doneDetail: {
    color: colors.textTertiary,
  },
  doneName: {
    ...type.callout,
    fontWeight: "400",
    flex: 1,
    color: colors.textSecondary,
  },
  milestone: {
    ...type.footnote,
    fontWeight: "600",
    color: colors.primaryText,
  },
}));
