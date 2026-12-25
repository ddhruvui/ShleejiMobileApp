import React, { useState, useEffect, useCallback, useImperativeHandle, useRef } from "react";
import { StyleSheet, Text, Pressable, Platform, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as affirmationsApi from "../api/affirmations";
import AffirmationModal from "./AffirmationModal";
import ConfirmModal from "./ConfirmModal";
import { Banner, Button, EmptyState, SkeletonList } from "./ui";
import { colors, radii, spacing, tints, type, themed } from "../theme";

/**
 * Daily affirmations (backend `/affirmations`, synced with the web app):
 * tinted cards to read every day; tap one to edit or delete it. Renders inline
 * (no ScrollView of its own) so the Dream tab can stack it under the board.
 *
 * `addRef.current` exposes `openAdd()` (the tab's "+" reaches in through it)
 * and `reload()` (pull-to-refresh; resolves when the list has reloaded).
 * `onCountChange(n)` reports how many there are, for the header summary.
 */
export default function AffirmationsList({ addRef, onCountChange }) {
  const [affirmations, setAffirmations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);

  // null = closed, { mode: "add" } or { mode: "edit", affirmation }
  const [modalState, setModalState] = useState(null);
  // The affirmation awaiting delete confirmation ({ ...affirmation, error? })
  const [deleteTarget, setDeleteTarget] = useState(null);
  // Delete is chosen inside the edit sheet: the confirm opens only once that
  // sheet has closed (iOS can't present a modal while another is dismissing —
  // same hand-off as ActionSheet: onDismiss, with a timer fallback).
  const pendingConfirm = useRef(null);
  const confirmTimer = useRef(null);

  /* ── Load all affirmations ── */
  const loadAll = useCallback(async () => {
    try {
      const all = await affirmationsApi.getAll();
      setAffirmations(all);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    onCountChange?.(loading || error ? null : affirmations.length);
  }, [affirmations.length, loading, error, onCountChange]);

  const openAdd = () => setModalState({ mode: "add" });

  useImperativeHandle(addRef, () => ({ openAdd, reload: loadAll }));

  /* ── CRUD ── */

  const handleAdd = async (name) => {
    try {
      await affirmationsApi.create({ name });
      // Refetch rather than patch (web FE parity): picks up the other
      // client's changes too
      await loadAll();
      setModalState(null);
      setActionError(null);
    } catch (err) {
      // The sheet stays open with the draft for a retry (as on the web FE)
      setActionError(err.message);
      setModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const handleEdit = async (name) => {
    const target = modalState?.affirmation;
    if (!target) return;
    try {
      await affirmationsApi.update(target._id, { name });
      await loadAll();
      setModalState(null);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      setModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const openPendingConfirm = () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    confirmTimer.current = null;
    const target = pendingConfirm.current;
    pendingConfirm.current = null;
    if (target) setDeleteTarget(target);
  };

  useEffect(() => () => clearTimeout(confirmTimer.current), []);

  // The sheet's trash icon: close the sheet, then ask in the centred
  // ConfirmModal like every other delete (web FE wording).
  const handleDelete = () => {
    const target = modalState?.affirmation;
    if (!target) return;
    setModalState(null);
    if (Platform.OS === "ios") {
      pendingConfirm.current = target;
      confirmTimer.current = setTimeout(openPendingConfirm, 600);
    } else {
      setDeleteTarget(target);
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    try {
      await affirmationsApi.remove(target._id);
      setAffirmations((prev) => prev.filter((a) => a._id !== target._id));
      setDeleteTarget(null);
      setActionError(null);
    } catch (err) {
      // Stays open for a retry, with the failure inside it
      setActionError(err.message);
      setDeleteTarget((t) => (t ? { ...t, error: err.message } : t));
    }
  };

  /* ── Render ── */

  const renderBody = () => {
    if (loading) {
      return <SkeletonList groups={2} variant="tiles" testID="affirmations-loading" />;
    }

    if (error) {
      // Only this section failed — the board above still works, so keep the
      // failure inline instead of taking over the whole tab.
      return (
        <View style={styles.errorCard}>
          <Ionicons name="cloud-offline-outline" size={22} color={colors.dangerText} />
          <View style={styles.errorText}>
            <Text style={styles.errorTitle}>Failed to load: {error}</Text>
            <Text style={styles.errorHint}>Is the backend running?</Text>
          </View>
          <Button title="Retry" variant="tonal" size="sm" onPress={loadAll} />
        </View>
      );
    }

    if (affirmations.length === 0 && !actionError) {
      return (
        <EmptyState
          compact
          icon="heart-outline"
          title="No affirmations yet — add one!"
          message='An affirmation is a short line you read daily (e.g. "Thank you blessing").'
          actionLabel="Add affirmation"
          onAction={openAdd}
          style={styles.empty}
        />
      );
    }

    return affirmations.map((affirmation, i) => {
      const tint = tints[i % tints.length];
      return (
        <Pressable
          key={affirmation._id}
          onPress={() => setModalState({ mode: "edit", affirmation })}
          accessibilityRole="button"
          accessibilityLabel={affirmation.name}
          accessibilityHint="Opens the affirmation to edit"
          style={({ pressed }) => [
            styles.card,
            { backgroundColor: tint.bg, borderColor: tint.border },
            pressed && styles.cardPressed,
          ]}
        >
          <Text style={styles.cardText}>{affirmation.name}</Text>
        </Pressable>
      );
    });
  };

  return (
    <>
      {actionError && (
        <Banner tone="danger" icon="alert" onDismiss={() => setActionError(null)}>
          {`Action failed: ${actionError}`}
        </Banner>
      )}

      {renderBody()}

      <AffirmationModal
        visible={modalState !== null}
        affirmation={
          modalState?.mode === "edit" ? modalState.affirmation : null
        }
        error={modalState?.error}
        onConfirm={modalState?.mode === "edit" ? handleEdit : handleAdd}
        onDelete={handleDelete}
        onCancel={() => setModalState(null)}
        onDismiss={openPendingConfirm}
      />

      <ConfirmModal
        visible={!!deleteTarget}
        title="Delete affirmation?"
        message={`Delete affirmation "${deleteTarget?.name}"?`}
        error={deleteTarget?.error}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  empty: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  errorCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    padding: spacing.md,
  },
  errorText: {
    flex: 1,
  },
  errorTitle: {
    ...type.callout,
    color: colors.dangerText,
  },
  errorHint: {
    ...type.footnote,
    marginTop: 2,
  },
  card: {
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.lg + 2,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.md,
  },
  cardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  cardText: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "600",
    letterSpacing: -0.2,
    color: colors.text,
  },
}));
