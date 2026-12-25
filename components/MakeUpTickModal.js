import React from "react";
import { Modal, View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, shadows, spacing, type, themed } from "../theme";

/**
 * Asked when a goal habit is ticked done while its latest missed day can
 * still be made up (mirrors web FE `MakeUpModal`'s tick variant): a plain
 * yes/no — "Did you do yesterday's too?" — whose two answers each say what
 * happens to the streak. The backdrop and the back button answer neither:
 * the task stays unticked.
 *
 * `dayLabel` comes from `makeUpDayPhrase`: "yesterday" when it was, else the
 * weekday ("Mon").
 */
export default function MakeUpTickModal({
  visible,
  taskName,
  dayLabel,
  restores,
  onConfirm,
  onDecline,
  onCancel,
}) {
  const yesterday = dayLabel === "yesterday";
  const when = yesterday ? "yesterday" : `on ${dayLabel}`;
  const possessive = yesterday ? "yesterday's" : `${dayLabel}'s`;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
        />
        <View style={styles.dialog} accessibilityViewIsModal>
          <View style={styles.iconWrap}>
            <Ionicons name="refresh" size={24} color={colors.accent} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {`Did you do ${possessive} too?`}
          </Text>
          <Text style={styles.message}>
            {`You missed "${taskName}" ${when}. Doing an extra session today covers it.`}
          </Text>
          <Choice
            primary
            label="Yes, I did both"
            hint={`Keeps your streak and makes it 🔥 ${restores + 1}`}
            onPress={onConfirm}
          />
          <Choice
            label="No, just today"
            hint="The streak starts again at 1"
            onPress={onDecline}
          />
          <Text style={styles.note}>
            {`You can only cover ${yesterday ? "yesterday" : dayLabel} until midnight.`}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

function Choice({ label, hint, onPress, primary = false }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => [
        styles.choice,
        primary ? styles.choicePrimary : styles.choiceSecondary,
        pressed && (primary ? styles.choicePrimaryPressed : styles.choiceSecondaryPressed),
      ]}
    >
      <Text style={[styles.choiceLabel, primary && styles.onPrimary]}>{label}</Text>
      <Text style={[styles.choiceHint, primary && styles.onPrimary]}>{hint}</Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xxl,
  },
  dialog: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radii.xl + 4,
    padding: spacing.xxl,
    ...shadows.raised,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  title: {
    ...type.title,
    fontSize: 20,
    marginBottom: spacing.xs + 2,
  },
  message: {
    ...type.body,
    color: colors.textSecondary,
    marginBottom: spacing.xl,
  },
  choice: {
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  choicePrimary: { backgroundColor: colors.primary },
  choicePrimaryPressed: { backgroundColor: colors.primaryPressed },
  choiceSecondary: { backgroundColor: colors.surfaceMuted },
  choiceSecondaryPressed: { backgroundColor: colors.surfaceSunken },
  choiceLabel: {
    ...type.bodyStrong,
    fontSize: 15,
    color: colors.text,
  },
  choiceHint: {
    ...type.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  onPrimary: { color: colors.onPrimary },
  note: {
    ...type.footnote,
    textAlign: "center",
    marginTop: spacing.sm,
  },
}));
