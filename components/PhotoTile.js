import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { colors, radii, spacing, type, themed } from "../theme";

/** The gap between the pictures of a two-column photo grid. */
export const PHOTO_GAP = 10;

/**
 * One picture of the two-column grid, at its own shape with its words under it
 * (the Dream Board, and each goal's own pictures in Goals). `label` names the
 * picture where nothing around it does. `children` are drawn over the picture,
 * clear of the words.
 */
export default function PhotoTile({ uri, ratio, caption, note, label, children }) {
  return (
    <View style={styles.tile}>
      <View>
        <Image
          source={{ uri }}
          accessibilityLabel={label}
          style={[styles.photo, { aspectRatio: 1 / ratio }]}
        />
        {children}
      </View>
      {caption || note ? (
        <View style={styles.words}>
          {caption ? <Text style={styles.caption}>{caption}</Text> : null}
          {note ? <Text style={type.footnote}>{note}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** A picture's height for a width of 1; square when its size isn't known. */
export const photoRatio = ({ width, height }) =>
  width && height ? height / width : 1;

const styles = themed(() => StyleSheet.create({
  tile: {
    marginBottom: PHOTO_GAP,
    borderRadius: radii.lg,
    overflow: "hidden",
    backgroundColor: colors.surfaceSunken,
  },
  photo: {
    width: "100%",
    resizeMode: "cover",
  },
  words: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
  },
  caption: {
    ...type.hand,
    fontSize: 17,
    lineHeight: 24,
  },
}));
