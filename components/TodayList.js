import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Card, Checkbox, EmptyState } from "./ui";
import { colors, radii, spacing, type } from "../theme";

/**
 * Today (mirrors web FE `TodayList`): one flat list of the open tasks due
 * today or overdue — no headers, dates, edit, delete, move or repeat info.
 * A row is a checkbox and the task name; ticking it marks the task done, and
 * the refetch drops it from the list. Rows deliberately have no tap/long-press
 * body: there is nothing to edit here.
 */
export default function TodayList({ tasks, onToggleDone }) {
  if (tasks.length === 0) {
    return (
      <EmptyState
        compact
        icon="checkmark-done-outline"
        title="Nothing left for today."
        message="Tasks due today or overdue show up here."
      />
    );
  }

  return (
    <Card padded={false} style={styles.card} testID="today-list">
      {tasks.map((task, idx) => (
        <View key={task._id} style={[styles.row, idx === 0 && styles.firstRow]}>
          <Checkbox
            checked={false}
            label={`Mark "${task.name}" done`}
            onPress={() => onToggleDone(task)}
            style={styles.checkbox}
          />
          <Text style={styles.name}>{task.name}</Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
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
  checkbox: {
    marginLeft: spacing.xs,
  },
  name: {
    flex: 1,
    ...type.callout,
    fontWeight: "500",
    lineHeight: 21,
    color: colors.text,
  },
});
