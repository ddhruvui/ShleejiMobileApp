import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Pop from "./Pop";
import { Button } from "./ui";
import { colors, radii, spacing, type, themed } from "../theme";

const BUTTON = {
  beads: "See its beads",
  shelf: "Put it on the shelf",
};

/**
 * A milestone or a finished project (`streakMoment` / `projectMoment` in
 * utils/sunrise), said once at the top of the page. Mirrors web FE `Moment`.
 */
export default function Moment({ moment, onAct, onClose }) {
  return (
    <View
      style={styles.card}
      accessibilityLiveRegion="polite"
      testID="moment"
    >
      <View style={styles.row}>
        <Pop style={styles.ring}>
          <View style={styles.orb} />
        </Pop>
        <View style={styles.words}>
          <Text style={styles.title} accessibilityRole="header">
            {moment.title}
          </Text>
          <Text style={styles.text}>{moment.text}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Button title={BUTTON[moment.action]} onPress={onAct} />
        <Button title="Close" variant="ghost" onPress={onClose} />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    gap: spacing.md,
    marginBottom: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.moment,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
  },
  ring: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentBorder,
  },
  orb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.gold,
  },
  words: {
    flex: 1,
  },
  title: {
    ...type.hand,
  },
  text: {
    ...type.callout,
    fontWeight: "400",
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
}));
