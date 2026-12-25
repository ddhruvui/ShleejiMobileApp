import React, { useState, useEffect } from "react";
import { View, Text, Pressable, StyleSheet, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  Sheet,
  SheetActions,
  Button,
  Chip,
  FieldLabel,
} from "./ui";
import { formatDateToISO, prettyDateKey } from "./EcdPicker";
import { addDaysToDateKey, formatDateKey } from "../utils/ecd";
import { colors, radii, spacing, type, HIT_TARGET, themed } from "../theme";

/** Quick date picks: today, tomorrow and the next Saturday that is not
 * already one of those two. Mirrors the web FE's ScheduleEventModal. */
function dateShortcuts() {
  const today = formatDateToISO(new Date());
  const weekday = new Date().getDay();
  let toSaturday = (6 - weekday + 7) % 7;
  if (toSaturday < 2) toSaturday += 7;
  return [
    { label: "Today", key: today },
    { label: "Tomorrow", key: addDaysToDateKey(today, 1) },
    { label: "Saturday", key: addDaysToDateKey(today, toSaturday) },
  ];
}

/** "Mon, Nov 9, 2026" → "Nov 9" for the shortcut chips. */
function shortDate(key) {
  return formatDateKey(key).replace(/, \d{4}$/, "").replace(/^\w+, /, "");
}

/** "YYYY-MM-DD" → local Date, parsed component-wise (never via the Date
 * string parser, which can shift the day across timezones). */
function dateKeyToDate(key) {
  const [y, m, d] = key.split("-").map((n) => parseInt(n, 10));
  return new Date(y, m - 1, d);
}

export default function ScheduleEventModal({
  visible,
  event,
  tasks = [], // the tasks ticked in the Events list, in the event's order —
  // the sheet only asks for the date
  onConfirm,
  onCancel,
  // A failed save, shown inside the sheet (it stays open with the draft)
  error,
}) {
  const [date, setDate] = useState(formatDateToISO(new Date()));
  const [showDatePicker, setShowDatePicker] = useState(false);

  useEffect(() => {
    if (visible) {
      setDate(formatDateToISO(new Date()));
      setShowDatePicker(false);
    }
  }, [visible]);

  if (!event) return null;

  const onDateChange = (e, selectedDate) => {
    if (Platform.OS === "android") {
      setShowDatePicker(false);
    }
    if (e.type === "set" && selectedDate) {
      setDate(formatDateToISO(selectedDate));
      if (Platform.OS === "ios") {
        setShowDatePicker(false);
      }
    } else if (e.type === "dismissed") {
      setShowDatePicker(false);
    }
  };

  function handleConfirm() {
    if (tasks.length === 0) return;
    // The ticked tasks keep the template's order — the parent creates them
    // one at a time in exactly this order.
    onConfirm({ date, tasks });
  }

  const dateLabel = prettyDateKey(date) || "Select date";

  return (
    <Sheet
      visible={visible}
      onClose={onCancel}
      error={error}
      title="Add to todo"
      subtitle={event.name}
      footer={
        <SheetActions>
          <Button
            title="Cancel"
            variant="secondary"
            size="lg"
            onPress={onCancel}
            style={{ flex: 1 }}
          />
          <Button
            title={`Add ${tasks.length} task${tasks.length === 1 ? "" : "s"}`}
            size="lg"
            onPress={handleConfirm}
            disabled={tasks.length === 0}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      {/* Date */}
      <FieldLabel>Date</FieldLabel>
      <View style={styles.shortcutRow}>
        {dateShortcuts().map((s) => (
          <Chip
            key={s.label}
            size="sm"
            label={`${s.label} · ${shortDate(s.key)}`}
            accessibilityLabel={`${s.label}, ${shortDate(s.key)}`}
            selected={s.key === date}
            onPress={() => {
              setDate(s.key);
              setShowDatePicker(false);
            }}
            style={styles.shortcut}
          />
        ))}
      </View>
      <Pressable
        onPress={() => setShowDatePicker(true)}
        accessibilityRole="button"
        accessibilityLabel={`Pick date, ${dateLabel}`}
        style={({ pressed }) => [
          styles.dateBtn,
          pressed && styles.dateBtnPressed,
        ]}
      >
        <Text style={styles.dateText}>{dateLabel}</Text>
        <Ionicons name="calendar-outline" size={20} color={colors.primaryText} />
      </Pressable>
      {showDatePicker && (
        <DateTimePicker
          value={dateKeyToDate(date)}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={onDateChange}
        />
      )}

      {/* Task checklist */}
      {/* What's being added, as one quiet line — picked in the list */}
      <Text style={styles.summary} numberOfLines={2}>
        {tasks.join(" · ")}
      </Text>
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  shortcutRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm - 2,
    marginBottom: spacing.sm,
  },
  shortcut: {
    minHeight: HIT_TARGET,
  },
  dateBtn: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 48,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    backgroundColor: colors.surfaceMuted,
    marginBottom: spacing.lg,
  },
  dateBtnPressed: {
    backgroundColor: colors.surfaceSunken,
  },
  dateText: {
    ...type.body,
    flex: 1,
  },
  summary: {
    ...type.footnote,
    marginBottom: spacing.sm,
  },
}));
