import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { HIT_TARGET, colors, radii, spacing, type, themed } from "../../theme";

/**
 * A few answers to pick from, wrapped over as many lines as they need (the web
 * FE's `.choices`). options: [{ value, label }]; `value` is the picked one, or
 * an array when several can be.
 */
export default function Choices({ options, value, onPick, label, style }) {
  const isPicked = (v) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View style={[styles.row, style]} accessibilityLabel={label}>
      {options.map((o) => {
        const picked = isPicked(o.value);
        return (
          <Pressable
            key={o.value}
            onPress={() => onPick(o.value)}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: picked }}
            style={({ pressed }) => [
              styles.choice,
              picked && styles.picked,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.text, picked && styles.textPicked]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  choice: {
    minHeight: HIT_TARGET,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
  },
  picked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  pressed: {
    opacity: 0.8,
  },
  text: {
    ...type.callout,
  },
  textPicked: {
    color: colors.onPrimary,
  },
}));
