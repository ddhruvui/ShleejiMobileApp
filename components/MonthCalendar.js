import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Card, IconButton } from "./ui";
import { longDate, monthGrid, monthTitle, shiftMonth } from "../utils/planner";
import { HIT_TARGET, colors, radii, spacing, type, themed } from "../theme";

/**
 * One month, Monday first (mirrors web FE `MonthCalendar`). What each day
 * shows is up to the page: `day(key)` returns
 * { style?, picked?, note?, mark? } — `note` is added to the date for screen
 * readers, `mark` is drawn under the number.
 */
export default function MonthCalendar({ month, today, label, day, onMonth, onPick, style }) {
  const cells = monthGrid(month);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  return (
    <Card style={[styles.card, style]} testID="month-calendar">
      <View style={styles.head}>
        <IconButton
          icon="chevron-back"
          label="Previous month"
          onPress={() => onMonth(shiftMonth(month, -1))}
        />
        <Text
          style={styles.name}
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${label}, ${monthTitle(month)}`}
        >
          {monthTitle(month)}
        </Text>
        <IconButton
          icon="chevron-forward"
          label="Next month"
          onPress={() => onMonth(shiftMonth(month, 1))}
        />
      </View>
      <View
        style={styles.week}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((cell, i) => {
            if (!cell) return <View key={i} style={styles.day} />;
            const view = day(cell.key);
            return (
              <Pressable
                key={cell.key}
                onPress={() => onPick(cell.key)}
                accessibilityRole="button"
                accessibilityLabel={`${longDate(cell.key)}${view.note ? `, ${view.note}` : ""}`}
                accessibilityState={{ selected: !!view.picked }}
                style={({ pressed }) => [
                  styles.day,
                  view.style,
                  view.picked && styles.picked,
                  cell.key === today && styles.today,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.number}>{cell.day}</Text>
                <View style={styles.mark}>{view.mark}</View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

/** The dot under a day that has something on it. */
export const DayDot = () => <View style={styles.dot} />;

const styles = themed(() => StyleSheet.create({
  card: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  name: {
    ...type.headline,
  },
  week: {
    flexDirection: "row",
    gap: 2,
    marginBottom: 2,
  },
  weekday: {
    ...type.caption,
    flex: 1,
    textAlign: "center",
    paddingVertical: spacing.xs,
  },
  day: {
    flex: 1,
    minHeight: HIT_TARGET,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: "transparent",
  },
  today: {
    borderColor: colors.primaryText,
  },
  picked: {
    borderColor: colors.accent,
  },
  pressed: {
    opacity: 0.6,
  },
  number: {
    ...type.callout,
    fontVariant: ["tabular-nums"],
  },
  mark: {
    height: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primaryText,
  },
}));
