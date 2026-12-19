import React, {
  useState,
  useEffect,
  useCallback,
  useImperativeHandle,
} from "react";
import { StyleSheet, View, Text, Pressable } from "react-native";
import * as eventsApi from "../api/events";
import * as headersApi from "../api/headers";
import * as tasksApi from "../api/tasks";
import EventModal from "./EventModal";
import ScheduleEventModal from "./ScheduleEventModal";
import AddEventTaskModal from "./AddEventTaskModal";
import CollapseToggle from "./CollapseToggle";
import ReorderableList from "./ReorderableList";
import DragGrip from "./DragGrip";
import { targetPriority } from "../utils/reorder";
import ConfirmModal from "./ConfirmModal";
import {
  ActionSheet,
  Banner,
  BannerText,
  Button,
  Card,
  Checkbox,
  CountPill,
  EmptyState,
  IconButton,
  LoadingState,
} from "./ui";
import { formatDateKey } from "../utils/ecd";
import { colors, radii, spacing, type, HIT_TARGET } from "../theme";

/**
 * Event tasks are plain strings and may repeat, so each row gets a stable key
 * from its name and how many times that name came before it (mirrors the web
 * FE's `keyedTasks`).
 */
function keyedTasks(tasks) {
  const seen = new Map();
  return tasks.map((name, index) => {
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    return { name, index, key: `${name}#${n}` };
  });
}

const EMPTY = new Set();

