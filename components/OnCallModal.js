import React, { useState } from "react";
import { StyleSheet, View, Text, Pressable, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Sheet, SheetActions, Button, TextField, FieldLabel } from "./ui";
import {
  copyRange,
  dateKeyOf,
  daysBetween,
  endDateFor,
  endMinutes,
  extraDays,
  formatDuration,
  formatSpan,
  isOvernight,
  parseQuickAdd,
  rangeEndOf,
  shiftMinutes,
  startMinutes,
} from "../utils/oncall";
import { addDaysToDateKey, formatDateKey } from "../utils/ecd";
import { colors, radii, spacing, type as typography, HIT_TARGET } from "../theme";

/** "YYYY-MM-DD" → a local Date, parsed by component for timezone safety. */
function parseKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const MONO = Platform.OS === "ios" ? "Menlo" : "monospace";

/** "Fri, Dec 18" — the year only when it isn't this one. */
function shortDay(key) {
  const full = formatDateKey(key);
  return key.slice(0, 4) === dateKeyOf(new Date()).slice(0, 4)
    ? full.replace(/, \d{4}$/, "")
    : full;
}

/** What the quick-add field parsed, in words (web FE parity). */
function describeQuick(p) {
  const endDate = endDateFor(p.date, p.rangeEnd, p.start, p.end);
  const minutes = shiftMinutes({ date: p.date, endDate, start: p.start, end: p.end });
  if (p.rangeEnd > p.date) {
    return `${formatDateKey(p.date)} ${p.start} → ${formatDateKey(p.rangeEnd)} ${p.end} · ${formatSpan(minutes)} · ${p.type}`;
  }
  return `${formatDateKey(p.date)} · ${p.start} → ${p.end}${isOvernight({ start: p.start, end: p.end }) ? " (+1 day)" : ""} · ${formatDuration(minutes)} · ${p.type}`;
}

/**
 * Add or edit an on-call shift — a bottom sheet (mirrors the web FE's
 * OnCallModal).
 *
 * The quick-add field takes the shorthand the user already writes —
 * "11/16 9-22", with a trailing "s" for secondary — and fills the fields
 * below, which stay editable. Primary is the default type. Times are typed
 * rather than picked so "24:00" (until midnight) stays expressible.
 *
 * A shift may span days (mirrors the web FE): **Starts** and **Ends** each
 * open a date picker. A new start moves the whole shift (keeping its length
 * in days); a later end makes it one continuous multi-day shift, and
 * "12/18-12/21 18-9" says the same in the quick-add field. A one-day shift
 * whose end time is before its start runs overnight, as it always has.
 */
