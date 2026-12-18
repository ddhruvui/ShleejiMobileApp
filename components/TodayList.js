import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Badge, Card, Checkbox, EmptyState } from "./ui";
import { colors, radii, spacing, type } from "../theme";
import { TODAY_QUOTE } from "../utils/restart";
import { makeUpDayPhrase } from "../utils/goalSync";
import MakeUpTickModal from "./MakeUpTickModal";
import ReorderableList from "./ReorderableList";
import DragGrip from "./DragGrip";
import { targetPriority } from "../utils/reorder";

/**
 * Today (mirrors web FE `TodayList`): one flat list of the open tasks due
 * today or overdue — no headers, dates, edit, delete or repeat info.
 * A row is a grip, a checkbox and the task name; ticking it marks the task
 * done, and the refetch drops it from the list. Rows deliberately have no
 * tap/long-press body: there is nothing to edit here.
 *
 * With `onMove`, a row's grip reorders it among **its own header's** tasks
 * (Today lists each header's tasks together): `onMove(task, priority)` saves
 * it as that header's task order. `onDragStateChange` stops the screen's
 * ScrollView while a row is dragged.
 *
 * Above the list: the standing quote, every day, and — once the history has
 * been wiped with POST /restart — "Restarted from **<date>** · Day N" with
 * that day's encouragement (`restart` from `utils/restart.restartBanner`).
 */
export default function TodayList({
  tasks,
  onToggleDone,
  streakFor,
  restart = null,
  onMove,
  onDragStateChange,
}) {
  const [asking, setAsking] = useState(null);

  const tick = (task) => {
    const makeUp = streakFor?.(task)?.makeUp ?? null;
    if (makeUp) setAsking({ task, makeUp });
    else onToggleDone(task);
  };

  const answer = (alsoMakeUp) => {
    if (!asking) return;
    const { task } = asking;
    setAsking(null);
    onToggleDone(task, alsoMakeUp);
  };

  const makeUpDialog = asking ? (
    <MakeUpTickModal
      visible
      taskName={asking.task.name}
      dayLabel={makeUpDayPhrase(asking.makeUp.dueDate)}
      restores={asking.makeUp.restores}
      onConfirm={() => answer(true)}
      onDecline={() => answer(false)}
      onCancel={() => setAsking(null)}
    />
  ) : null;

  const intro = (
    <>
      <Text style={styles.quote} testID="today-quote">
        “{TODAY_QUOTE}”
      </Text>
      {restart && (
        <View
          style={styles.restart}
          testID="today-restart"
          accessibilityLabel="Fresh start"
        >
          <Text style={styles.restartDate}>
            Restarted from{" "}
            <Text style={styles.restartDateStrong}>{restart.dateLabel}</Text>
            <Text style={styles.restartDay}> · Day {restart.day}</Text>
          </Text>
          <Text style={styles.restartMessage}>{restart.message}</Text>
        </View>
      )}
    </>
  );

  if (tasks.length === 0) {
    return (
      <>
        {intro}
        <EmptyState
          compact
          icon="checkmark-done-outline"
          title="Nothing left for today."
          message="Tasks due today or overdue show up here."
        />
      </>
    );
  }

  return (
    <>
      {intro}
      <Card padded={false} style={styles.card} testID="today-list">
        <ReorderableList
          items={tasks}
          getId={(task) => task._id}
          groupOf={(task) => task.headerId}
          getLabel={(task) => task.name}
          onDragStateChange={onDragStateChange}
          onMove={(task, to) =>
            onMove?.(
              task,
              targetPriority(
                tasks.map((t) => t.priority),
                to,
              ),
            )
          }
        >
        {(task, idx, reorder) => {
          const streak = streakFor?.(task);
          const missed = streak?.makeUp
            ? makeUpDayPhrase(streak.makeUp.dueDate)
            : null;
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
              {onMove ? (
                <DragGrip handle={reorder} testID={`today-grip-${task._id}`} />
              ) : null}
              <Checkbox
                checked={false}
                label={`Mark "${task.name}" as done`}
                onPress={() => tick(task)}
                style={styles.checkbox}
              />
              <Text style={styles.name}>{task.name}</Text>
              {streak ? (
                <Badge
                  label={`🔥 ${streak.current}`}
                  tone="accent"
                  accessibilityLabel={`Current streak ${streak.current}`}
                  style={styles.tag}
                />
              ) : null}
              {missed ? (
                <Badge
                  label={`Missed ${missed}`}
                  icon="refresh"
                  tone="accent"
                  outline
                  accessibilityLabel={`Missed ${missed}: tick it to cover that day too`}
                  style={styles.tag}
                />
              ) : null}
            </View>
          );
        }}
        </ReorderableList>
      </Card>
      {makeUpDialog}
    </>
  );
}

const styles = StyleSheet.create({
  quote: {
    ...type.callout,
    fontStyle: "italic",
    fontWeight: "400",
    color: colors.textSecondary,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    paddingLeft: spacing.md,
    marginBottom: spacing.md,
  },
  restart: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    borderRadius: radii.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  restartDate: {
    ...type.callout,
    fontWeight: "400",
    color: colors.text,
  },
  restartDateStrong: {
    fontWeight: "700",
  },
  restartDay: {
    color: colors.textSecondary,
  },
  restartMessage: {
    ...type.subhead,
    color: colors.accentText,
    marginTop: spacing.xs,
  },
  card: {
    marginBottom: spacing.md,
    overflow: "hidden",
    borderRadius: radii.lg,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.xs,
    paddingRight: spacing.md,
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
    borderColor: colors.primary,
  },
  checkbox: {
    marginLeft: spacing.xs,
  },
  tag: {
    marginLeft: spacing.sm,
  },
  name: {
    flex: 1,
    ...type.callout,
    fontWeight: "500",
    lineHeight: 21,
    color: colors.text,
  },
});
