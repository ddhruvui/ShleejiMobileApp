import React, { useState, useRef, useEffect } from "react";
import { View, Text, Pressable, StyleSheet, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Sheet, SheetActions, Button, Chip, TextField, FieldLabel } from "./ui";
import { dateShortcuts, formatDateToISO, prettyDateKey } from "./EcdPicker";
import NotesField from "./NotesField";
import TaskSuggestBox from "./TaskSuggestBox";
import { colors, radii, spacing, type, HIT_TARGET, themed } from "../theme";
import { todayDateKey } from "../utils/ecd";

// Today's LOCAL date key — never `toISOString()`, which is the UTC date and
// lands on tomorrow in the evening west of UTC (mirrors the web FE's
// ProjectTaskModal, which defaults to `todayDateKey()`).
const todayInputVal = todayDateKey;

const DUE_MODES = [
  { value: "none", label: "None" },
  { value: "date", label: "Date" },
];

/**
 * Add/edit a project task: a name plus an optional one-time target date.
 * Mirrors the todo's AddTaskModal interaction, but project tasks only
 * support plain dates (no recurring ECD types) — a dated task is mirrored
 * into the todo under a header named after the project.
 */
export default function ProjectTaskModal({
  visible,
  projectName,
  task, // { name, notes, date } when editing; undefined when adding
  // Adding only: start from these values — "Copy task" prefills the copied
  // task's name, notes and date, ready to tweak and add as a new task
  initial,
  busy = false, // true while the parent's save is in flight — blocks a dup submit
  onConfirm,
  onCancel,
  // A failed save, shown inside the sheet (it stays open with the draft)
  error,
}) {
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [mode, setMode] = useState("none");
  const [dateVal, setDateVal] = useState(todayInputVal());
  const [showDatePicker, setShowDatePicker] = useState(false);
  // Counts openings: each one starts the AI box afresh
  const [opening, setOpening] = useState(0);
  const nameRef = useRef(null);

  useEffect(() => {
    if (visible) {
      const start = task ?? initial;
      setName(start ? start.name : "");
      setNotes(start && start.notes ? start.notes : "");
      setMode(start && start.date ? "date" : "none");
      setDateVal(start && start.date ? start.date : todayInputVal());
      setShowDatePicker(false);
      setOpening((n) => n + 1);
      setTimeout(() => nameRef.current?.focus(), 250);
    }
    // Reset only when the sheet opens: the parent builds `task` afresh on every
    // render, so depending on it would wipe the draft on any refresh behind it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Parsed component-wise (never `new Date("YYYY-MM-DD")`) to avoid a UTC shift
  const getDateForPicker = () => {
    if (dateVal && /^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
      const [y, m, d] = dateVal.split("-").map((n) => parseInt(n, 10));
      return new Date(y, m - 1, d);
    }
    return new Date();
  };

  const onDateChange = (event, selectedDate) => {
    if (Platform.OS === "android") {
      setShowDatePicker(false);
    }
    if (event.type === "set" && selectedDate) {
      setDateVal(formatDateToISO(selectedDate));
      if (Platform.OS === "ios") {
        setShowDatePicker(false);
      }
    } else if (event.type === "dismissed") {
      setShowDatePicker(false);
    }
  };

  function handleSubmit() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    onConfirm({
      name: trimmed,
      notes,
      date: mode === "date" ? dateVal : null,
    });
  }

  const shortcuts = dateShortcuts();
  const dateLabel = prettyDateKey(dateVal) || "Select Date";

  return (
    <Sheet
      visible={visible}
      onClose={onCancel}
      error={error}
      title={task ? "Edit task" : "Add task"}
      subtitle={projectName ? `in ${projectName}` : undefined}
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
            title={task ? "Save" : "Add task"}
            size="lg"
            onPress={handleSubmit}
            disabled={!name.trim()}
            loading={busy}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      {task ? null : (
        <TaskSuggestBox
          key={opening}
          headerName={projectName}
          current={{ name, notes }}
          onFill={(values) => {
            setName(values.name);
            setNotes(values.notes);
          }}
        />
      )}

      <TextField
        ref={nameRef}
        label="Task name"
        placeholder="Task name…"
        value={name}
        onChangeText={setName}
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
      />

      <View style={styles.due}>
        <FieldLabel>Due</FieldLabel>
        <View style={styles.chipRow}>
          {DUE_MODES.map((m) => (
            <Chip
              key={m.value}
              size="sm"
              label={m.label}
              selected={mode === m.value}
              onPress={() => setMode(m.value)}
              style={styles.chip}
            />
          ))}
        </View>

        {mode === "date" && (
          <View>
            <View style={styles.chipRow}>
              {shortcuts.map((s) => (
                <Chip
                  key={s.label}
                  size="sm"
                  label={s.label}
                  selected={dateVal === s.value}
                  onPress={() => setDateVal(s.value)}
                  style={styles.chip}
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
              <Ionicons
                name="calendar-outline"
                size={20}
                color={colors.primaryText}
              />
            </Pressable>
            {showDatePicker && (
              <DateTimePicker
                value={getDateForPicker()}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={onDateChange}
              />
            )}
            <View style={styles.hintRow}>
              <Ionicons
                name="arrow-redo-outline"
                size={14}
                color={colors.textSecondary}
              />
              <Text style={styles.hint}>
                Will appear in the todo under "{projectName}"
              </Text>
            </View>
          </View>
        )}
      </View>

      <NotesField
        placeholder="Add notes…"
        value={notes}
        onChangeText={setNotes}
        minHeight={88}
      />
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  due: {
    marginBottom: spacing.lg,
  },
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
    marginBottom: spacing.sm,
  },
  dateBtnPressed: {
    backgroundColor: colors.surfaceSunken,
  },
  dateText: {
    ...type.body,
    flex: 1,
  },
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.xs,
  },
  hint: {
    ...type.footnote,
    flex: 1,
  },
}));
