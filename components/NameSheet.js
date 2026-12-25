import React, { useState } from "react";
import { Button, Sheet, SheetActions, TextField } from "./ui";

/** Ask for one name. Mount it only while open, so it starts from `value`. */
export default function NameSheet({
  title,
  label,
  value = "",
  confirmLabel = "Save",
  onConfirm,
  onCancel,
  error,
}) {
  const [name, setName] = useState(value);
  const save = () => name.trim() && onConfirm(name.trim());
  return (
    <Sheet
      visible
      onClose={onCancel}
      error={error}
      title={title}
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
            title={confirmLabel}
            size="lg"
            onPress={save}
            disabled={!name.trim()}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      <TextField
        label={label}
        value={name}
        onChangeText={setName}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
      />
    </Sheet>
  );
}