export default function OnCallModal({
  shift,
  // Adding a copy of this shift (mirrors the web FE): the sheet starts with
  // its times, type and note on the following day, ready for a new date.
  copyOf,
  onConfirm,
  onCancel,
  visible = true,
  error,
}) {
  const from = shift ?? copyOf;
  const [initialRange] = useState(() => {
    if (shift) return { date: shift.date, rangeEnd: rangeEndOf(shift) };
    if (copyOf) return copyRange(copyOf);
    const today = dateKeyOf(new Date());
    return { date: today, rangeEnd: today };
  });
  const [quick, setQuick] = useState("");
  const [date, setDate] = useState(initialRange.date);
  // The last day of the shift's date range (== date for a one-day shift).
  const [rangeEnd, setRangeEnd] = useState(initialRange.rangeEnd);
  const [start, setStart] = useState(from?.start ?? "09:00");
  const [end, setEnd] = useState(from?.end ?? "22:00");
  const [type, setType] = useState(from?.type ?? "primary");
  const [note, setNote] = useState(from?.note ?? "");
  // Which day the open date picker sets: "start", "end", or null (closed).
  const [picking, setPicking] = useState(null);
  const [formError, setFormError] = useState(null);

  const parsed = quick.trim() ? parseQuickAdd(quick, new Date()) : null;
  const timesValid = startMinutes(start) !== null && endMinutes(end) !== null;
  const endDate = endDateFor(date, rangeEnd, start, end);
  const minutes = timesValid ? shiftMinutes({ date, endDate, start, end }) : 0;
  const daysLater = extraDays({ date, endDate, start, end });

  function pickDay(which, day) {
    if (which === "start") {
      // Move the whole shift, keeping how many days it spans.
      setRangeEnd(addDaysToDateKey(day, daysBetween(date, rangeEnd)));
      setDate(day);
    } else if (day < date) {
      // An end before the start: a one-day shift on that day.
      setDate(day);
      setRangeEnd(day);
    } else {
      setRangeEnd(day);
    }
  }

  function handleQuickChange(value) {
    setQuick(value);
    const result = value.trim() ? parseQuickAdd(value, new Date()) : null;
    if (result) {
      setDate(result.date);
      setRangeEnd(result.rangeEnd);
      setStart(result.start);
      setEnd(result.end);
      setType(result.type);
      setFormError(null);
    }
  }

  function handleSubmit() {
    if (quick.trim() && !parsed) {
      setFormError("Use M/D start-end, like 11/16 9-22 (add s for secondary).");
      return;
    }
    if (!timesValid) {
      setFormError("Times must be HH:mm (end may be 24:00).");
      return;
    }
    if (minutes === 0) {
      setFormError("Start and end can't be the same.");
      return;
    }
    setFormError(null);
    onConfirm({ date, endDate, start, end, type, note: note.trim() });
  }

  const quickTyped = quick.trim() !== "";

  return (
    <Sheet
      visible={visible}
      onClose={onCancel}
      error={error}
      title={shift ? "Edit on-call shift" : "Add on-call shift"}
      subtitle={
        copyOf && !shift
          ? `Same hours as the ${formatDateKey(copyOf.date)} shift — pick the new date`
          : undefined
      }
      testID="oncall-sheet"
      footer={
        <SheetActions>
          <Button
            title="Cancel"
            variant="secondary"
            size="lg"
            onPress={onCancel}
            style={styles.cancel}
          />
          <Button
            title={shift ? "Save" : "Add"}
            size="lg"
            onPress={handleSubmit}
            style={styles.primary}
          />
        </SheetActions>
      }
    >
      <TextField
        label="Quick add"
        placeholder="11/16 9-22"
        value={quick}
        onChangeText={handleQuickChange}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Quick add on-call shift"
        inputStyle={styles.mono}
        helper={
          quickTyped && parsed
            ? describeQuick(parsed)
            : quickTyped
              ? undefined
              : // Empty: say what the field understands (web FE parity)
                "Month/day and hours fill the fields below — end with 's' for a secondary shift, or give two days (12/18-12/21 18-9) for several days."
        }
        error={
          quickTyped && !parsed
            ? "Use M/D start-end, like 11/16 9-22 or 11/12 22-6 (add s for secondary), or 12/18-12/21 18-9 for several days"
            : undefined
        }
      />

      <FieldLabel>Type</FieldLabel>
      <View style={styles.segmented} accessibilityRole="radiogroup">
        {["primary", "secondary"].map((t) => {
          const active = type === t;
          const label = t === "primary" ? "Primary" : "Secondary";
          return (
            <Pressable
              key={t}
              style={({ pressed }) => [
                styles.seg,
                pressed && !active && styles.segPressed,
                active && t === "primary" && styles.segPrimaryActive,
                active && t === "secondary" && styles.segSecondaryActive,
              ]}
              onPress={() => setType(t)}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: active }}
            >
              <Text
                style={[
                  styles.segText,
                  active && t === "primary" && styles.segPrimaryText,
                  active && t === "secondary" && styles.segSecondaryText,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.row}>
        {["start", "end"].map((which) => {
          const label = which === "start" ? "Starts" : "Ends";
          const shown =
            which === "start"
              ? shortDay(date)
              : rangeEnd === date
                ? "Same day"
                : shortDay(rangeEnd);
          return (
            <View key={which} style={styles.col}>
              <FieldLabel>{label}</FieldLabel>
              <Pressable
                onPress={() => setPicking(which)}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${
                  which === "end" && rangeEnd === date
                    ? "same day"
                    : formatDateKey(which === "start" ? date : rangeEnd)
                }`}
                accessibilityHint={
                  which === "start"
                    ? "Opens the date picker. Moves the whole shift."
                    : "Opens the date picker. A later day makes it a multi-day shift."
                }
                style={({ pressed }) => [styles.dateBtn, pressed && styles.dateBtnPressed]}
              >
                <Text style={styles.dateText} numberOfLines={1}>
                  {shown}
                </Text>
                <Ionicons name="calendar-outline" size={20} color={colors.primary} />
              </Pressable>
            </View>
          );
        })}
      </View>
      {picking && (
        <DateTimePicker
          testID="oncall-date-picker"
          value={parseKey(picking === "start" ? date : rangeEnd)}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(event, selected) => {
            const which = picking;
            setPicking(null);
            if (selected) pickDay(which, dateKeyOf(selected));
          }}
        />
      )}

      <View style={styles.row}>
        <TextField
          label="Start"
          value={start}
          onChangeText={setStart}
          placeholder="09:00"
          keyboardType="numbers-and-punctuation"
          inputStyle={styles.mono}
          style={styles.col}
        />
        <TextField
          label="End"
          value={end}
          onChangeText={setEnd}
          placeholder="22:00"
          keyboardType="numbers-and-punctuation"
          inputStyle={styles.mono}
          style={styles.col}
        />
      </View>

      <TextField
        label="Note"
        placeholder="Optional"
        value={note}
        onChangeText={setNote}
      />

      <View style={[styles.summary, minutes === 0 && styles.summaryError]}>
        <Ionicons
          name={minutes > 0 ? "time-outline" : "alert-circle"}
          size={18}
          color={minutes > 0 ? colors.textSecondary : colors.dangerText}
        />
        <Text style={[styles.summaryText, minutes === 0 && styles.summaryTextError]}>
          {minutes > 0
            ? `${formatSpan(minutes)}${
                daysLater === 1
                  ? " · ends next day"
                  : daysLater > 1
                    ? ` · ends ${shortDay(endDate)}`
                    : ""
              }`
            : "Start and end can't be the same."}
        </Text>
      </View>
      {formError && (
        <Text style={styles.error} accessibilityRole="alert">
          {formError}
        </Text>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  cancel: { flex: 1 },
  primary: { flex: 2 },
  mono: { fontFamily: MONO },
  segmented: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  seg: {
    flex: 1,
    minHeight: HIT_TARGET,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.surfaceMuted,
    backgroundColor: colors.surfaceMuted,
  },
  segPressed: {
    backgroundColor: colors.surfaceSunken,
  },
  /* Primary is solid red, secondary a dashed red outline — the same split the
     agenda and the on-call banner draw. */
  segPrimaryActive: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  segSecondaryActive: {
    backgroundColor: colors.dangerSoft,
    borderStyle: "dashed",
    borderColor: colors.danger,
  },
  segText: {
    ...typography.subhead,
    fontWeight: "600",
  },
  segPrimaryText: { color: colors.white },
  segSecondaryText: { color: colors.dangerText },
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
    ...typography.body,
    flex: 1,
  },
  row: { flexDirection: "row", gap: spacing.md },
  col: { flex: 1 },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    marginBottom: spacing.sm,
  },
  summaryError: {
    backgroundColor: colors.dangerSoft,
  },
  summaryText: {
    ...typography.callout,
    fontWeight: "600",
    flex: 1,
  },
  summaryTextError: {
    color: colors.dangerText,
  },
  error: {
    ...typography.footnote,
    color: colors.dangerText,
    marginBottom: spacing.sm,
  },
});
