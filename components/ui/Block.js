import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, type, themed } from "../../theme";

/**
 * A titled part of a page (the web FE's `.block`): a plain heading, its own
 * action at the right, then the content.
 */
export default function Block({ title, right, children, style, testID }) {
  return (
    <View style={[styles.block, style]} testID={testID}>
      <BlockHead title={title}>{right}</BlockHead>
      {children}
    </View>
  );
}

/** The heading row on its own, for a panel that holds its own list. */
export function BlockHead({ title, children }) {
  return (
    <View style={styles.head}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** The quiet line under a block: what it means, or what to do. */
export function Note({ children, style }) {
  return <Text style={[styles.note, style]}>{children}</Text>;
}

/**
 * A row of a card list: name, one line of detail, and what sits at the right.
 * `first` drops the line above it.
 */
export function ListRow({ name, detail, first, left, right, children }) {
  return (
    <View style={[styles.row, first && styles.rowFirst]}>
      {left}
      <View style={styles.rowText}>
        <Text style={styles.rowName}>{name}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
        {children}
      </View>
      {right}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  block: {
    marginBottom: spacing.xxl,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    minHeight: 36,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  title: {
    ...type.headline,
    flexShrink: 1,
  },
  note: {
    ...type.subhead,
    marginTop: spacing.sm,
    marginHorizontal: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  rowFirst: {
    borderTopWidth: 0,
  },
  rowText: {
    flex: 1,
  },
  rowName: {
    ...type.callout,
  },
  rowDetail: {
    ...type.footnote,
    marginTop: 1,
  },
}));
