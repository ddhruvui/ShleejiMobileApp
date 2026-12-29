import React, { useState, useRef, useEffect } from "react";
import { Text, View, StyleSheet } from "react-native";
import EcdPicker, { formatDateToISO } from "./EcdPicker";
import NotesField from "./NotesField";
import TaskSuggestBox from "./TaskSuggestBox";
import { Sheet, SheetActions, Button, Choices, FieldLabel, TextField } from "./ui";
import { buildEcdFromInputs } from "../utils/ecd";
import { colors, spacing, type, themed } from "../theme";

function todayInputVal() {
  // Local calendar date — toISOString() is UTC and reads as tomorrow in the evening
  return formatDateToISO(new Date());
}

function todayDMY() {
  const d = new Date();
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

// The due picker's starting state: the copied task's ECD, else the defaults.
function initialEcdState(ecd) {
  const state = {
    mode: "none",
    dateVal: todayInputVal(),
    dowVal: ["Mon"],
    domVal: [1],
    yearVal: todayDMY(),
  };
  if (!ecd) return state;
  switch (ecd.type) {
    case "date":
      return { ...state, mode: "date", dateVal: ecd.value };
    case "day_of_week":
      return { ...state, mode: "week", dowVal: [...ecd.value] };
    case "day_of_month":
      return { ...state, mode: "month", domVal: [...ecd.value] };
    case "day_of_year":
      return { ...state, mode: "year", yearVal: ecd.value };
    default:
      return state;
  }
}

export default function AddTaskModal({
  visible,
  headerName,
  // Opened away from a header (Today): the headers to choose from, as
  // { headers, value, onChange(headerId) }. Choosing keeps what was typed.
  choice,
  // { name, notes, ecd } to start from — set by a task's "Copy task" action.
  // The sheet still creates a brand-new task.
  initial,
  onConfirm,
  onCancel,
  // A failed save, shown inside the sheet (it stays open with the draft)
  error,
}) {
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [mode, setMode] = useState("none");
  const [dateVal, setDateVal] = useState(todayInputVal);
  const [dowVal, setDowVal] = useState(["Mon"]);
  const [domVal, setDomVal] = useState([1]);
  const [yearVal, setYearVal] = useState(todayDMY());
  const [formError, setFormError] = useState(null);
  // Counts openings: each one starts the AI box afresh
  const [opening, setOpening] = useState(0);
  const nameRef = useRef(null);

  useEffect(() => {
    if (visible) {
      const start = initialEcdState(initial?.ecd);
      setName(initial?.name || "");
      setNotes(initial?.notes || "");
      setMode(start.mode);
      setDateVal(start.dateVal);
      setDowVal(start.dowVal);
      setDomVal(start.domVal);
      setYearVal(start.yearVal);
      setFormError(null);
      setOpening((n) => n + 1);
      setTimeout(() => nameRef.current?.focus(), 250);
    }
  }, [visible]);

  function handleAdd() {
    const trimmed = name.trim();
    if (!trimmed) return;

    const { ecd, error } = buildEcdFromInputs({
      mode,
      dateVal,
      dowVal: [...dowVal],
      domVal: [...domVal],
      yearVal,
    });
    if (error) {
      setFormError(error);
      return;
    }
    setFormError(null);
    onConfirm({ name: trimmed, notes, ecd });
  }

  return (
    <Sheet
      visible={visible}
      onClose={onCancel}
      error={error}
      title="Add task"
      subtitle={headerName && !choice ? `in ${headerName}` : undefined}
      footer={
        <SheetActions>
          <Button title="Cancel" variant="secondary" size="lg" onPress={onCancel} style={{ flex: 1 }} />
          <Button
            title="Add task"
            size="lg"
            onPress={handleAdd}
            disabled={!name.trim()}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      {formError && <Text style={styles.errorText}>{formError}</Text>}

      <TaskSuggestBox
        key={opening}
        headerName={headerName}
        current={{ name, notes }}
        onFill={(values) => {
          setName(values.name);
          setNotes(values.notes);
        }}
      />

      <TextField
        ref={nameRef}
        label="Task name"
        placeholder="Draft OKRs for Q1"
        value={name}
        onChangeText={setName}
        returnKeyType="next"
      />

      {choice ? (
        <View style={styles.choice}>
          <FieldLabel>Under</FieldLabel>
          <Choices
            label="Under"
            options={choice.headers.map((h) => ({ value: h._id, label: h.name }))}
            value={choice.value}
            onPick={choice.onChange}
          />
        </View>
      ) : null}

      <EcdPicker
        mode={mode}
        setMode={setMode}
        dateVal={dateVal}
        setDateVal={setDateVal}
        dowVal={dowVal}
        setDowVal={setDowVal}
        domVal={domVal}
        setDomVal={setDomVal}
        yearVal={yearVal}
        setYearVal={setYearVal}
      />

      <NotesField
        value={notes}
        onChangeText={setNotes}
        placeholder="Optional"
        minHeight={88}
      />
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  choice: {
    marginBottom: spacing.lg,
  },
  errorText: {
    ...type.footnote,
    color: colors.dangerText,
    backgroundColor: colors.dangerSoft,
    padding: spacing.sm + 2,
    borderRadius: 10,
    marginBottom: spacing.md,
    overflow: "hidden",
  },
}));
