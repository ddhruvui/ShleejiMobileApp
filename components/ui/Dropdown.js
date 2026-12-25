import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import ActionSheet from "./ActionSheet";
import { colors, radii, spacing, type, themed } from "../../theme";

/**
 * A labelled dropdown for choosing one of a few options (e.g. "View by:
 * Headers"). Tapping it opens the options in an ActionSheet with the current
 * one ticked. Mirrors the web FE's native select.
 * options: [{ value, label, icon?, hint? }]
 */
export default function Dropdown({ label, options, value, onChange, testID, style }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value) || options[0];

  return (
    <View style={[styles.row, style]}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        testID={testID}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current.label}`}
        accessibilityHint="Opens the choices"
        hitSlop={4}
        style={({ pressed }) => [styles.box, pressed && styles.pressed]}
      >
        <Text style={styles.value}>{current.label}</Text>
        <Ionicons name="chevron-down" size={15} color={colors.textSecondary} />
      </Pressable>
      <ActionSheet
        visible={open}
        title={label}
        onClose={() => setOpen(false)}
        actions={options.map((o) => ({
          key: o.value,
          label: o.label,
          icon: o.icon,
          hint: o.hint,
          selected: o.value === value,
          onPress: () => onChange(o.value),
        }))}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  label: {
    ...type.footnote,
    color: colors.textSecondary,
  },
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  value: {
    ...type.callout,
    fontWeight: "600",
    color: colors.text,
  },
}));
