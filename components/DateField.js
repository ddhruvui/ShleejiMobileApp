import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { FieldLabel } from "./ui";
import { prettyDateKey } from "./EcdPicker";
import { formatTime } from "../utils/oncall";
import { dateFromKey, journalDateKey } from "../utils/journal";
import { HIT_TARGET, colors, radii, spacing, type, themed } from "../theme";

/** A button showing the value, which opens the phone's own picker. */
function PickerField({ icon, text, name, mode, value, onPick, max, disabled, style }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${text}`}
        accessibilityHint="Opens the picker"
        accessibilityState={{ disabled: !!disabled }}
        style={({ pressed }) => [
          styles.box,
          pressed && styles.pressed,
          disabled && styles.disabled,
          style,
        ]}
      >
        <Ionicons name={icon} size={18} color={colors.textSecondary} />
        <Text style={styles.text}>{text}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={value}
          mode={mode}
          maximumDate={max}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(_event, picked) => {
            setOpen(false);
            if (picked) onPick(picked);
          }}
        />
      ) : null}
    </>
  );
}

/** A labelled day, "YYYY-MM-DD" in and out. */
export default function DateField({ label, value, onChange, max }) {
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <PickerField
        icon="calendar-outline"
        text={prettyDateKey(value)}
        name={label}
        mode="date"
        value={dateFromKey(value)}
        max={max ? dateFromKey(max) : undefined}
        onPick={(date) => onChange(journalDateKey(date))}
      />
    </View>
  );
}

/** A time of day, "HH:MM" in and out. */
export function TimeField({ label, value, onChange, disabled }) {
  const [h, m] = value.split(":").map(Number);
  const two = (n) => String(n).padStart(2, "0");
  return (
    <PickerField
      icon="time-outline"
      text={formatTime(value)}
      name={label}
      mode="time"
      value={new Date(2000, 0, 1, h, m)}
      disabled={disabled}
      onPick={(date) => onChange(`${two(date.getHours())}:${two(date.getMinutes())}`)}
      style={styles.time}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  field: {
    marginBottom: spacing.lg,
  },
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
  },
  time: {
    minHeight: HIT_TARGET,
    paddingHorizontal: spacing.md,
  },
  pressed: {
    backgroundColor: colors.surfaceSunken,
  },
  disabled: {
    opacity: 0.5,
  },
  text: {
    ...type.callout,
    fontVariant: ["tabular-nums"],
  },
}));
