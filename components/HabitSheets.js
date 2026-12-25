import React, { useState } from "react";
import CountForm from "./CountForm";
import { Button, Sheet, SheetActions, TextField } from "./ui";

/**
 * An optional detail beside a habit done today: "apple", "chapter 4". It is
 * written on the habit's Journal line. Mount it only while open, so every
 * opening starts from what is saved. (Numbers have their own `CountSheet`.)
 */
export function HabitDetailSheet({ habitName, value, onConfirm, onCancel, error }) {
  const [text, setText] = useState(value);
  const changed = text.trim() !== value;
  const save = () => changed && onConfirm(text.trim());
  return (
    <Sheet
      visible
      onClose={onCancel}
      error={error}
      title={habitName}
      subtitle="It goes beside the habit in your Journal."
      testID="habit-detail-sheet"
      footer={
        <SheetActions>
          <Button
            title="Cancel"
            variant="secondary"
            size="lg"
            onPress={onCancel}
            style={{ flex: 1 }}
          />
          <Button title="Save" size="lg" onPress={save} disabled={!changed} style={{ flex: 2 }} />
        </SheetActions>
      }
    >
      <TextField
        label="Any detail?"
        value={text}
        onChangeText={setText}
        maxLength={200}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
      />
    </Sheet>
  );
}

/** Today's counts for one habit, from its row on Today. */
export function CountSheet({ habitName, counts, today, onSave, onCancel, error }) {
  return (
    <Sheet
      visible
      onClose={onCancel}
      error={error}
      title={habitName}
      subtitle="Fill in either number, or both. A day without a count still counts as done."
      testID="count-sheet"
    >
      <CountForm
        habitName={habitName}
        counts={counts}
        today={today}
        onSave={onSave}
        onCancel={onCancel}
      />
    </Sheet>
  );
}
