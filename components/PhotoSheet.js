import React, { useState } from "react";
import { View } from "react-native";
import { Button, Choices, FieldLabel, Sheet, SheetActions, TextField } from "./ui";

const NO_GOAL = "none";

/** What a Dream Board picture stands for, and the goal it belongs to. */
export default function PhotoSheet({ photo, goals, onConfirm, onCancel, error }) {
  const [caption, setCaption] = useState(photo.caption);
  const [goalId, setGoalId] = useState(photo.goalId);
  return (
    <Sheet
      visible
      onClose={onCancel}
      error={error}
      title="About this picture"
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
            onPress={() => onConfirm({ caption: caption.trim(), goalId })}
            style={{ flex: 2 }}
          />
        </SheetActions>
      }
    >
      <TextField
        label="What it stands for"
        value={caption}
        onChangeText={setCaption}
        maxLength={200}
      />
      <View>
        <FieldLabel>Goal it belongs to</FieldLabel>
        <Choices
          label="Goal it belongs to"
          options={[
            { value: NO_GOAL, label: "No goal" },
            ...goals.map((g) => ({ value: g._id, label: g.name })),
          ]}
          value={goalId ?? NO_GOAL}
          onPick={(id) => setGoalId(id === NO_GOAL ? null : id)}
        />
      </View>
    </Sheet>
  );
}
