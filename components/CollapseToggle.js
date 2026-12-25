import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, HIT_TARGET, themed } from "../theme";

/**
 * The expand/collapse button of a collapsible section — Tasks headers,
 * By Date groups, Goals, Projects and Events (mirrors the web FE's
 * `SectionToggle`). It sits at the very right of the section's title row,
 * after its other buttons: a chevron pointing forward when collapsed and
 * down when open, named "Collapse <title>" / "Expand <title>". The section's
 * name stays plain text; a collapsed section shows a one-line
 * `previewNames` peek under it and renders no body.
 */
export default function CollapseToggle({ title, open, onToggle, style, testID }) {
  return (
    <Pressable
      testID={testID}
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={`${open ? "Collapse" : "Expand"} ${title}`}
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, style]}
    >
      <Ionicons
        name={open ? "chevron-down" : "chevron-forward"}
        size={20}
        color={colors.textTertiary}
      />
    </Pressable>
  );
}

/**
 * Which sections of a list are collapsed, by id. Everything starts open and
 * the choice lasts while the screen is mounted (like the Events accordion).
 */
export function useCollapsedSections() {
  const [collapsed, setCollapsed] = useState(() => new Set());
  const isOpen = useCallback((id) => !collapsed.has(id), [collapsed]);
  const toggle = useCallback((id) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  return { isOpen, toggle };
}

/** The one-line peek under a collapsed title: the names inside, in order. */
export function previewNames(names) {
  return names.join(" · ");
}

const styles = themed(() => StyleSheet.create({
  button: {
    width: HIT_TARGET,
    height: HIT_TARGET,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
}));
