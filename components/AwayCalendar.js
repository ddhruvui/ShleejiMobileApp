import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import MonthCalendar, { DayDot } from "./MonthCalendar";
import { getEcdDateKey } from "../utils/ecd";
import { formatTime } from "../utils/oncall";
import { longDate, shiftOn, tripOn } from "../utils/planner";
import { plural } from "../utils/sunrise";
import { colors, radii, spacing, type, themed } from "../theme";

/**
 * Trips, on-call and what is due, on one month; a tapped day says what is on
 * it. Mirrors web FE `AwayCalendar`.
 */
export default function AwayCalendar({ vacations, shifts, headers, today }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState(today);

  const dueOn = (key) =>
    headers
      .flatMap((h) => h.tasks)
      .filter((t) => !t.done && t.ecd?.type === "date" && getEcdDateKey(t.ecd) === key);
  const trip = tripOn(vacations, picked);
  const shift = shiftOn(shifts, picked);
  const due = dueOn(picked);

  return (
    <View style={styles.wrap}>
      <MonthCalendar
        month={month}
        today={today}
        label="Trips, on-call and due tasks"
        onMonth={setMonth}
        onPick={setPicked}
        day={(key) => {
          const onTrip = tripOn(vacations, key);
          const onDuty = shiftOn(shifts, key);
          const tasks = dueOn(key).length;
          return {
            style: [onTrip && styles.trip, onDuty && styles.duty],
            picked: key === picked,
            note: [
              onTrip && "on a trip",
              onDuty && "on call",
              tasks > 0 && `${plural(tasks, "thing")} due`,
            ]
              .filter(Boolean)
              .join(", "),
            mark: tasks > 0 ? <DayDot /> : null,
          };
        }}
      />
      <View style={styles.key} accessibilityLabel="What the colours mean">
        <Key mark={<View style={[styles.swatch, styles.trip]} />} label="Trip" />
        <Key mark={<View style={[styles.swatch, styles.duty]} />} label="On call" />
        <Key mark={<DayDot />} label="Things due" />
      </View>
      <View style={styles.day} accessibilityLiveRegion="polite" testID="away-day">
        <Text style={type.callout}>{longDate(picked)}</Text>
        {trip ? <Text style={styles.line}>{`Trip${trip.note ? `: ${trip.note}` : ""}`}</Text> : null}
        {shift ? (
          <Text style={styles.line}>
            {`On call, ${formatTime(shift.start)} to ${formatTime(shift.end)}`}
          </Text>
        ) : null}
        {due.map((t) => (
          <Text key={t._id} style={styles.line}>{`Due: ${t.name}`}</Text>
        ))}
        {!trip && !shift && due.length === 0 ? (
          <Text style={styles.line}>Nothing on this day.</Text>
        ) : null}
      </View>
    </View>
  );
}

const Key = ({ mark, label }) => (
  <View style={styles.keyItem}>
    {mark}
    <Text style={type.footnote}>{label}</Text>
  </View>
);

const styles = themed(() => StyleSheet.create({
  wrap: {
    marginBottom: spacing.xxl,
  },
  trip: {
    backgroundColor: colors.trip,
  },
  duty: {
    backgroundColor: colors.duty,
  },
  key: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.lg,
    marginVertical: spacing.md,
    marginHorizontal: spacing.xs,
  },
  keyItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  swatch: {
    width: 16,
    height: 16,
    borderRadius: radii.xs,
  },
  day: {
    marginHorizontal: spacing.xs,
  },
  line: {
    ...type.subhead,
  },
}));