export default function EventsSection({ onTasksAdded, onViewTodo, addRef, onDragStateChange }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  // Ids of the events whose task list is open (mirrors the web FE's
  // accordion): the first event starts open, an added/edited event opens.
  const [expanded, setExpanded] = useState(new Set());

  // Modal states
  const [eventModalState, setEventModalState] = useState(null);
  const [scheduleState, setScheduleState] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  // The event the card's "+" is adding a task to (with any save error)
  const [addTaskTarget, setAddTaskTarget] = useState(null);
  const [addingTask, setAddingTask] = useState(false);
  // Each event's ticked task rows (indices into event.tasks), keyed by id.
  // Ticks point at positions, so they're cleared whenever the list changes.
  const [selection, setSelection] = useState(new Map());
  // "⋯" menu: the id is kept while the sheet animates closed so its title
  // doesn't blank out mid-dismiss.
  const [menuId, setMenuId] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // This panel has no toolbar of its own: TodoScreen's title-bar "+" opens the
  // add-event modal through this handle while the Events view is showing.
  useImperativeHandle(addRef, () => ({
    openAdd: () => setEventModalState({ mode: "add" }),
  }));

  const loadEvents = useCallback(async () => {
    try {
      const all = await eventsApi.getAll();
      setEvents(all);
      // Seed only when nothing is open yet so a reload never collapses rows
      if (all.length > 0)
        setExpanded((prev) => (prev.size > 0 ? prev : new Set([all[0]._id])));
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

  const expand = (id) => setExpanded((prev) => new Set(prev).add(id));

  const toggleExpanded = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectedIn = (id) => selection.get(id) || EMPTY;

  const setSelected = (id, next) =>
    setSelection((prev) => new Map(prev).set(id, next));

  const clearSelected = (id) =>
    setSelection((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });

  const toggleTask = (id, index) => {
    const next = new Set(selectedIn(id));
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelected(id, next);
  };

  const toggleAll = (event) =>
    setSelected(
      event._id,
      selectedIn(event._id).size === event.tasks.length
        ? new Set()
        : new Set(event.tasks.map((_, i) => i)),
    );

  const openMenu = (id) => {
    setMenuId(id);
    setMenuOpen(true);
  };

  /* ── Event CRUD ── */

  const handleSaveEvent = async (draft) => {
    if (!eventModalState) return;
    try {
      if (eventModalState.mode === "add") {
        const created = await eventsApi.create(draft);
        if (created?._id) expand(created._id);
      } else {
        // Edit renames only — the tasks (and their ticks) are untouched
        await eventsApi.update(eventModalState.event._id, { name: draft.name });
        expand(eventModalState.event._id);
      }
      await loadEvents();
      setEventModalState(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setEventModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  // An event card dropped (grip drag or a screen reader's Move up/down) at
  // `priority`: one save — the server shifts the others — then reload.
  const handleMoveEvent = async (event, priority) => {
    try {
      await eventsApi.update(event._id, { priority });
      await loadEvents();
      setError(null);
    } catch (err) {
      await loadEvents();
      setError(err.message);
    }
  };

  // A task of the event dropped (grip drag or a screen reader's Move up/down)
  // at index `to`: the event's task list is replaced once. No barrier.
  const handleDropTask = async (event, from, to) => {
    const tasks = [...event.tasks];
    const [moved] = tasks.splice(from, 1);
    tasks.splice(to, 0, moved);
    clearSelected(event._id);
    try {
      await eventsApi.update(event._id, { tasks });
      await loadEvents();
      setError(null);
    } catch (err) {
      await loadEvents();
      setError(err.message);
    }
  };

  // The card's "+": one task appended to the event's list. Ticks keep their
  // positions (nothing before them moved); the event opens.
  const handleAddTask = async (name) => {
    if (!addTaskTarget) return;
    setAddingTask(true);
    try {
      await eventsApi.update(addTaskTarget._id, {
        tasks: [...addTaskTarget.tasks, name],
      });
      expand(addTaskTarget._id);
      await loadEvents();
      setAddTaskTarget(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The sheet stays open; show the failure inside it too
      setAddTaskTarget((s) => (s ? { ...s, error: err.message } : s));
    } finally {
      setAddingTask(false);
    }
  };

  // A task row's trash: the event's list without it, saved once. Ticks after
  // it shift up one so the same tasks stay ticked. An event keeps at least
  // one task (the server requires it), so the last one can't go.
  const handleDeleteTask = async (event, index) => {
    if (event.tasks.length <= 1) return;
    const tasks = event.tasks.filter((_, i) => i !== index);
    const shifted = new Set();
    for (const i of selectedIn(event._id)) {
      if (i < index) shifted.add(i);
      else if (i > index) shifted.add(i - 1);
    }
    try {
      await eventsApi.update(event._id, { tasks });
      setSelected(event._id, shifted);
      await loadEvents();
      setError(null);
    } catch (err) {
      await loadEvents();
      setError(err.message);
    }
  };

  const handleDeleteEvent = async () => {
    if (!deleteTarget) return;
    try {
      await eventsApi.remove(deleteTarget._id);
      setEvents((prev) => prev.filter((e) => e._id !== deleteTarget._id));
      setDeleteTarget(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteTarget((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  /* ── Add event tasks to the todo ──
   * Tasks land under a header named after the event — reused when one
   * already exists so later additions join it — with the chosen date as
   * their ECD. */
  const handleSchedule = async (draft) => {
    if (!scheduleState) return;
    const { event } = scheduleState;
    try {
      const eventKey = event.name.trim().toLowerCase();
      const existing = (await headersApi.getAll()).find(
        (h) => h.name.trim().toLowerCase() === eventKey,
      );
      const header =
        existing || (await headersApi.create({ name: event.name }));
      // Create sequentially so tasks keep the event's order
      for (const taskName of draft.tasks) {
        await tasksApi.create({
          name: taskName,
          headerId: header._id,
          notes: "",
          ecd: { type: "date", value: draft.date },
        });
      }
      setScheduleState(null);
      clearSelected(event._id);
      setError(null);
      setNotice(
        `Added ${draft.tasks.length} task${draft.tasks.length === 1 ? "" : "s"} under "${event.name}" for ${formatDateKey(draft.date)}.`,
      );
      onTasksAdded();
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setScheduleState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  /* ── Render ── */

  if (loading) {
    return <LoadingState compact label="Loading events…" />;
  }

  const menuEvent = events.find((e) => e._id === menuId);
  const menuCount = menuEvent ? menuEvent.tasks.length : 0;
  const menuActions = menuEvent
    ? [
        {
          key: "edit",
          label: "Edit event",
          icon: "pencil",
          onPress: () => setEventModalState({ mode: "edit", event: menuEvent }),
        },
        {
          key: "delete",
          label: "Delete event",
          icon: "trash-outline",
          destructive: true,
          onPress: () => setDeleteTarget(menuEvent),
        },
      ]
    : [];

  return (
    <View>
      {error && (
        <Banner tone="danger" onDismiss={() => setError(null)}>
          {`Action failed: ${error}`}
        </Banner>
      )}
      {notice && (
        <Banner
          tone="success"
          icon="checkmark"
          onDismiss={() => setNotice(null)}
        >
          <BannerText style={styles.noticeText}>{notice}</BannerText>
          {onViewTodo && (
            <Button
              title="View in todo"
              variant="ghost"
              icon="arrow-forward"
              onPress={onViewTodo}
              style={styles.noticeLink}
            />
          )}
        </Banner>
      )}

      {/* Event cards reorder by the grip in their title row */}
      <ReorderableList
        items={events}
        getId={(event) => event._id}
        getLabel={(event) => event.name}
        gripLabel={(event) => `Reorder event ${event.name}`}
        onDragStateChange={onDragStateChange}
        onMove={(event, to) =>
          handleMoveEvent(
            event,
            targetPriority(
              events.map((e) => e.priority),
              to,
            ),
          )
        }
      >
      {(event, _index, eventReorder) => {
        const isOpen = expanded.has(event._id);
        const count = event.tasks.length;
        const picked = selectedIn(event._id);
        const allPicked = count > 0 && picked.size === count;
        return (
          <Card key={event._id} padded={false} style={styles.card}>
            <View style={styles.head}>
              <DragGrip
                handle={eventReorder}
                testID={`event-grip-${event._id}`}
                style={styles.headGrip}
              />
              {/* Select-all for this event's tasks, right after the grip
                  (a dash while only some are ticked) */}
              <Checkbox
                checked={allPicked}
                mixed={picked.size > 0}
                disabled={count === 0}
                label={`Select all tasks in ${event.name}`}
                onPress={() => toggleAll(event)}
                style={styles.headCheck}
              />
              <View style={[styles.headText, styles.headTextSortable]}>
                {/* A tap on the name folds the event too (the chevron
                    stays the screen-reader control); only the name */}
                <Text
                  style={[styles.eventName, styles.nameToggle]}
                  numberOfLines={2}
                  accessibilityRole="header"
                  suppressHighlighting
                  onPress={() => toggleExpanded(event._id)}
                  testID={`event-name-${event._id}`}
                >
                  {event.name}
                </Text>
                {!isOpen && count > 0 ? (
                  <Text style={styles.meta} numberOfLines={1}>
                    {event.tasks.join(" · ")}
                  </Text>
                ) : null}
              </View>
              {/* The same count badge and "+" as a Todo header */}
              <CountPill count={count} />
              {/* Calendar: the ticked tasks go to the todo on a date picked
                  next, so it waits for a tick */}
              <IconButton
                icon="calendar-outline"
                label={`Add ${event.name} to todo`}
                color={colors.primary}
                disabled={picked.size === 0}
                onPress={() =>
                  setScheduleState({
                    event,
                    tasks: event.tasks.filter((_, i) => picked.has(i)),
                  })
                }
              />
              {/* "+" adds a task to the event, like a header's Add task */}
              <IconButton
                icon="add"
                label={`Add task to ${event.name}`}
                color={colors.primary}
                onPress={() => setAddTaskTarget(event)}
              />
              <IconButton
                icon="ellipsis-horizontal"
                label={`More actions for ${event.name}`}
                onPress={() => openMenu(event._id)}
              />
              {/* Expand/collapse at the very right, like every collapsible
                  section */}
              <CollapseToggle
                title={event.name}
                open={isOpen}
                onToggle={() => toggleExpanded(event._id)}
                testID={`toggle-event-${event._id}`}
              />
            </View>

            {isOpen && (
              <View style={styles.body}>
                {/* The event's tasks reorder by their grip (no barrier) */}
                <ReorderableList
                  items={keyedTasks(event.tasks)}
                  getId={(row) => row.key}
                  getLabel={(row) => row.name}
                  onDragStateChange={onDragStateChange}
                  onMove={(row, to) => handleDropTask(event, row.index, to)}
                >
                {({ name: task, key, index }, i, reorder) => {
                  const checked = picked.has(index);
                  return (
                    <View
                      key={key}
                      style={[
                        styles.taskRow,
                        i > 0 && styles.taskDivider,
                        checked && styles.taskRowSelected,
                        reorder.lifted && styles.taskRowLifted,
                      ]}
                    >
                      <DragGrip
                        handle={reorder}
                        testID={`event-task-grip-${key}`}
                        style={styles.grip}
                      />
                      <Checkbox
                        checked={checked}
                        label={`Select ${task}`}
                        onPress={() => toggleTask(event._id, index)}
                      />
                      {/* The name is a larger tap target for the same
                          toggle; the checkbox announces it */}
                      <Pressable
                        onPress={() => toggleTask(event._id, index)}
                        style={styles.taskNameHit}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      >
                        <Text style={styles.taskName}>{task}</Text>
                      </Pressable>
                      {/* Removes the task from the event; the last one
                          can't go (an event keeps at least one task) */}
                      <IconButton
                        icon="trash-outline"
                        label={`Delete task ${task}`}
                        disabled={count <= 1}
                        onPress={() => handleDeleteTask(event, index)}
                      />
                    </View>
                  );
                }}
                </ReorderableList>
              </View>
            )}
          </Card>
        );
      }}
      </ReorderableList>

      {events.length === 0 && (
        <EmptyState
          compact
          icon="albums-outline"
          title="No events yet — add one!"
          message={
            'An event is a reusable bundle of tasks (e.g. "Burger Night") you can drop into your todo for any date.'
          }
        />
      )}
      {events.length > 0 && (
        <Text style={styles.hint}>
          An event is a reusable bundle of tasks you can drop into your todo for
          any date.
        </Text>
      )}

      {/* Modals */}
      <ActionSheet
        visible={menuOpen}
        title={menuEvent?.name}
        subtitle={
          menuEvent ? `${menuCount} task${menuCount === 1 ? "" : "s"}` : undefined
        }
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />

      <EventModal
        visible={!!eventModalState}
        event={
          eventModalState?.mode === "edit" ? eventModalState.event : undefined
        }
        error={eventModalState?.error}
        onConfirm={handleSaveEvent}
        onCancel={() => setEventModalState(null)}
      />

      <ScheduleEventModal
        visible={!!scheduleState}
        event={scheduleState?.event}
        tasks={scheduleState?.tasks}
        error={scheduleState?.error}
        onConfirm={handleSchedule}
        onCancel={() => setScheduleState(null)}
      />

      <AddEventTaskModal
        visible={!!addTaskTarget}
        eventName={addTaskTarget?.name}
        busy={addingTask}
        error={addTaskTarget?.error}
        onConfirm={handleAddTask}
        onCancel={() => setAddTaskTarget(null)}
      />

      <ConfirmModal
        visible={!!deleteTarget}
        message={`Delete event "${deleteTarget?.name}"? Tasks already added to the todo stay.`}
        error={deleteTarget?.error}
        onConfirm={handleDeleteEvent}
        onCancel={() => setDeleteTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // A section name that folds its section on tap: as wide as the text, so
  // the rest of the row doesn't react
  nameToggle: {
    alignSelf: "flex-start",
  },
  noticeText: {
    color: colors.successText,
  },
  noticeLink: {
    alignSelf: "flex-start",
    paddingHorizontal: 0,
    minHeight: HIT_TARGET,
  },
  card: {
    marginBottom: spacing.md,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: spacing.xs,
  },
  headGrip: {
    marginLeft: spacing.xs,
  },
  // Lines up over the task rows' checkboxes
  headCheck: {
    marginLeft: spacing.md - spacing.sm,
  },
  // The grip sits before the name, so the name keeps only a small inset
  headTextSortable: {
    paddingLeft: spacing.xs,
  },
  headText: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    minHeight: HIT_TARGET + spacing.xl,
    paddingVertical: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
  },
  eventName: {
    ...type.headline,
  },
  meta: {
    ...type.footnote,
    marginTop: 2,
  },
  body: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    paddingLeft: spacing.xs, // the grips take the left inset
    paddingRight: spacing.xs,
    paddingBottom: spacing.sm,
  },
  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: HIT_TARGET + spacing.xs,
  },
  // The task being dragged, outlined in the brand colour
  taskRowLifted: {
    borderRadius: radii.md,
    borderTopColor: "transparent",
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  grip: {
    marginRight: -spacing.sm,
  },
  taskDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  taskRowSelected: {
    backgroundColor: colors.primarySoft,
  },
  taskNameHit: {
    flex: 1,
    minHeight: HIT_TARGET,
    justifyContent: "center",
  },
  taskName: {
    ...type.callout,
    fontWeight: "400",
    paddingVertical: spacing.sm,
  },

  hint: {
    ...type.footnote,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
});
