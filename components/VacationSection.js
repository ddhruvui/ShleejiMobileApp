import React, { useState, useEffect, useCallback } from "react";
import { StyleSheet, View, Text, Pressable } from "react-native";
import * as vacationsApi from "../api/vacations";
import * as eventsApi from "../api/events";
import * as tasksApi from "../api/tasks";
import { addListToTodo } from "../utils/lists";
import { plural } from "../utils/sunrise";
import AddButton from "./AddButton";
import VacationModal from "./VacationModal";
import RedateModal from "./RedateModal";
import ConfirmModal from "./ConfirmModal";
import {
  ActionSheet,
  Badge,
  Banner,
  BannerText,
  BlockHead,
  Button,
  Card,
  Choices,
  EmptyState,
  IconButton,
  LoadingState,
  Sheet,
  SheetActions,
} from "./ui";
import { colors, radii, spacing, type, themed } from "../theme";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * "2026-09-03" → "3 Sep 2026". Parsed by component, never via `new Date(...)`,
 * which would shift a day across timezones — the same rule the rest of the app
 * follows for date strings.
 */
function formatDay(day) {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${SHORT_MONTHS[month - 1]} ${year}`;
}

/** Whole days a range covers, both ends inclusive — a one-day trip is 1. */
function lengthOf(vacation) {
  return (
    Math.round(
      (Date.parse(`${vacation.endDate}T00:00:00Z`) -
        Date.parse(`${vacation.startDate}T00:00:00Z`)) /
        86400000,
    ) + 1
  );
}

function dayBefore(day) {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10);
}

/** The day after a vacation ends — the sensible default when re-dating out of it. */
function dayAfter(day) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86400000)
    .toISOString()
    .slice(0, 10);
}

/** Status badge per range: on now (info), upcoming (brand), past (neutral). */
const STATUS = {
  active: { label: "on now", tone: "info", icon: "sunny" },
  upcoming: { label: "upcoming", tone: "primary", icon: "calendar-outline" },
  past: { label: "past", tone: "neutral", icon: undefined },
};

/**
 * Vacation view: book time off, correct a trip after the fact, and re-date the
 * tasks that fall inside one.
 *
 * The re-date list only ever offers **one-time dated tasks**, because they are
 * the only kind that can be moved — a recurring task cannot be pushed without
 * permanently rewriting its schedule, so the backend exempts those days
 * instead. Every move here is sent with `vacationMove: true`, which is what
 * stops a trip booked in advance being read as procrastination: the reschedule
 * happens before the vacation starts, so its timestamp alone proves nothing.
 */
export default function VacationSection({ onTasksChanged, onVacationsChanged }) {
  const [vacations, setVacations] = useState([]);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modalState, setModalState] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  // The range whose "⋯" menu (edit / delete) is open.
  const [menuFor, setMenuFor] = useState(null);

  const [openTasksFor, setOpenTasksFor] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  // The task being re-dated and the vacation it sits in (the sheet's default
  // is the first day back); null while no re-date sheet is open.
  const [redating, setRedating] = useState(null);
  const [redateBusy, setRedateBusy] = useState(false);

  // The reusable lists, for packing, and the trip being packed for
  const [lists, setLists] = useState([]);
  const [packing, setPacking] = useState(null); // { vacation, picked, error? }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [all, current] = await Promise.all([
        vacationsApi.getAll(),
        vacationsApi.getStatus(),
      ]);
      setVacations(all);
      setStatus(current);
      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }, []);

  /** After a change: the calendar, the banner and the reminders follow too. */
  const reload = async () => {
    await load();
    await onVacationsChanged?.();
  };

  useEffect(() => {
    load();
  }, [load]);

  /* ── Vacation CRUD (no optimistic updates: mutate via API, then refetch) ── */

  const handleSave = async (draft) => {
    if (!modalState) return;
    try {
      if (modalState.mode === "add") {
        await vacationsApi.create(draft);
      } else {
        await vacationsApi.update(modalState.vacation._id, draft);
      }
      await reload();
      setModalState(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      setModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await vacationsApi.remove(deleteTarget._id);
      if (openTasksFor === deleteTarget._id) setOpenTasksFor(null);
      await reload();
      setDeleteTarget(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The confirm stays open; show the failure inside it too
      setDeleteTarget((t) => (t ? { ...t, error: err.message } : t));
    }
  };

  /** Run one change to a trip, then show everything as it now is. */
  const change = async (work) => {
    setBusy(true);
    try {
      await work();
      await reload();
      if (openTasksFor) setTasks(await vacationsApi.getTasks(openTasksFor));
      setError(null);
      await onTasksChanged();
      return true;
    } catch (err) {
      setError(err.message);
      setPacking((p) => (p ? { ...p, error: err.message } : p));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Everything dated inside the trip goes to the first day back. */
  const handleMoveAllAfter = (vacation) =>
    change(async () => {
      const inside = await vacationsApi.getTasks(vacation._id);
      for (const task of inside) {
        await tasksApi.update(task._id, {
          ecd: { type: "date", value: dayAfter(vacation.endDate) },
          vacationMove: true,
        });
      }
    });

  const openPacking = async (vacation) => {
    try {
      const all = await eventsApi.getAll();
      setLists(all);
      setPacking({
        vacation,
        picked: (vacation.packLists ?? []).filter((id) =>
          all.some((l) => l._id === id),
        ),
      });
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const togglePacked = (id) =>
    setPacking((p) => ({
      ...p,
      picked: p.picked.includes(id)
        ? p.picked.filter((other) => other !== id)
        : [...p.picked, id],
    }));

  /** The chosen lists become tasks for the day before the trip. */
  const handlePack = async () => {
    const { vacation, picked } = packing;
    const eve = dayBefore(vacation.startDate);
    const packed = await change(async () => {
      for (const list of lists.filter((l) => picked.includes(l._id))) {
        await addListToTodo(list.name, list.tasks, eve < today ? today : eve);
      }
      await vacationsApi.update(vacation._id, { packLists: picked, packed: true });
    });
    if (packed) setPacking(null);
  };

  /* ── The re-date list ── */

  const handleToggleTasks = async (vacation) => {
    if (openTasksFor === vacation._id) {
      setOpenTasksFor(null);
      return;
    }
    setOpenTasksFor(vacation._id);
    setTasksLoading(true);
    try {
      setTasks(await vacationsApi.getTasks(vacation._id));
      setError(null);
    } catch (err) {
      setError(err.message);
      setTasks([]);
    }
    setTasksLoading(false);
  };

  const handleRedate = async (date) => {
    if (!redating) return;
    const { task, vacation } = redating;
    setRedateBusy(true);
    try {
      // vacationMove is the whole point of this flow: without it the backend
      // would read a planned move as an unexcused postpone.
      await tasksApi.update(task._id, {
        ecd: { type: "date", value: date },
        vacationMove: true,
      });
      setTasks(await vacationsApi.getTasks(vacation._id));
      setRedating(null);
      setError(null);
      if (onTasksChanged) await onTasksChanged();
    } catch (err) {
      // The sheet stays open so the pick can be retried (as on the web FE).
      setError(err.message);
      setRedating((r) => (r ? { ...r, error: err.message } : r));
    } finally {
      setRedateBusy(false);
    }
  };

  const today = status?.today ?? "";
  const activeId = status?.active?._id ?? null;

  /* ── Render ── */

  if (loading) {
    return <LoadingState compact label="Loading vacations…" />;
  }

  const rangeLabel = (v) => `${formatDay(v.startDate)} → ${formatDay(v.endDate)}`;
  const statusOf = (v) =>
    v._id === activeId ? STATUS.active : v.endDate < today ? STATUS.past : STATUS.upcoming;

  const menuActions = menuFor
    ? [
        {
          key: "edit",
          label: "Edit vacation",
          icon: "pencil",
          onPress: () => setModalState({ mode: "edit", vacation: menuFor }),
        },
        {
          key: "delete",
          label: "Delete vacation",
          icon: "trash-outline",
          destructive: true,
          onPress: () => setDeleteTarget(menuFor),
        },
      ]
    : [];

  return (
    <View>
      <BlockHead title="Trips">
        <AddButton label="Add vacation" onPress={() => setModalState({ mode: "add" })} />
      </BlockHead>
      {error && (
        <Banner tone="danger" icon="alert" onDismiss={() => setError(null)}>
          {`Action failed: ${error}`}
        </Banner>
      )}

      {/* ── Status banner: the thing that stops a forgotten trip going unnoticed ── */}
      {status?.onVacation && status.active && (
        <Banner tone="info" icon="sunny" testID="vacation-active-banner">
          <BannerText>
            <Text style={styles.strong}>You're on vacation.</Text> Day{" "}
            {status.active.dayOfVacation} of {status.active.totalDays}
            {status.active.note ? ` · ${status.active.note}` : ""} — back on{" "}
            {formatDay(dayAfter(status.active.endDate))}. Missed days aren't
            counted against you, and insight reports are paused until you're
            back.
          </BannerText>
        </Banner>
      )}
      {!status?.onVacation && status?.justReturnedFrom && (
        <Banner tone="info" icon="home">
          <BannerText>
            <Text style={styles.strong}>Welcome back.</Text> You were away{" "}
            {status.justReturnedFrom.days} day
            {status.justReturnedFrom.days === 1 ? "" : "s"} — habit streaks
            start fresh from here, and your next report will have a restart
            plan.
          </BannerText>
        </Banner>
      )}

      {vacations.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            compact
            icon="airplane-outline"
            title="No vacations yet — add one!"
            message="Book the days you're away and anything you don't get done then won't count as procrastination. Streaks pause rather than break, and you can book a trip months ahead."
          />
        </Card>
      ) : (
        <Card padded={false} style={styles.list}>
          {vacations.map((vacation, index) => {
            const st = statusOf(vacation);
            const isPast = st === STATUS.past;
            const isOpen = openTasksFor === vacation._id;
            const days = lengthOf(vacation);
            return (
              <View
                key={vacation._id}
                style={[styles.rowWrap, index > 0 && styles.rowDivider]}
              >
                {/* Body, Tasks and "⋯" are siblings so each is its own
                    screen-reader stop (no buttons nested in a button). */}
                <View style={styles.row}>
                <Pressable
                  testID={`vacation-${vacation._id}`}
                  onPress={() => setModalState({ mode: "edit", vacation })}
                  onLongPress={() => setMenuFor(vacation)}
                  accessibilityRole="button"
                  accessibilityLabel={`${rangeLabel(vacation)}, ${days} day${
                    days === 1 ? "" : "s"
                  }, ${st.label}${vacation.note ? `, ${vacation.note}` : ""}`}
                  accessibilityHint="Edits the vacation. Long press for more actions."
                  style={({ pressed }) => [styles.rowPress, pressed && styles.rowPressed]}
                >
                  <View style={[styles.rowMain, isPast && styles.past]}>
                    <Text style={styles.rowDates}>{rangeLabel(vacation)}</Text>
                    <View style={styles.metaRow}>
                      <Badge label={st.label} tone={st.tone} icon={st.icon} />
                      <Text style={styles.rowMeta}>
                        {days} day{days === 1 ? "" : "s"}
                      </Text>
                    </View>
                    {vacation.note ? (
                      <Text style={styles.rowNote} numberOfLines={2}>
                        {vacation.note}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>

                  <Button
                    title={isOpen ? "Hide" : "Tasks"}
                    variant="tonal"
                    onPress={() => handleToggleTasks(vacation)}
                    accessibilityLabel={
                      isOpen
                        ? `Hide tasks for ${rangeLabel(vacation)}`
                        : `Tasks inside ${rangeLabel(vacation)}`
                    }
                    style={styles.tasksBtn}
                  />
                  <IconButton
                    icon="ellipsis-horizontal"
                    label={`More actions for vacation ${rangeLabel(vacation)}`}
                    onPress={() => setMenuFor(vacation)}
                  />
                </View>

                {!isPast && (
                  <View style={styles.plan}>
                    <Button
                      title={vacation.packedAt ? "Pack another list" : "Add packing list"}
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onPress={() => openPacking(vacation)}
                    />
                    {/* Going early or coming home early: both correct the
                        booked dates, so nothing else has to know */}
                    {st === STATUS.active && vacation.startDate < today ? (
                      <Button
                        title="I'm back"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onPress={() =>
                          change(() =>
                            vacationsApi.update(vacation._id, { endDate: dayBefore(today) }),
                          )
                        }
                      />
                    ) : null}
                    {!activeId ? (
                      <Button
                        title="Leave now"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onPress={() =>
                          change(() => vacationsApi.update(vacation._id, { startDate: today }))
                        }
                      />
                    ) : null}
                    {vacation.packedAt ? (
                      <Text style={type.footnote}>Packing is in Tasks</Text>
                    ) : null}
                  </View>
                )}

                {isOpen && (
                  <View style={styles.tasksBox}>
                    {!tasksLoading && tasks.length > 1 ? (
                      <Button
                        title={`Move all ${tasks.length} to ${formatDay(dayAfter(vacation.endDate))}`}
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onPress={() => handleMoveAllAfter(vacation)}
                        style={styles.moveAll}
                      />
                    ) : null}
                    {tasksLoading ? (
                      <Text style={styles.tasksEmpty}>Loading…</Text>
                    ) : tasks.length === 0 ? (
                      <Text style={styles.tasksEmpty}>
                        Nothing dated inside this vacation. Repeating tasks
                        aren't listed — they can't be moved without changing
                        their schedule, so those days are simply excused.
                      </Text>
                    ) : (
                      tasks.map((task) => (
                        <View key={task._id} style={styles.taskRow}>
                          <View style={styles.taskMain}>
                            <Text style={styles.taskName}>{task.name}</Text>
                            <Text style={styles.taskMeta}>
                              {task.headerName ?? "—"}
                              {task.ecd && task.ecd.type === "date"
                                ? ` · ${formatDay(task.ecd.value)}`
                                : ""}
                            </Text>
                          </View>
                          <Button
                            title="Pick a new date"
                            variant="tonal"
                            icon="calendar-outline"
                            onPress={() => setRedating({ task, vacation })}
                            accessibilityLabel={`Pick a new date for ${task.name}`}
                          />
                        </View>
                      ))
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </Card>
      )}

      <ActionSheet
        visible={!!menuFor}
        title={menuFor ? rangeLabel(menuFor) : undefined}
        subtitle={menuFor?.note || undefined}
        actions={menuActions}
        onClose={() => setMenuFor(null)}
        testID="vacation-menu"
      />

      <Sheet
        visible={!!packing}
        onClose={() => setPacking(null)}
        error={packing?.error}
        title="What do you need to pack?"
        testID="packing-sheet"
        footer={
          <SheetActions>
            <Button
              title="Cancel"
              variant="secondary"
              size="lg"
              onPress={() => setPacking(null)}
              style={styles.sheetCancel}
            />
            <Button
              title="Add to Tasks"
              size="lg"
              onPress={handlePack}
              disabled={!packing || packing.picked.length === 0}
              loading={busy}
              style={styles.sheetSave}
            />
          </SheetActions>
        }
      >
        <Text style={styles.packHint}>
          {lists.length > 0
            ? "Pick from your lists. Everything on them becomes a task for the day before you leave."
            : "Make a list in Tasks, under Lists, and it can be packed from here."}
        </Text>
        <Choices
          label="Lists to pack"
          options={lists.map((l) => ({
            value: l._id,
            label: `${l.name}, ${plural(l.tasks.length, "item")}`,
          }))}
          value={packing?.picked ?? []}
          onPick={togglePacked}
        />
      </Sheet>

      <RedateModal
        visible={!!redating}
        taskName={redating?.task.name}
        defaultDate={redating ? dayAfter(redating.vacation.endDate) : undefined}
        busy={redateBusy}
        error={redating?.error}
        onConfirm={handleRedate}
        onCancel={() => setRedating(null)}
      />

      {modalState && (
        <VacationModal
          vacation={modalState.mode === "edit" ? modalState.vacation : undefined}
          error={modalState.error}
          onConfirm={handleSave}
          onCancel={() => setModalState(null)}
        />
      )}

      <ConfirmModal
        visible={!!deleteTarget}
        message={
          deleteTarget
            ? `Delete the vacation from ${formatDay(deleteTarget.startDate)} to ${formatDay(deleteTarget.endDate)}? Those days will count as ordinary days again.`
            : ""
        }
        error={deleteTarget?.error}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  plan: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  moveAll: {
    alignSelf: "flex-start",
    marginVertical: spacing.sm,
  },
  packHint: {
    ...type.subhead,
    marginBottom: spacing.lg,
  },
  sheetCancel: {
    flex: 1,
  },
  sheetSave: {
    flex: 2,
  },
  strong: {
    fontWeight: "700",
  },
  list: {
    marginBottom: spacing.xxl,
  },
  rowWrap: {
    borderRadius: radii.lg,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 64,
    paddingVertical: spacing.sm + 2,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
  },
  rowPress: {
    flex: 1,
    borderRadius: 10,
  },
  rowPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
  },
  past: {
    opacity: 0.6,
  },
  rowDates: {
    ...type.callout,
    fontWeight: "600",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm - 2,
    marginTop: spacing.xs + 2,
  },
  rowMeta: {
    ...type.footnote,
  },
  rowNote: {
    ...type.footnote,
    color: colors.text,
    marginTop: spacing.xs,
  },
  tasksBtn: {
    paddingHorizontal: spacing.md,
  },
  tasksBox: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    gap: spacing.md,
  },
  tasksEmpty: {
    ...type.footnote,
  },
  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  taskMain: {
    flex: 1,
    minWidth: 140,
  },
  taskName: {
    ...type.subhead,
    fontWeight: "600",
    color: colors.text,
  },
  taskMeta: {
    ...type.caption,
    fontWeight: "400",
    marginTop: spacing.xxs,
  },
}));
