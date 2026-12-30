import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import DateField from "./DateField";
import { Button, TextField } from "./ui";
import { COUNT_MINUTES, formatNumber, parseCount, totalOn } from "../utils/counts";
import { colors, spacing, type, themed } from "../theme";

/**
 * The day's two numbers for one habit, both optional and kept apart: a number to
 * add to the day's count, and the ten-minute average. Only the second one feeds the overall
 * average. They are typed in, from the program that does the counting.
 * `pickDay` shows the day, so a count can be added later. `onSave(entry)`
 * resolves to whether it was saved. Mirrors web FE `CountForm`.
 */
export default function CountForm({ habitName, counts, today, pickDay, onSave, onCancel }) {
  const [date, setDate] = useState(today);
  const [total, setTotal] = useState("");
  const [inTen, setInTen] = useState("");
  const [saving, setSaving] = useState(false);

  const entry = { habitName, date, total: parseCount(total), inTen: parseCount(inTen) };
  const invalid =
    (total.trim() !== "" && entry.total === null) ||
    (inTen.trim() !== "" && entry.inTen === null);
  // Not every phone's picker holds to `max`
  const future = date > today;
  const ready = !invalid && !future && !saving && (entry.total ?? entry.inTen) !== null;
  const already = totalOn(counts, habitName, date);

  const submit = async () => {
    setSaving(true);
    const saved = await onSave(entry);
    setSaving(false);
    if (saved) {
      // Clears what was saved, not what has been typed since
      setTotal((now) => (now === total ? "" : now));
      setInTen((now) => (now === inTen ? "" : now));
    }
  };

  return (
    <View>
      {pickDay ? <DateField label="Day" value={date} onChange={setDate} max={today} /> : null}
      {future ? (
        <Text style={styles.error} accessibilityRole="alert">
          Pick today or an earlier day.
        </Text>
      ) : null}
      <TextField
        label="Add to count"
        value={total}
        onChangeText={setTotal}
        keyboardType="number-pad"
        style={styles.field}
      />
      <Text style={styles.hint}>
        {already > 0
          ? `${formatNumber(already)} so far that day. This is added to it.`
          : "Save as often as you like. Every number is added to that day."}
      </Text>
      <TextField
        label={`${COUNT_MINUTES}-minute average`}
        value={inTen}
        onChangeText={setInTen}
        keyboardType="number-pad"
        style={styles.field}
      />
      <Text style={styles.hint}>Only this one goes into your overall average.</Text>
      {invalid ? (
        <Text style={styles.error} accessibilityRole="alert">
          Use whole numbers above zero.
        </Text>
      ) : null}
      <View style={styles.actions}>
        {onCancel ? (
          <Button
            title="Cancel"
            variant="secondary"
            size="lg"
            onPress={onCancel}
            style={styles.cancel}
          />
        ) : null}
        <Button
          title="Save count"
          size="lg"
          onPress={submit}
          disabled={!ready}
          loading={saving}
          style={styles.save}
        />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  field: {
    marginBottom: spacing.xs,
  },
  hint: {
    ...type.footnote,
    marginBottom: spacing.lg,
    marginHorizontal: spacing.xs,
  },
  error: {
    ...type.footnote,
    color: colors.dangerText,
    marginBottom: spacing.md,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.md,
  },
  cancel: {
    flex: 1,
  },
  save: {
    flex: 2,
  },
}));
