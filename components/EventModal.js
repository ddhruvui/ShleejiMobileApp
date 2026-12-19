import React, { useState, useRef, useEffect } from "react";
import { Sheet, SheetActions, Button, TextField } from "./ui";

/**
 * Add/edit sheet for an event template (a reusable bundle of tasks).
 *
 * - `event` undefined → add mode: name plus the first tasks, one per line
 *   (blank lines dropped, order kept — scheduling creates them in this
 *   order); onConfirm receives { name, tasks }
 * - `event` set       → edit mode renames only (mirrors the web FE): the
 *   event's tasks are added with the card's "+" and removed from their
 *   rows; onConfirm receives { name }
 */
export default function EventModal({
  visible,
  event,
  onConfirm,
  onCancel,
  error,
}) {
  const [name, setName] = useState("");
  const [tasksText, setTasksText] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (visible) {
      setName(event?.name || "");
      setTasksText("");
      setTimeout(() => inputRef.current?.focus(), 250);
    }
  }, [visible, event]);

  const parsedTasks = tasksText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

  const editing = !!event;
  const disabled = !name.trim() || (!editing && parsedTasks.length === 0);

  function handleSubmit() {
    if (disabled) return;
    const trimmed = name.trim();
    onConfirm(
      editing ? { name: trimmed } : { name: trimmed, tasks: parsedTasks },
    );
  }

  return (
    <Sheet
      visible={visible}
      onClose={onCancel}
      error={error}
      title={event ? "Edit event" : "Add event"}
      subtitle={
        editing
          ? event.name
          : "A reusable bundle of tasks you can drop into your todo"
      }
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
            title={event ? "Save" : "Add event"}
            size="lg"
            onPress={handleSubmit}
            disabled={disabled}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      <TextField
        ref={inputRef}
        label="Event name"
        placeholder="e.g. Burger Night"
        value={name}
        onChangeText={setName}
        returnKeyType={editing ? "done" : "next"}
        onSubmitEditing={editing ? handleSubmit : undefined}
      />
      {/* Tasks only when adding: an existing event's tasks are added with
          its "+" and removed from their rows */}
      {!editing && (
        <TextField
          label="Tasks"
          placeholder={"One task per line…\nProcure onion\nProcure bun"}
          value={tasksText}
          onChangeText={setTasksText}
          multiline
          minHeight={140}
          helper={`One task per line — ${parsedTasks.length} task${
            parsedTasks.length === 1 ? "" : "s"
          }`}
        />
      )}
    </Sheet>
  );
}
