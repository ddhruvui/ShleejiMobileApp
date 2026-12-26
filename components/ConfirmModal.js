import React from "react";
import { Modal, View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Banner, Button } from "./ui";
import { colors, radii, shadows, spacing, type, themed } from "../theme";

/**
 * Centred confirmation for irreversible actions (delete, reset). Unlike forms
 * — which use bottom sheets — this stays a centred dialog on purpose: it is a
 * deliberate interruption that asks for focused reading before committing.
 */
export default function ConfirmModal({
  visible,
  message,
  title = "Are you sure?",
  confirmLabel = "Delete",
  icon = "trash-outline",
  // "danger" for destructive confirmations; "accent" for a permanent but
  // positive one (a habit make-up), in the streak colour with a primary button.
  tone = "danger",
  onConfirm,
  onCancel,
  // Line under the message. Destructive confirms say it can't be undone, as
  // every web FE delete dialog does; pass null to drop it.
  note = tone === "danger" ? "This can't be undone." : null,
  // A failed confirm keeps the dialog open (web FE parity); the screen's
  // "Action failed" banner sits behind it, so the dialog shows the message.
  error,
}) {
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
          <View style={[styles.iconWrap, tone === "accent" && styles.iconWrapAccent]}>
            <Ionicons
              name={icon}
              size={24}
              color={tone === "accent" ? colors.accent : colors.dangerText}
            />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>
          {note ? <Text style={styles.note}>{note}</Text> : null}
          {error ? (
            <Banner tone="danger" icon="alert" style={styles.error}>
              {`Action failed: ${error}`}
            </Banner>
          ) : null}
          <View style={styles.actions}>
            <Button
              title="Cancel"
              variant="secondary"
              onPress={onCancel}
              style={styles.flex}
            />
            <Button
              title={confirmLabel}
              variant={tone === "accent" ? "primary" : "danger"}
              onPress={() => onConfirm()}
              style={styles.flex}
            />
          </View>
        </View>
      </View>
    </Modal>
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
    backgroundColor: colors.dangerSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  iconWrapAccent: {
    backgroundColor: colors.accentSoft,
  },
  title: {
    ...type.title,
    fontSize: 20,
    marginBottom: spacing.xs + 2,
  },
  note: {
    ...type.footnote,
    marginTop: -spacing.sm,
    marginBottom: spacing.lg,
  },
  message: {
    ...type.body,
    color: colors.textSecondary,
    marginBottom: spacing.xl,
  },
  error: {
    marginBottom: spacing.md,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
}));
