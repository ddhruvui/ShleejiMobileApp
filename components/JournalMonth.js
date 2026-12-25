import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as journalApi from "../api/journal";
import MonthCalendar, { DayDot } from "./MonthCalendar";
import { monthBounds } from "../utils/journal";
import { plural } from "../utils/sunrise";
import { colors, spacing, type, themed } from "../theme";

const BAR = 26;

/**
 * Every page of a month (mirrors web FE `JournalMonth`): a bar per day, longer
 * the more habits were kept; a day written without habits has a dot. `refresh`
 * changes when a page is saved. A failed read just drops the bars.
 */
export default function JournalMonth({ dateKey, todayKey, refresh, onPick }) {
  const [shown, setShown] = useState({ of: dateKey, month: dateKey.slice(0, 7) });
  // Turning to another day brings its month back into view
  if (shown.of !== dateKey) setShown({ of: dateKey, month: dateKey.slice(0, 7) });
  const { month } = shown;
  const [pages, setPages] = useState([]);

  useEffect(() => {
    const { from, to } = monthBounds(`${month}-01`);
    let cancelled = false;
    journalApi.getRange(from, to).then(
      (all) => {
        if (!cancelled) setPages(all);
      },
      () => {
        if (!cancelled) setPages([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [month, refresh]);

  const most = Math.max(1, ...pages.map((p) => p.habits.length));
  return (
    <View style={styles.wrap} testID="journal-month">
      <MonthCalendar
        month={month}
        today={todayKey}
        label="Journal pages"
        onMonth={(next) => setShown({ of: dateKey, month: next })}
        onPick={onPick}
        day={(key) => {
          const page = pages.find((p) => p.date === key);
          const kept = page?.habits.length ?? 0;
          return {
            picked: key === dateKey,
            note: page && (kept > 0 ? `${plural(kept, "habit")} kept` : "written"),
            mark:
              kept > 0 ? (
                <View style={[styles.bar, { width: Math.max(4, (kept / most) * BAR) }]} />
              ) : page ? (
                <DayDot />
              ) : null,
          };
        }}
      />
      <Text style={styles.note}>The longer the bar, the more habits you kept that day.</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: {
    marginTop: spacing.lg,
  },
  bar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  note: {
    ...type.footnote,
    marginTop: spacing.sm,
    marginHorizontal: spacing.xs,
  },
}));
