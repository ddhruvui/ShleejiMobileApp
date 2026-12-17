import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as journalApi from "../api/journal";
import { IconButton, Sheet } from "./ui";
import { dateFromKey, journalDateKey, monthBounds } from "../utils/journal";
import { colors, radii, spacing, type } from "../theme";

const WEEKDAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * "Pick a page" — a month of journal pages in a bottom sheet (mirrors the web
 * FE's JournalCalendar): Monday-first grid, previous/next month, the page
 * being shown filled, today ringed, and a dot under every day that has
 * something written (GET /journal?from&to for the month shown; a failure
 * just drops the dots). Picking a day closes the sheet and turns to it.
 */
export default function JournalCalendar({ visible, dateKey, todayKey, onPick, onClose }) {
  const [month, setMonth] = useState(() => monthBounds(dateKey).from);
  const [written, setWritten] = useState(() => new Set());

  // Each opening starts on the month of the page being shown.
  useEffect(() => {
    if (visible) setMonth(monthBounds(dateKey).from);
  }, [visible, dateKey]);

  useEffect(() => {
    if (!visible) return undefined;
    const { from, to } = monthBounds(month);
    let cancelled = false;
    setWritten(new Set());
    journalApi.getRange(from, to).then(
      (pages) => {
        if (!cancelled) setWritten(new Set(pages.map((p) => p.date)));
      },
      () => {
        if (!cancelled) setWritten(new Set());
      },
    );
    return () => {
      cancelled = true;
    };
  }, [visible, month]);

  const first = dateFromKey(month);
  const year = first.getFullYear();
  const monthIndex = first.getMonth();
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const shiftMonth = (n) => setMonth(journalDateKey(new Date(year, monthIndex + n, 1)));
  const monthLabel = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const cells = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => journalDateKey(new Date(year, monthIndex, i + 1))),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const renderDay = (key, i) => {
    if (!key) return <View key={`pad${i}`} style={styles.cell} />;
    const isCurrent = key === dateKey;
    const isToday = key === todayKey;
    const hasWriting = written.has(key);
    const label = dateFromKey(key).toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    return (
      <Pressable
        key={key}
        onPress={() => onPick(key)}
        accessibilityRole="button"
        accessibilityLabel={`${label}${hasWriting ? ", written" : ""}`}
        accessibilityState={{ selected: isCurrent }}
        style={({ pressed }) => [styles.cell, pressed && !isCurrent && styles.cellPressed]}
      >
        <View
          style={[
            styles.day,
            isToday && styles.dayToday,
            isCurrent && styles.dayCurrent,
          ]}
        >
          <Text style={[styles.dayText, isCurrent && styles.dayTextCurrent]}>
            {dateFromKey(key).getDate()}
          </Text>
        </View>
        <View style={[styles.dot, hasWriting && styles.dotWritten]} />
      </Pressable>
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Pick a page" testID="journal-calendar">
      <View style={styles.head}>
        <IconButton icon="chevron-back" label="Previous month" onPress={() => shiftMonth(-1)} />
        <Text style={styles.month} accessibilityRole="header">
          {monthLabel}
        </Text>
        <IconButton icon="chevron-forward" label="Next month" onPress={() => shiftMonth(1)} />
      </View>
      <View style={styles.row} accessible={false} importantForAccessibility="no-hide-descendants">
        {WEEKDAY_INITIALS.map((d, i) => (
          <Text key={i} style={[styles.cell, styles.dow]}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.row}>
          {week.map((key, i) => renderDay(key, w * 7 + i))}
        </View>
      ))}
      <Text style={styles.legend}>A dot marks a page you wrote on.</Text>
    </Sheet>
  );
}

const DAY = 36;

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  month: { ...type.headline, color: colors.text },
  row: { flexDirection: "row" },
  cell: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
  },
  cellPressed: { backgroundColor: colors.surfaceMuted },
  dow: { ...type.caption, color: colors.textTertiary, minHeight: 24, textAlign: "center" },
  day: {
    width: DAY,
    height: DAY,
    borderRadius: DAY / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dayToday: { borderWidth: 1.5, borderColor: colors.primary },
  dayCurrent: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayText: { ...type.body, color: colors.text },
  dayTextCurrent: { color: colors.onPrimary, fontWeight: "600" },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2 },
  dotWritten: { backgroundColor: colors.primary },
  legend: { ...type.footnote, color: colors.textSecondary, marginTop: spacing.sm },
});
