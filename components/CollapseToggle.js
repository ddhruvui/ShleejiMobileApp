import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, type, HIT_TARGET } from "../theme";

/**
 * A collapsible section's title — the Events card's accordion header, shared
 * by the Tasks headers, By Date groups, Goals and Projects (mirrors the web
 * FE's `SectionToggle`). The name (plus any `children`, e.g. a project's
 * progress) is one button with a trailing chevron: forward when collapsed,
 * down when open. Collapsed, a quiet line previews what's inside. A long
 * press runs `onLongPress` (the section's "⋯" menu), like an Events card.
 */
export default function CollapseToggle({
  title,
  open,
  onToggle,
  onLongPress,
  preview,
  titleStyle,
  numberOfLines = 2,
  children,
  style,
  testID,
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onToggle}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${open ? "Collapse" : "Expand"} ${title}`}
      accessibilityHint={onLongPress ? "Long press for more actions." : undefined}
      style={({ pressed }) => [styles.toggle, pressed && styles.pressed, style]}
    >
      <View style={styles.text}>
        <Text style={[styles.title, titleStyle]} numberOfLines={numberOfLines}>
          {title}
        </Text>
        {children}
        {!open && preview ? (
          <Text style={styles.preview} numberOfLines={1}>
            {preview}
          </Text>
        ) : null}
      </View>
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

const styles = StyleSheet.create({
  toggle: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: HIT_TARGET,
  },
  pressed: {
    opacity: 0.7,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    ...type.headline,
  },
  preview: {
    ...type.footnote,
    marginTop: 2,
  },
});
