import React, { forwardRef, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { TextField, FieldLabel } from "./ui";
import FormattedText from "./FormattedText";
import { plainText, toggleMarker } from "../utils/journalMarkup";
import { colors, radii, spacing, type, HIT_TARGET, themed } from "../theme";

const STYLE_BUTTONS = [
  { style: "b", label: "B", name: "Bold" },
  { style: "u", label: "U", name: "Underline" },
];

/**
 * Task notes field with a Bold / Underline toolbar (mirrors the web FE's
 * `RichNotesField`). Notes are stored as the Journal's inline markup —
 * `**bold**`, `__underline__` — so both clients read and write the same text.
 * A TextInput can't show styles, so the raw markup is edited and the B / U
 * buttons wrap the selection in markers, or remove them when it is already
 * wrapped (`toggleMarker`). Once the notes carry any style, a formatted
 * preview appears under the field.
 */
const NotesField = forwardRef(function NotesField(
  { label = "Notes", value, onChangeText, placeholder, minHeight, style },
  ref,
) {
  const selectionRef = useRef({ start: value.length, end: value.length });
  const [forcedSelection, setForcedSelection] = useState(null);

  const applyStyle = (s) => {
    const res = toggleMarker(value, selectionRef.current, s);
    selectionRef.current = res.selection;
    setForcedSelection(res.selection);
    onChangeText(res.text);
  };

  const formatted = value !== "" && plainText(value) !== value;

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.header}>
        <FieldLabel style={styles.label}>{label}</FieldLabel>
        <View style={styles.toolbar} accessibilityRole="toolbar" accessibilityLabel="Notes formatting">
          {STYLE_BUTTONS.map((b) => (
            <Pressable
              key={b.style}
              onPress={() => applyStyle(b.style)}
              accessibilityRole="button"
              accessibilityLabel={b.name}
              accessibilityHint={`Marks or unmarks the selected notes text as ${b.name.toLowerCase()}`}
              hitSlop={4}
              style={({ pressed }) => [styles.toolBtn, pressed && styles.toolBtnPressed]}
            >
              <Text
                style={[
                  styles.toolText,
                  b.style === "b" && styles.bold,
                  b.style === "u" && styles.underline,
                ]}
              >
                {b.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <TextField
        ref={ref}
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => {
          setForcedSelection(null);
          onChangeText(t);
        }}
        onSelectionChange={(e) => {
          selectionRef.current = e.nativeEvent.selection;
          if (forcedSelection) setForcedSelection(null);
        }}
        selection={forcedSelection || undefined}
        placeholder={placeholder}
        multiline
        minHeight={minHeight}
        helper={formatted ? null : "Select text, then tap B or U to style it"}
        style={styles.field}
      />
      {formatted ? (
        <View style={styles.preview} accessibilityLabel={`Preview: ${plainText(value)}`}>
          <Text style={styles.previewLabel}>Preview</Text>
          <FormattedText markup={value} style={styles.previewText} />
        </View>
      ) : null}
    </View>
  );
});

export default NotesField;

const styles = themed(() => StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  label: { flex: 1 },
  toolbar: {
    flexDirection: "row",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  toolBtn: {
    minWidth: HIT_TARGET - 8,
    height: HIT_TARGET - 12,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  toolBtnPressed: { backgroundColor: colors.primarySoft },
  toolText: { ...type.headline, color: colors.text },
  bold: { fontWeight: "700" },
  underline: { textDecorationLine: "underline" },
  field: { marginBottom: 0 },
  preview: {
    marginTop: spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSunken,
  },
  previewLabel: { ...type.caption, color: colors.textSecondary, marginBottom: 2 },
  previewText: { ...type.body, color: colors.text },
}));
