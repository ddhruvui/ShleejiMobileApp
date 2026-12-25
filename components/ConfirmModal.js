import React, { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, StyleSheet, KeyboardAvoidingView, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Banner, Button, TextField } from "./ui";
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
  // When true, show a required reason field; Delete stays disabled until it is
  // filled — or until "No longer required" is ticked, a valid delete that needs
  // no reason and is not archived (onConfirm(undefined, true)).
  requireReason = false,
  reasonLabel = "Why are you deleting this?",
  // Line under the message. Destructive confirms say it can't be undone, as
  // every web FE delete dialog does; pass null to drop it.
  note = tone === "danger" ? "This can't be undone." : null,
  // A failed confirm keeps the dialog open (web FE parity); the screen's
  // "Action failed" banner sits behind it, so the dialog shows the message.
  error,
}) {
  const [reason, setReason] = useState("");
  const [noLongerRequired, setNoLongerRequired] = useState(false);

  // Reset the fields whenever the modal opens/closes (matches the app's modal convention)
  useEffect(() => {
    setReason("");
    setNoLongerRequired(false);
  }, [visible]);

  const trimmed = reason.trim();
  const canConfirm = !requireReason || noLongerRequired || trimmed.length > 0;

  const handleConfirm = () => {
    if (!canConfirm) return;
    if (!requireReason) onConfirm(undefined);
    else if (noLongerRequired) onConfirm(undefined, true);
    else onConfirm(trimmed);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.overlay}
      >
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
          {requireReason && (
            <Pressable
              onPress={() => setNoLongerRequired((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityLabel="No longer required"
              accessibilityHint="A valid delete — not archived, no reason needed"
              accessibilityState={{ checked: noLongerRequired }}
              style={[styles.option, noLongerRequired && styles.optionOn]}
            >
              <Ionicons
                name={noLongerRequired ? "checkbox" : "square-outline"}
                size={22}
                color={noLongerRequired ? colors.primaryText : colors.textTertiary}
              />
              <View style={styles.flex}>
                <Text style={styles.optionLabel}>No longer required</Text>
                <Text style={styles.optionHint}>
                  A valid delete — not archived, no reason needed
                </Text>
              </View>
            </Pressable>
          )}
          {requireReason && !noLongerRequired && (
            <TextField
              label={reasonLabel}
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. too big, ran out of time, lost interest…"
              multiline
              minHeight={72}
              autoFocus
              style={styles.reason}
            />
          )}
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
              onPress={handleConfirm}
              disabled={!canConfirm}
              style={styles.flex}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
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
  reason: {
    marginTop: -spacing.xs,
  },
  option: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    marginTop: -spacing.xs,
    marginBottom: spacing.lg,
  },
  optionOn: {
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  optionLabel: {
    ...type.bodyStrong,
    fontSize: 15,
  },
  optionHint: {
    ...type.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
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
