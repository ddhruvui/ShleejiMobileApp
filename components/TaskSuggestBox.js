import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button, TextField } from "./ui";
import * as tasksApi from "../api/tasks";
import { journalDateKey } from "../utils/journal";
import { colors, radii, spacing, type, themed } from "../theme";

/** The longest description the backend accepts. */
const MAX_TEXT_LENGTH = 2000;

/**
 * The AI box of the Add task sheets, todo and project (mirrors the web FE's `TaskSuggestBox`):
 * describe what you want to get done, and the name and notes below are filled
 * in. Nothing is saved here; the user edits the fields and adds the task as
 * usual, or takes the suggestion back with Undo.
 *
 * The sheet stays mounted while closed, so give this a new `key` each time it
 * opens: an answer that arrives after the sheet closed is then dropped.
 */
export default function TaskSuggestBox({
  // The list or project the task goes in, sent as context
  headerName,
  // { name, notes } as the form holds them now, kept for Undo
  current,
  // ({ name, notes }) => void — a suggestion, or Undo
  onFill,
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // The last suggestion and what the form held before it: { before, filled }
  const [last, setLast] = useState(null);
  // Undo is offered until the user edits a field, so it never discards an edit
  const canUndo =
    last !== null &&
    last.filled.name === current.name &&
    last.filled.notes === current.notes;

  // The fields can change while the model is thinking
  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function suggest() {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    setLast(null);
    try {
      const { name, notes } = await tasksApi.suggest({
        text: trimmed,
        ...(headerName ? { headerName } : {}),
        date: journalDateKey(new Date()),
      });
      if (!mounted.current) return;
      setLast({ before: latest.current, filled: { name, notes } });
      onFill({ name, notes });
    } catch (e) {
      if (mounted.current) setError(e.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <View style={styles.box}>
      <TextField
        label="Tell AI what you want to get done"
        placeholder="Call the plumber tomorrow about the tap"
        value={text}
        onChangeText={setText}
        maxLength={MAX_TEXT_LENGTH}
        multiline
        minHeight={64}
        error={error ? `Could not get a suggestion: ${error}` : null}
        style={styles.field}
      />
      <Button
        title={busy ? "Thinking…" : "Suggest name and notes"}
        variant="tonal"
        icon="sparkles-outline"
        loading={busy}
        disabled={!text.trim()}
        onPress={suggest}
        style={styles.suggest}
      />
      {canUndo ? (
        <View style={styles.filled}>
          <Text style={styles.status} accessibilityLiveRegion="polite">
            Filled in below.
          </Text>
          <Button
            title="Undo"
            variant="ghost"
            size="sm"
            accessibilityHint="Brings back the name and notes you had before"
            onPress={() => {
              onFill(last.before);
              setLast(null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: {
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  field: { marginBottom: spacing.sm },
  suggest: { alignSelf: "flex-start" },
  filled: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
  },
  status: { ...type.footnote, color: colors.textSecondary },
}));
