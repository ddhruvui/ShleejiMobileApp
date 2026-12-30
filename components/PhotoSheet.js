import React, { useState } from "react";
import { Button, Choices, Sheet, SheetActions } from "./ui";

const NO_GOAL = "none";

/** The goal a Dream Board picture belongs to. */
export default function PhotoSheet({ photo, goals, onConfirm, onCancel, error }) {
  const [goalId, setGoalId] = useState(photo.goalId);
  return (
    <Sheet
      visible
      onClose={onCancel}
      error={error}
      title="Goal it belongs to"
      testID="photo-sheet"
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
            title="Save"
            size="lg"
            onPress={() => onConfirm({ goalId })}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      <Choices
        label="Goal it belongs to"
        options={[
          { value: NO_GOAL, label: "No goal" },
          ...goals.map((g) => ({ value: g._id, label: g.name })),
        ]}
        value={goalId ?? NO_GOAL}
        onPick={(id) => setGoalId(id === NO_GOAL ? null : id)}
      />
    </Sheet>
  );
}
