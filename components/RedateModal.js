import React, { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Sheet, SheetActions, Button, Chip, FieldLabel } from "./ui";
import { formatDateToISO, prettyDateKey } from "./EcdPicker";
import { colors, radii, spacing, type, HIT_TARGET, themed } from "../theme";

/**
 * Re-date one task out of a vacation (mirrors the web FE's VacationPanel
 * "Move \"<task>\"" dialog): any day can be picked, defaulting to the first
 * day back. The parent sends the move with `vacationMove: true`, so it is
 * never counted as procrastination.
 */
export default function RedateModal({
  visible,
  taskName,
  defaultDate, // "YYYY-MM-DD" — the day after the vacation ends
  busy = false,
  error,
  onConfirm,
  onCancel,
}) {
  const [dateVal, setDateVal] = useState(defaultDate || "");
  const [showPicker, setShowPicker] = useState(false);

  useEffect(() => {
    if (visible) {
      setDateVal(defaultDate || "");
      setShowPicker(false);
    }
  }, [visible, defaultDate]);

  // Parsed component-wise (never `new Date("YYYY-MM-DD")`) to avoid a UTC shift
  const pickerDate = () => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
      const [y, m, d] = dateVal.split("-").map((n) => parseInt(n, 10));
      return new Date(y, m - 1, d);
    }
    return new Date();
  };

  const onDateChange = (event, selected) => {
    if (Platform.OS === "android") setShowPicker(false);
    if (event.type === "set" && selected) {
      setDateVal(formatDateToISO(selected));
      if (Platform.OS === "ios") setShowPicker(false);
    } else if (event.type === "dismissed") {
      setShowPicker(false);
    }
  };

  const dateLabel = prettyDateKey(dateVal) || "Select Date";

  return (
    <Sheet
      visible={visible}
      onClose={onCancel}
      error={error}
      title={taskName ? `Move "${taskName}"` : "Move task"}
      subtitle="This move won't be counted as procrastination — you're away."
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
            title="Move task"
            size="lg"
            onPress={() => !busy && dateVal && onConfirm(dateVal)}
            disabled={!dateVal}
            loading={busy}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      <FieldLabel>New date</FieldLabel>
      {defaultDate ? (
        <View style={styles.chipRow}>
          <Chip
            size="sm"
            label="First day back"
            selected={dateVal === defaultDate}
            onPress={() => setDateVal(defaultDate)}
            style={styles.chip}
          />
        </View>
      ) : null}
      <Pressable
        onPress={() => setShowPicker(true)}
        accessibilityRole="button"
        accessibilityLabel={`Pick date, ${dateLabel}`}
        style={({ pressed }) => [styles.dateBtn, pressed && styles.dateBtnPressed]}
      >
        <Text style={styles.dateText}>{dateLabel}</Text>
        <Ionicons name="calendar-outline" size={20} color={colors.primaryText} />
      </Pressable>
      {showPicker && (
        <DateTimePicker
          value={pickerDate()}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={onDateChange}
        />
      )}
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm - 2,
    marginBottom: spacing.sm,
  },
  chip: {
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
}));
