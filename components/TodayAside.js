import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Pop from "./Pop";
import { Block, Card } from "./ui";
import { colors, radii, spacing, type, themed } from "../theme";

/** "Habits this week": Monday to Sunday, each full, part-kept or still to come. */
function WeekStrip({ week }) {
  return (
    <Block title="Habits this week" testID="today-week">
      <Card style={styles.week}>
        {week.map((day) => {
          const Mark = day.state === "full" ? Pop : View;
          return (
            <View key={day.key} style={styles.weekDay} accessible accessibilityLabel={day.label}>
              <Mark key={day.state} style={[styles.mark, styles[`mark_${day.state}`]]}>
                {day.state === "full" ? (
                  <Ionicons name="checkmark" size={16} color={colors.onSun} />
                ) : day.state === "part" ? (
                  <Text style={styles.markCount}>{day.done}</Text>
                ) : day.state === "empty" ? (
                  <View style={styles.emptyDot} />
                ) : null}
              </Mark>
              <Text style={styles.weekLetter}>{day.letter}</Text>
            </View>
          );
        })}
      </Card>
    </Block>
  );
}

/**
 * Under Today's list (mirrors web FE `TodayAside`): an affirmation, what is
 * coming up, the week so far, and the fresh start if there was one.
 * `onOpen(page)` follows a "Coming up" row to where it can be handled.
 */
export default function TodayAside({ affirmations, upcoming, onOpen, week, restart }) {
  // A different line each day, then the next one with every tap
  const [turn, setTurn] = useState(() => new Date().getDate());
  const line = affirmations[turn % Math.max(1, affirmations.length)];
  return (
    <>
      {line ? (
        <Pressable
          onPress={() => setTurn((n) => n + 1)}
          accessibilityRole="button"
          accessibilityLabel={line.name}
          accessibilityHint={affirmations.length > 1 ? "Shows another" : undefined}
          style={({ pressed }) => [styles.affirmation, pressed && styles.pressed]}
          testID="today-affirmation"
        >
          <Text style={type.hand}>{line.name}</Text>
          {affirmations.length > 1 ? (
            <Text style={styles.another}>Tap for another</Text>
          ) : null}
        </Pressable>
      ) : null}

      {upcoming.length > 0 ? (
        <Block title="Coming up" testID="today-upcoming">
          <Card padded={false} style={styles.list}>
            {upcoming.map((item, i) => (
              <Pressable
                key={item.key}
                onPress={() => onOpen(item.page)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.row,
                  i > 0 && styles.rowDivider,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.rowText}>
                  <Text style={type.callout}>{item.name}</Text>
                  <Text style={type.footnote}>{item.detail}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
              </Pressable>
            ))}
          </Card>
        </Block>
      ) : null}

      {week ? <WeekStrip week={week} /> : null}

      {restart ? (
        <View style={styles.restart} testID="today-restart" accessibilityLabel="Fresh start">
          <Text style={type.subhead}>
            Restarted from <Text style={styles.strong}>{restart.dateLabel}</Text> · Day{" "}
            {restart.day}
          </Text>
          <Text style={styles.restartMessage}>{restart.message}</Text>
          <Text style={type.subhead}>
            Your beads, counts and journal are all still here.
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  affirmation: {
    marginBottom: spacing.xxl,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
  },
  another: {
    ...type.footnote,
    marginTop: spacing.xs,
  },
  pressed: {
    opacity: 0.8,
  },
  list: {
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  rowText: {
    flex: 1,
  },
  week: {
    flexDirection: "row",
    paddingHorizontal: spacing.sm,
  },
  weekDay: {
    flex: 1,
    alignItems: "center",
    gap: spacing.xs,
  },
  weekLetter: {
    ...type.caption,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  mark_full: {
    backgroundColor: colors.accent,
  },
  mark_part: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
  // No habit was counted that day: a plain dot, neither kept nor missed
  mark_empty: {},
  mark_future: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
  },
  emptyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
  },
  markCount: {
    ...type.caption,
    color: colors.text,
  },
  restart: {
    marginBottom: spacing.lg,
    marginHorizontal: spacing.xs,
    gap: spacing.xxs,
  },
  strong: {
    fontWeight: "700",
    color: colors.text,
  },
  restartMessage: {
    ...type.subhead,
    color: colors.accentText,
  },
}));
