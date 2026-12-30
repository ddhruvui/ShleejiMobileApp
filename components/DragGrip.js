import React from "react";
import { StyleSheet, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { colors, spacing, HIT_TARGET, themed } from "../theme";

/**
 * The grip-vertical drag handle (`drag-vertical`, six dots) of a reorderable
 * row — task cards and Tasks headers. Spread the row's
 * `ReorderableList` handle on it: `<DragGrip handle={reorder} … />`.
 * Indigo while its row is lifted, unless `color` is given (over a picture).
 */
export default function DragGrip({ handle, testID, style, color }) {
  return (
    <View
      {...handle.gripProps}
      testID={testID}
      hitSlop={{ left: spacing.sm }}
      style={[styles.grip, style]}
    >
      <MaterialCommunityIcons
        name="drag-vertical"
        size={22}
        color={color ?? (handle.lifted ? colors.primaryText : colors.textTertiary)}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  grip: {
    width: 28,
    height: HIT_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
}));
