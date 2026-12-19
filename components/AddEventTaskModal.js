import React, { useState, useRef, useEffect } from "react";
import { Sheet, SheetActions, Button, TextField } from "./ui";

/**
 * Adds one task to the end of an event's list — the event card's "+", shaped
 * like AddStepModal / HeaderModal so the gesture matches adding a task to a
 * header. Mirrors the web FE's AddEventTaskModal.
 */
export default function AddEventTaskModal({
  visible,
  eventName,
  busy,
  onConfirm,
  onCancel,
  // A failed save, shown inside the sheet (it stays open with the draft)
  error,
}) {
  const [name, setName] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (visible) {
      setName("");
      setTimeout(() => inputRef.current?.focus(), 250);
    }
  }, [visible]);

  function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    onConfirm(trimmed);
  }

  return (
    <Sheet
      visible={visible}
      onClose={onCancel}
      error={error}
      title="Add task"
      subtitle={eventName || undefined}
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
            title="Add task"
            size="lg"
            onPress={handleSubmit}
            disabled={!name.trim()}
            loading={!!busy}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      <TextField
        ref={inputRef}
        label="Task name"
        placeholder="e.g. Procure onion"
        value={name}
        onChangeText={setName}
        onSubmitEditing={handleSubmit}
        returnKeyType="done"
        helper="Added to the end of the event's list. Pick a date when you add the event's tasks to the todo."
      />
    </Sheet>
  );
}
