import React, { useState, useEffect, useCallback } from "react";
import { StyleSheet, View, Text, Pressable } from "react-native";
import * as lifeEventsApi from "../api/lifeevents";
import * as tasksApi from "../api/tasks";
import AddButton from "./AddButton";
import LifeEventModal from "./LifeEventModal";
import ConfirmModal from "./ConfirmModal";
import {
  ActionSheet,
  Badge,
  Banner,
  BlockHead,
  Card,
  Checkbox,
  EmptyState,
  IconButton,
  LoadingState,
} from "./ui";
import { HIT_TARGET, colors, radii, spacing, type, themed } from "../theme";
import { todayDateKey } from "../utils/ecd";
import { daysAway, longDate, shortDate, soonestFirst } from "../utils/planner";

/**
 * Dates that come back every year, the next one first (mirrors web FE
 * `LifeEventsPanel`).
 */
export default function LifeEventsSection({ onTasksChanged }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Modal states
  const [modalState, setModalState] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  // "⋯" menu: the id is kept while the sheet animates closed so its title
  // doesn't blank out mid-dismiss.
  const [menuId, setMenuId] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const loadEvents = useCallback(async () => {
    try {
      const all = await lifeEventsApi.getAll();
      setEvents(all);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const openMenu = (id) => {
    setMenuId(id);
    setMenuOpen(true);
  };

  /* ── Life event CRUD (no optimistic updates: mutate via API, then refetch) ── */

  const handleSaveEvent = async (draft) => {
    if (!modalState) return;
    try {
      if (modalState.mode === "add") {
        await lifeEventsApi.create({ name: draft.name, date: draft.date });
      } else {
        const current = modalState.lifeEvent;
        await lifeEventsApi.update(current._id, {
          name: draft.name,
          date: draft.date,
        });
        // A rename mirrors onto the linked todo task (the task's date is this
        // year's occurrence — moving the anniversary doesn't reschedule it)
        if (current.todoTaskId && draft.name !== current.name) {
          await tasksApi.update(current.todoTaskId, { name: draft.name });
          onTasksChanged();
        }
      }
      await loadEvents();
      setModalState(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const handleToggleDone = async (event) => {
    try {
      await lifeEventsApi.update(event._id, { done: !event.done });
      // Mirror onto the linked todo task while one exists
      if (event.todoTaskId) {
        await tasksApi.update(event.todoTaskId, { done: !event.done });
        onTasksChanged();
      }
      await loadEvents();
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteEvent = async () => {
    if (!deleteTarget) return;
    try {
      // The todo task created for this year (if any) is deliberately kept
      await lifeEventsApi.remove(deleteTarget._id);
      await loadEvents();
      setDeleteTarget(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteTarget((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  /* ── Render ── */

  if (loading) {
    return <LoadingState compact label="Loading life events…" />;
  }

  const today = todayDateKey();
  // The next date comes first, so there is no order to set by hand
  const rows = soonestFirst(events, today);
  const menuEvent = rows.find((e) => e._id === menuId);
  const menuActions = menuEvent
    ? [
        {
          key: "edit",
          label: "Edit life event",
          icon: "pencil",
          onPress: () => setModalState({ mode: "edit", lifeEvent: menuEvent }),
        },
        {
          key: "delete",
          label: "Delete life event",
          icon: "trash-outline",
          destructive: true,
          onPress: () => setDeleteTarget(menuEvent),
        },
      ]
    : [];

  return (
    <View>
      <BlockHead title="Birthdays and anniversaries">
        <AddButton label="Add life event" onPress={() => setModalState({ mode: "add" })} />
      </BlockHead>
      {error && (
        <Banner tone="danger" onDismiss={() => setError(null)}>
          {`Action failed: ${error}`}
        </Banner>
      )}

      {events.length > 0 && (
        <Card padded={false} style={styles.list}>
          {rows.map((event, idx) => {
            const when = `${daysAway(event.next, today)}, ${longDate(event.next)}`;
            const inTodo = !!event.todoTaskId;
            // Something to tick only around the day itself
            const tickable = inTodo || event.next === today;
            // Last year's tick says nothing about the date that is coming
            const done = event.done && tickable;
            return (
              <View
                key={event._id}
                style={[styles.row, idx > 0 && styles.rowDivider]}
              >
                {/* Until it can be ticked the row shows when it is */}
                {tickable ? (
                  <Checkbox
                    checked={!!event.done}
                    label={
                      event.done
                        ? `Mark "${event.name}" as not done`
                        : `Mark "${event.name}" as done`
                    }
                    onPress={() => handleToggleDone(event)}
                    style={styles.checkbox}
                  />
                ) : (
                  <View style={styles.when} testID={`lifeevent-when-${event._id}`}>
                    <Text style={styles.whenDay}>{Number(event.next.slice(8))}</Text>
                    <Text style={styles.whenMonth}>
                      {shortDate(event.next).slice(0, 3)}
                    </Text>
                  </View>
                )}
                <Pressable
                  testID={`lifeevent-${event._id}`}
                  onPress={() =>
                    setModalState({ mode: "edit", lifeEvent: event })
                  }
                  onLongPress={() => openMenu(event._id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${event.name}${
                    done ? ", done" : ""
                  }, ${when}${inTodo ? ", in todo" : ""}`}
                  accessibilityHint="Opens the life event. Long press for more actions."
                  style={({ pressed }) => [
                    styles.main,
                    pressed && styles.mainPressed,
                  ]}
                >
                  <Text
                    style={[styles.name, done && styles.nameDone]}
                    numberOfLines={2}
                  >
                    {event.name}
                  </Text>
                  {/* Same slot the todo uses for the ECD badge */}
                  <View style={styles.metaRow}>
                    <Text style={type.footnote}>{when}</Text>
                    {inTodo && (
                      <Badge label="in todo" tone="primary" />
                    )}
                  </View>
                </Pressable>
                <IconButton
                  icon="ellipsis-horizontal"
                  label={`More actions for ${event.name}`}
                  onPress={() => openMenu(event._id)}
                />
              </View>
            );
          })}
        </Card>
      )}

      {events.length === 0 && (
        <EmptyState
          compact
          icon="gift-outline"
          title="No life events yet — add one!"
          message="A life event is a date that repeats every year (like a birthday); it lands in your todo on the day."
        />
      )}

      {/* Modals */}
      <ActionSheet
        visible={menuOpen}
        title={menuEvent?.name}
        subtitle={
          menuEvent
            ? `Every year, next on ${longDate(menuEvent.next)}`
            : undefined
        }
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />

      <LifeEventModal
        visible={!!modalState}
        lifeEvent={
          modalState?.mode === "edit" ? modalState.lifeEvent : undefined
        }
        error={modalState?.error}
        onConfirm={handleSaveEvent}
        onCancel={() => setModalState(null)}
      />

      <ConfirmModal
        visible={!!deleteTarget}
        message={`Delete life event "${deleteTarget?.name}"? It will no longer be added to your todo each year (this year's task, if already added, stays).`}
        error={deleteTarget?.error}
        onConfirm={handleDeleteEvent}
        onCancel={() => setDeleteTarget(null)}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  list: {
    marginBottom: spacing.xxl,
  },
  /* Rows mirror the todo's TaskCard (square checkbox, inline date badge,
     "⋯" menu) so the two lists feel identical. */
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: spacing.xs,
    paddingRight: spacing.xs,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  when: {
    width: HIT_TARGET,
    height: HIT_TARGET,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.xs,
    marginLeft: spacing.sm,
    marginRight: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
  },
  whenDay: {
    ...type.headline,
    lineHeight: 20,
    color: colors.accentText,
  },
  whenMonth: {
    ...type.caption,
    color: colors.accentText,
  },
  checkbox: {
    marginLeft: spacing.xs,
  },
  main: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingRight: spacing.xs,
  },
  mainPressed: {
    opacity: 0.6,
  },
  name: {
    ...type.callout,
    fontWeight: "500",
  },
  nameDone: {
    textDecorationLine: "line-through",
    color: colors.textTertiary,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
}));
