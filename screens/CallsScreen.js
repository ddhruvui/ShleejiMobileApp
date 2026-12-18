import React, { useState, useEffect, useCallback } from "react";
import { StyleSheet, View, Text, Pressable, ScrollView, RefreshControl } from "react-native";
import * as callsApi from "../api/calls";
import AddButton from "../components/AddButton";
import CallModal from "../components/CallModal";
import ConfirmModal from "../components/ConfirmModal";
import {
  ActionSheet,
  Avatar,
  Banner,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  IconButton,
  ProgressBar,
  ScreenHeader,
  SectionHeader,
  SkeletonList,
} from "../components/ui";
import { colors, radii, spacing, type, useBottomClearance } from "../theme";
import ReorderableList from "../components/ReorderableList";
import DragGrip from "../components/DragGrip";
import { targetPriority } from "../utils/reorder";

const SECTIONS = [
  { frequency: "biweekly", title: "Biweekly" },
  { frequency: "monthly", title: "Monthly" },
];

export default function CallsScreen() {
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const bottomClearance = useBottomClearance();

  // null = closed, { mode: "add" } or { mode: "edit", call }
  const [modalState, setModalState] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [menuTarget, setMenuTarget] = useState(null);
  // A person is being dragged by their grip: the list stops scrolling meanwhile
  const [dragging, setDragging] = useState(false);

  /* ── Load all calls ── */
  const loadAll = useCallback(async () => {
    try {
      const all = await callsApi.getAll();
      setCalls(all);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadAll();
  }, [loadAll]);

  /* ── CRUD (no optimistic updates: mutate via API, then refetch) ── */

  const handleSave = async ({ name, frequency }) => {
    const target = modalState?.mode === "edit" ? modalState.call : null;
    try {
      if (target) {
        await callsApi.update(target._id, { name, frequency });
      } else {
        await callsApi.create({ name, frequency });
      }
      await loadAll();
      setModalState(null);
      setActionError(null);
    } catch (err) {
      // The sheet stays open with the draft for a retry (as on the web FE)
      setActionError(err.message);
      setModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const handleToggleCalled = async (call) => {
    try {
      await callsApi.update(call._id, { done: !call.done });
      await loadAll();
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    }
  };

  // A person dropped (grip drag or a screen reader's Move up/down) at
  // `priority` within their section: one save — the server shifts the
  // others — then reload.
  const handleMoveCall = async (call, priority) => {
    try {
      await callsApi.update(call._id, { priority });
      await loadAll();
      setActionError(null);
    } catch (err) {
      await loadAll();
      setActionError(err.message);
    }
  };

  const handleDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    try {
      await callsApi.remove(target._id);
      await loadAll();
      setDeleteTarget(null);
      setActionError(null);
    } catch (err) {
      // Stay open for a retry (web FE parity), with the failure inside it
      setActionError(err.message);
      setDeleteTarget((t) => (t ? { ...t, error: err.message } : t));
    }
  };

  const openAdd = () => setModalState({ mode: "add" });

  /* ── Render ── */

  const renderCallRow = (call, idx, reorder) => (
    // Grip, checkbox, name and "⋯" are siblings so each is its own
    // screen-reader stop.
    <View
      key={call._id}
      style={[styles.row, idx > 0 && styles.rowDivider, reorder.lifted && styles.rowLifted]}
    >
      <DragGrip handle={reorder} style={styles.grip} />
      <Checkbox
        checked={call.done}
        tone="success"
        label={call.done ? `Mark ${call.name} as not called` : `Mark ${call.name} as called`}
        onPress={() => handleToggleCalled(call)}
      />
      <Pressable
        onPress={() => setModalState({ mode: "edit", call })}
        onLongPress={() => setMenuTarget(call)}
        accessibilityRole="button"
        accessibilityLabel={`${call.name}${call.done ? ", called" : ""}`}
        accessibilityHint="Opens the call to edit. Long press for more actions."
        style={({ pressed }) => [styles.rowBody, pressed && styles.rowPressed]}
      >
        <Avatar name={call.name} size={34} />
        <Text style={[styles.name, call.done && styles.nameDone]} numberOfLines={2}>
          {call.name}
        </Text>
      </Pressable>
      <IconButton
        icon="ellipsis-horizontal"
        label={`More actions for ${call.name}`}
        size="sm"
        onPress={() => setMenuTarget(call)}
      />
    </View>
  );

  const renderBody = () => {
    if (loading) {
      return (
        <View style={styles.padded}>
          <SkeletonList groups={2} rows={2} />
        </View>
      );
    }

    if (error) {
      return <ErrorState message={error} onRetry={loadAll} />;
    }

    if (calls.length === 0 && !actionError) {
      return (
        <EmptyState
          icon="call-outline"
          title="No calls yet — add one!"
          message="A call is someone you must ring biweekly (twice a month) or monthly."
          actionLabel="Add a call"
          onAction={openAdd}
          style={{ paddingBottom: bottomClearance }}
        />
      );
    }

    return (
      <ScrollView
        // Sheets opened from rows in here (edit task, every panel's forms,
        // affirmations) sit under this ScrollView in the responder tree: with
        // the default "never" the first tap on a sheet's Save only dismissed
        // the keyboard and the press was lost.
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!dragging}
        contentContainerStyle={[styles.listContent, { paddingBottom: bottomClearance }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {actionError && (
          <Banner tone="danger" icon="alert" onDismiss={() => setActionError(null)}>
            {`Action failed: ${actionError}`}
          </Banner>
        )}

        {SECTIONS.map(({ frequency, title }) => {
          const sectionCalls = calls.filter((c) => c.frequency === frequency);
          const called = sectionCalls.filter((c) => c.done).length;
          return (
            <View key={frequency} style={styles.section}>
              <SectionHeader
                title={title}
                right={
                  sectionCalls.length > 0 ? (
                    <Text style={styles.sectionCount}>
                      {called} / {sectionCalls.length}
                    </Text>
                  ) : null
                }
              />
              {sectionCalls.length === 0 ? (
                <Text style={styles.sectionEmpty}>{`No ${frequency} calls.`}</Text>
              ) : (
                <>
                  <ProgressBar
                    value={called / sectionCalls.length}
                    tone={called === sectionCalls.length ? "success" : "primary"}
                    height={5}
                    style={styles.progress}
                  />
                  <Card padded={false} style={styles.sectionCard}>
                    {/* People reorder within their section by their grip */}
                    <ReorderableList
                      items={sectionCalls}
                      getId={(call) => call._id}
                      getLabel={(call) => call.name}
                      gripLabel={(call) => `Reorder ${call.name}`}
                      onDragStateChange={setDragging}
                      onMove={(call, to) =>
                        handleMoveCall(
                          call,
                          targetPriority(
                            sectionCalls.map((c) => c.priority),
                            to,
                          ),
                        )
                      }
                    >
                      {renderCallRow}
                    </ReorderableList>
                  </Card>
                </>
              )}
            </View>
          );
        })}
      </ScrollView>
    );
  };

  const calledCount = calls.filter((c) => c.done).length;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Calls"
        subtitle={
          !loading && !error && calls.length > 0
            ? `${calledCount} of ${calls.length} called`
            : undefined
        }
        right={<AddButton label="Add call" onPress={openAdd} />}
      />

      {renderBody()}

      <ActionSheet
        visible={menuTarget !== null}
        title={menuTarget?.name}
        subtitle={menuTarget?.frequency === "monthly" ? "Monthly" : "Biweekly"}
        onClose={() => setMenuTarget(null)}
        // These closures capture this render's menuTarget, so they still see
        // the person after the menu has cleared it and finished closing.
        actions={[
          {
            key: "edit",
            label: "Edit call",
            icon: "pencil",
            onPress: () => setModalState({ mode: "edit", call: menuTarget }),
          },
          {
            key: "delete",
            label: "Delete call",
            icon: "trash-outline",
            destructive: true,
            onPress: () => setDeleteTarget(menuTarget),
          },
        ]}
      />

      <CallModal
        visible={modalState !== null}
        call={modalState?.mode === "edit" ? modalState.call : null}
        error={modalState?.error}
        onConfirm={handleSave}
        onCancel={() => setModalState(null)}
      />

      <ConfirmModal
        visible={deleteTarget !== null}
        message={`Delete call "${deleteTarget?.name}"?`}
        error={deleteTarget?.error}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  padded: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  section: {
    marginBottom: spacing.xl,
  },
  sectionCount: {
    ...type.caption,
    color: colors.textSecondary,
  },
  sectionEmpty: {
    ...type.subhead,
    color: colors.textTertiary,
    paddingHorizontal: spacing.xs,
  },
  progress: {
    marginHorizontal: spacing.xs,
    marginBottom: spacing.md,
  },
  sectionCard: {
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingRight: spacing.xs,
    paddingLeft: spacing.xs,
    backgroundColor: colors.surface,
  },
  // The person being dragged, outlined in the brand colour
  rowLifted: {
    borderRadius: radii.md,
    borderTopColor: "transparent",
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  grip: {
    marginRight: -spacing.xs,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  rowBody: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderRadius: 10,
    paddingHorizontal: spacing.xs,
  },
  rowPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  name: {
    ...type.callout,
    flex: 1,
    marginLeft: spacing.sm,
  },
  nameDone: {
    textDecorationLine: "line-through",
    color: colors.textTertiary,
  },
});
