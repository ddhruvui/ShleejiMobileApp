import React, { useState, useEffect, useCallback, useRef } from "react";
import { StyleSheet, View, Text, ScrollView, RefreshControl, Pressable } from "react-native";
import * as headersApi from "../api/headers";
import * as tasksApi from "../api/tasks";
import TaskCard from "../components/TaskCard";
import ReorderableList from "../components/ReorderableList";
import DragGrip from "../components/DragGrip";
import CollapseToggle, {
  previewNames,
  useCollapsedSections,
} from "../components/CollapseToggle";
import { targetPriority } from "../utils/reorder";
import AddButton from "../components/AddButton";
import ConfirmModal from "../components/ConfirmModal";
import AddTaskModal from "../components/AddTaskModal";
import HeaderModal from "../components/HeaderModal";
import InsightsSection from "../components/InsightsSection";
import EventsSection from "../components/EventsSection";
import LifeEventsSection from "../components/LifeEventsSection";
import GoalsSection from "../components/GoalsSection";
import ProjectsSection from "../components/ProjectsSection";
import VacationSection from "../components/VacationSection";
import OnCallSection from "../components/OnCallSection";
import TodayList from "../components/TodayList";
import { todayTasks } from "../utils/today";
import {
  ActionSheet,
  Banner,
  BannerText,
  Button,
  Card,
  Chip,
  CountPill,
  EmptyState,
  ErrorState,
  IconButton,
  ScreenHeader,
  SegmentedControl,
  SkeletonList,
} from "../components/ui";
import { colors, radii, spacing, type, useBottomClearance } from "../theme";
import {
  getEcdDateKey,
  formatDateKey,
  todayDateKey,
  isTaskDueToday,
} from "../utils/ecd";
import { syncDailyReminders } from "../utils/notifications";
import * as vacationsApi from "../api/vacations";
import * as restartApi from "../api/restart";
import { restartBanner } from "../utils/restart";
import * as onCallApi from "../api/oncall";
import { activeShift, formatSpan, minutesLeft, untilLabel } from "../utils/oncall";
import {
  fetchOneStepStreaks,
  isOneStepHeaderName,
  pauseStepsMatchingTask,
  pauseAllStartedSteps,
  streakFor,
} from "../utils/goalSync";
import {
  LEGACY_ORIGIN_NOTE,
  syncProjectTasksForTodoDone,
  syncProjectTasksForTodoEdit,
  syncProjectTaskOrderForTodo,
  unlinkProjectTasksForTodoTasks,
} from "../utils/projectSync";
import {
  syncLifeEventsForTodoDone,
  syncLifeEventsForTodoEdit,
  unlinkLifeEventsForTodoTasks,
} from "../utils/lifeEventSync";

/**
 * The views reachable from the chip row, in the web FE's toolbar order.
 * "today" (open tasks due today or overdue, one flat list) is the view the
 * tab opens on; `null` is the task list itself; every other entry is a full
 * panel that replaces it. Panels are mutually exclusive (one `panel` value),
 * so the tapped chip is always the view shown, and tapping the active chip
 * again returns to the list (Today stays put) — mirrors web FE App.tsx.
 */
export const PANELS = [
  { key: "today", label: "Today", icon: "today-outline" },
  { key: null, label: "Tasks", icon: "list" },
  { key: "insights", label: "Insights", icon: "analytics-outline" },
  { key: "events", label: "Events", icon: "albums-outline" },
  { key: "lifeEvents", label: "Life Events", icon: "gift-outline" },
  { key: "goals", label: "Goals", icon: "footsteps-outline" },
  { key: "projects", label: "Projects", icon: "rocket-outline" },
  { key: "vacation", label: "Vacation", icon: "sunny-outline" },
  { key: "onCall", label: "On-call", icon: "notifications-outline" },
];

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "Monday, 9 November" — built by hand so it never depends on Intl. */
export function todayLine(now = new Date()) {
  return `${WEEKDAY_NAMES[now.getDay()]}, ${now.getDate()} ${MONTH_NAMES[now.getMonth()]}`;
}

const BY_DATE_SECTION_LABELS = {
  present: "Today",
  past: "Overdue",
  future: "Upcoming",
};

export default function TodoScreen() {
  const [headers, setHeaders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  // Habit streaks for the tasks under "One Step At A Time", keyed by name —
  // the same badge the Goals view puts on the step each of them belongs to.
  // Null while it is loading and after a failed fetch, which just hides them.
  const [streaks, setStreaks] = useState(null);
  const [actionError, setActionError] = useState(null);
  // A task is being dragged by its grip: the list stops scrolling meanwhile
  const [dragging, setDragging] = useState(false);
  // Collapsed headers (by id) and By Date groups (by key) — all start open
  const headerSections = useCollapsedSections();
  const dateSections = useCollapsedSections();
  // By Date is a way of showing the task list (a segmented toggle inside the
  // Tasks view), not a panel — it stays independent of `panel`.
  const [byDateMode, setByDateMode] = useState(false);
  // Which view is showing: "today" (the default, mirrors the web FE's landing
  // page), null (the task list) or another PANELS key.
  const [panel, setPanel] = useState("today");
  const bottomClearance = useBottomClearance();

  // On-call shifts are screen-level so the "on call now" banner shows from
  // every view (mirrors the web FE). A record only — never touches tasks.
  const [onCallShifts, setOnCallShifts] = useState([]);
  const [clock, setClock] = useState(() => new Date());

  // Vacation status is screen-level, not panel-level, on purpose: the most
  // likely real-world failure of this feature is booking time off and
  // forgetting, then wondering months later why the insights went quiet. The
  // banner below makes an active vacation visible from every view — and the
  // ranges also silence the daily reminders while the user is away.
  const [vacationStatus, setVacationStatus] = useState(null);
  const [vacations, setVacations] = useState([]);

  // Tapping a chip shows that panel; tapping the active chip (or "Tasks")
  // returns to the task list. Today always shows Today.
  const togglePanel = (key) => {
    setPanel((prev) =>
      key === "today" ? "today" : key === null || prev === key ? null : key,
    );
  };

  // Modal states
  const [deleteTarget, setDeleteTarget] = useState(null);
  // The add-task sheet's header, plus the fields to prefill when it was
  // opened by a task's "Copy task" action: { headerId, initial? } | null
  const [addTask, setAddTask] = useState(null);
  const addTaskHeaderId = addTask ? addTask.headerId : null;
  const [headerModalState, setHeaderModalState] = useState(null);
  // Header whose "⋯" menu is open: { header, idx }
  const [headerMenu, setHeaderMenu] = useState(null);

  // Each panel owns its own add modal, so the title-bar "+" reaches into the
  // one that is showing (see titleBarAdd below).
  const eventsAddRef = useRef(null);
  const lifeEventsAddRef = useRef(null);
  const goalsAddRef = useRef(null);
  const projectsAddRef = useRef(null);
  const vacationAddRef = useRef(null);
  const onCallAddRef = useRef(null);
  // Insights' "Restart" lives in the title bar too (top right, as on the web)
  const insightsRestartRef = useRef(null);

  // Keep the active chip scrolled into view (e.g. after the vacation banner
  // jumps to a chip that is off-screen).
  const chipScrollRef = useRef(null);
  const chipX = useRef({});
  useEffect(() => {
    const x = chipX.current[panel ?? "tasks"];
    if (x != null) chipScrollRef.current?.scrollTo({ x: Math.max(0, x - 24), animated: true });
  }, [panel]);

  /* ── Load all headers and their tasks ── */
  const loadAll = useCallback(async () => {
    try {
      const allHeaders = await headersApi.getAll();
      const headersWithTasks = await Promise.all(
        allHeaders.map(async (header) => {
          const tasks = await tasksApi.getAll(header._id);
          return { ...header, tasks };
        }),
      );
      setHeaders(headersWithTasks);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  /**
   * Habit streaks, refreshed alongside the todo. Only the nightly archive
   * moves these numbers, so ticking a habit off today does not change the
   * badge until the cron has scored the day.
   */
  const refreshStreaks = useCallback(async () => {
    setStreaks(await fetchOneStepStreaks());
  }, []);

  /**
   * Vacation status and ranges. A failure is swallowed: this is context for a
   * banner and for silencing reminders, never a reason to show the user an
   * error over their todo list.
   */
  const refreshVacations = useCallback(async () => {
    try {
      const [status, all] = await Promise.all([
        vacationsApi.getStatus(),
        vacationsApi.getAll(),
      ]);
      setVacationStatus(status);
      setVacations(all);
    } catch {
      setVacationStatus(null);
      setVacations([]);
    }
  }, []);

  /**
   * The latest history wipe (POST /restart), for Today's "Restarted from …"
   * line. A failure is swallowed like the vacation banner's.
   */
  const [latestRestart, setLatestRestart] = useState(null);
  const refreshRestart = useCallback(async () => {
    try {
      setLatestRestart(await restartApi.getLatest());
    } catch {
      setLatestRestart(null);
    }
  }, []);

  /** On-call shifts for the banner. A failure just hides the banner. */
  const refreshOnCall = useCallback(async () => {
    try {
      setOnCallShifts(await onCallApi.getAll());
    } catch {
      setOnCallShifts([]);
    }
  }, []);

  useEffect(() => {
    loadAll();
    refreshVacations();
    refreshStreaks();
    refreshOnCall();
    refreshRestart();
  }, [loadAll, refreshVacations, refreshStreaks, refreshOnCall, refreshRestart]);

  // The banner's "time left" and its disappearance follow the device clock.
  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  const currentShift = activeShift(onCallShifts, clock);

  /* ── Keep the 8:30 AM / 4:00 PM daily reminders in sync with task data ──
     Reminders are silenced on booked days: being nagged by your todo app on
     holiday rather defeats the point of booking the time off. */
  useEffect(() => {
    if (loading || headers.length === 0) return;
    syncDailyReminders(headers, vacations);
  }, [loading, headers, vacations]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadAll();
    refreshStreaks();
    refreshRestart();
    // Booked days silence reminders and drive the banners, so a pull picks
    // up vacations and on-call shifts changed elsewhere (e.g. the web app).
    refreshVacations();
    refreshOnCall();
  }, [loadAll, refreshStreaks, refreshRestart, refreshVacations, refreshOnCall]);

  /* ── Reload tasks for a single header ── */
  const reloadHeaderTasks = useCallback(async (headerId) => {
    try {
      const tasks = await tasksApi.getAll(headerId);
      setHeaders((prev) =>
        prev.map((h) => (h._id === headerId ? { ...h, tasks } : h)),
      );
    } catch (err) {
      console.error("Failed to reload tasks:", err);
    }
  }, []);

  /* ── Header CRUD ── */

  const handleAddHeader = async (name) => {
    try {
      const newHeader = await headersApi.create({ name });
      setHeaders((prev) => [...prev, { ...newHeader, tasks: [] }]);
      setHeaderModalState(null);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      // The dialog stays open; show the failure inside it too
      setHeaderModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const handleEditHeader = async (name) => {
    if (!headerModalState || headerModalState.mode !== "edit") return;
    try {
      const updated = await headersApi.update(headerModalState.headerId, {
        name,
      });
      setHeaders((prev) =>
        prev.map((h) =>
          h._id === headerModalState.headerId
            ? { ...h, name: updated.name }
            : h,
        ),
      );
      setHeaderModalState(null);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      // The dialog stays open; show the failure inside it too
      setHeaderModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const handleDeleteHeader = async () => {
    if (!deleteTarget || deleteTarget.type !== "header") return;
    try {
      const header = headers.find((h) => h._id === deleteTarget.id);
      const cascadedTaskIds = header ? header.tasks.map((t) => t._id) : [];
      await headersApi.remove(deleteTarget.id);
      setHeaders((prev) => prev.filter((h) => h._id !== deleteTarget.id));
      // Deleting "One Step At A Time" takes every daily habit task with it,
      // so the started goal steps move back to paused/pending too
      if (isOneStepHeaderName(deleteTarget.name)) {
        await pauseAllStartedSteps();
      }
      // Cascade-deleted tasks may back dated project tasks — unlink them
      await unlinkProjectTasksForTodoTasks(cascadedTaskIds);
      // …and may be this year's occurrence of a life event — unlink those too
      await unlinkLifeEventsForTodoTasks(cascadedTaskIds);
      setDeleteTarget(null);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteTarget((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  // A header dragged (or moved by a screen reader) to `priority`: one save —
  // the server shifts the neighbours — then reload.
  const handleMoveHeader = async (headerId, priority) => {
    try {
      await headersApi.update(headerId, { priority });
      await loadAll();
      setActionError(null);
    } catch (err) {
      await loadAll();
      setActionError(err.message);
    }
  };

  /* ── Task CRUD ── */

  /**
   * Replicate a task (mirrors the web FE): open the add-task sheet for its
   * header prefilled with its name, notes and due date. Saving creates a new,
   * undone task; the original is untouched. A goal/project task's legacy
   * "Step towards …" note is left behind, as the edit sheet leaves it out.
   */
  const handleCopyTask = (task) => {
    const notes =
      originOf(task.headerId) &&
      task.notes &&
      LEGACY_ORIGIN_NOTE.test(task.notes.trim())
        ? ""
        : task.notes || "";
    setAddTask({
      headerId: task.headerId,
      initial: { name: task.name, notes, ecd: task.ecd || null },
    });
  };

  const handleAddTask = async (draft) => {
    if (!addTaskHeaderId) return;
    try {
      await tasksApi.create({
        name: draft.name,
        headerId: addTaskHeaderId,
        notes: draft.notes,
        ecd: draft.ecd,
      });
      await reloadHeaderTasks(addTaskHeaderId);
      setAddTask(null);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      // The dialog stays open; show the failure inside it too
      setAddTask((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  /**
   * Cover a habit's missed day ("skipped Mon, doing it twice today"). The
   * server holds every rule and only the archive changes, so there is no task
   * to reload — only the streaks, which now include the day.
   */
  const handleMakeUp = async (taskId) => {
    try {
      await tasksApi.makeUp(taskId);
      await refreshStreaks();
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleToggleDone = (headerId) => async (taskId) => {
    const header = headers.find((h) => h._id === headerId);
    const task = header?.tasks.find((t) => t._id === taskId);
    if (!task) return;
    try {
      await tasksApi.update(taskId, { done: !task.done });
      await reloadHeaderTasks(headerId);
      // A task linked from a long-term project mirrors its done state there
      await syncProjectTasksForTodoDone(taskId, !task.done);
      // A task linked from a life event mirrors its done state there too
      await syncLifeEventsForTodoDone(taskId, !task.done);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleEditTask = (headerId) => async (taskId, payload) => {
    try {
      await tasksApi.update(taskId, {
        name: payload.name,
        notes: payload.notes,
        ecd: payload.ecd,
        ...(payload.reason ? { reason: payload.reason } : {}),
      });
      await reloadHeaderTasks(headerId);
      // A task linked from a long-term project mirrors its name, date and
      // notes there (a cleared/recurring ECD clears the project date)
      await syncProjectTasksForTodoEdit(
        taskId,
        payload.name,
        payload.ecd,
        payload.notes,
      );
      // A task linked from a life event mirrors its name there (the annual
      // date is deliberately never synced from the todo task's ECD)
      await syncLifeEventsForTodoEdit(taskId, payload.name);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    }
  };

  // A drag (or a screen reader's Move up/down) dropped a task at `priority`:
  // one save — the server shifts the neighbours — then refetch the header.
  const handleMoveTask = (headerId) => async (taskId, priority) => {
    try {
      await tasksApi.update(taskId, { priority });
      const fresh = await tasksApi.getAll(headerId);
      setHeaders((prev) =>
        prev.map((h) => (h._id === headerId ? { ...h, tasks: fresh } : h)),
      );
      // Tasks linked from a long-term project keep the project's order in step
      await syncProjectTaskOrderForTodo(fresh.map((t) => t._id));
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      await reloadHeaderTasks(headerId);
    }
  };

  const handleDeleteTask = (headerId) => (taskId) => {
    const header = headers.find((h) => h._id === headerId);
    const task = header?.tasks.find((t) => t._id === taskId);
    if (!task) return;
    setDeleteTarget({
      type: "task",
      headerId,
      id: taskId,
      name: task.name,
      done: task.done,
    });
  };

  const confirmDeleteTask = async (reason, noLongerRequired) => {
    if (!deleteTarget || deleteTarget.type !== "task") return;
    try {
      const header = headers.find((h) => h._id === deleteTarget.headerId);
      await tasksApi.remove(deleteTarget.id, reason, noLongerRequired);
      await reloadHeaderTasks(deleteTarget.headerId);
      // A daily habit task deleted from "One Step At A Time" pauses its step
      if (header && isOneStepHeaderName(header.name)) {
        await pauseStepsMatchingTask(deleteTarget.name);
      }
      // A task backing a dated project task unlinks it there
      await unlinkProjectTasksForTodoTasks([deleteTarget.id]);
      // A task backing a life event's yearly occurrence unlinks it there too
      await unlinkLifeEventsForTodoTasks([deleteTarget.id]);
      setDeleteTarget(null);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteTarget((s) => (s ? { ...s, error: err.message } : s));
    }
  };


  /* ── Render ── */

  const addTaskHeader = headers.find((h) => h._id === addTaskHeaderId);

  // By Date mixes every header's tasks, so each card names its header
  const headerNameById = new Map(headers.map((h) => [h._id, h.name]));

  // Daily habit tasks under "One Step At A Time" are linked to their goal
  // step by name — TaskCard locks name/schedule edits for them.
  const oneStepHeaderIds = new Set(
    headers.filter((h) => isOneStepHeaderName(h.name)).map((h) => h._id),
  );
  // Project headers hold their project's dated tasks (the header carries the
  // project's name); with the goal header above they decide which origin the
  // edit sheet names for a task.
  const projectHeaderNames = new Map(
    headers.filter((h) => h.projectId != null).map((h) => [h._id, h.name]),
  );
  const originOf = (headerId) =>
    oneStepHeaderIds.has(headerId)
      ? { kind: "goal" }
      : projectHeaderNames.has(headerId)
        ? { kind: "project", name: projectHeaderNames.get(headerId) }
        : undefined;


  /* ── By Date view: group tasks by calendar date into present, past and
     future sections (today first, then old dates, then future ones) ── */
  const byDateSections = (() => {
    if (!byDateMode) return [];
    const groups = new Map();
    const noDate = [];
    headers.forEach((header) => {
      header.tasks.forEach((task) => {
        if (task.done) return; // drop done tasks before grouping by date
        const key = getEcdDateKey(task.ecd);
        if (!key) {
          if (!task.ecd) noDate.push({ task, headerPriority: header.priority });
          return; // recurring patterns have no single date; skip
        }
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ task, headerPriority: header.priority });
      });
    });
    const sortTasks = (items) =>
      items
        .sort(
          (x, y) =>
            x.headerPriority - y.headerPriority ||
            x.task.priority - y.task.priority,
        )
        .map((item) => item.task);
    const dated = [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b)) // ascending date
      .map(([key, items]) => ({
        key,
        label: formatDateKey(key),
        tasks: sortTasks(items),
      }));
    const today = todayDateKey();
    const present = dated.filter((g) => g.key === today);
    const past = dated.filter((g) => g.key < today);
    const future = dated.filter((g) => g.key > today);
    if (noDate.length > 0) {
      // undated tasks always come last
      future.push({
        key: "__no_date__",
        label: "No date",
        tasks: sortTasks(noDate),
      });
    }
    return [
      { key: "present", groups: present },
      { key: "past", groups: past },
      { key: "future", groups: future },
    ].filter((section) => section.groups.length > 0);
  })();

  /* The one "+" in the title bar acts on whichever view is showing. Panels
     expose their add modal via addRef; Insights has nothing to add, so the
     "+" hides there and its "Restart" takes the slot. */
  const PANEL_ADD = {
    events: { label: "Add event", ref: eventsAddRef },
    lifeEvents: { label: "Add life event", ref: lifeEventsAddRef },
    goals: { label: "Add goal", ref: goalsAddRef },
    projects: { label: "Add project", ref: projectsAddRef },
    vacation: { label: "Add vacation", ref: vacationAddRef },
    onCall: { label: "Add on-call shift", ref: onCallAddRef },
  };
  const titleBarAdd = (() => {
    // Nothing to add in Insights or Today
    if (panel === "insights" || panel === "today") return null;
    // No header list to add to until it has loaded
    if (!panel && (loading || error)) return null;
    if (panel && PANEL_ADD[panel]) {
      const { label, ref } = PANEL_ADD[panel];
      return { label, onPress: () => ref.current?.openAdd() };
    }
    return {
      label: "Add header",
      onPress: () => setHeaderModalState({ mode: "add" }),
    };
  })();

  // Live indicators on the view chips (the web FE's sidebar dots), in the
  // colours of the banners they echo: on call now, on vacation now.
  const liveDots = {
    onCall: currentShift ? { color: colors.danger, label: "on call now" } : undefined,
    vacation:
      vacationStatus?.onVacation && vacationStatus.active
        ? { color: colors.info, label: "on vacation now" }
        : undefined,
  };

  const dueTodayCount = headers.reduce(
    (n, h) => n + h.tasks.filter((t) => !t.done && isTaskDueToday(t.ecd)).length,
    0,
  );
  const subtitle = `${todayLine()}${
    !loading && !error ? ` · ${dueTodayCount} due today` : ""
  }`;

  /* Loading / load failure only blocks the views built from the header list
     (Today and Tasks) — the chips, banners and every other panel keep working,
     the same as the web FE's renderLoadState. */
  const tasksBlocked = loading || !!error;
  const loadState = loading ? (
    <View style={styles.padded}>
      <SkeletonList groups={3} rows={3} />
    </View>
  ) : (
    <ErrorState message={error} onRetry={loadAll} />
  );

  const renderTaskCard = (task, extra) => (
    <TaskCard
      key={task._id}
      task={task}
      goalManaged={oneStepHeaderIds.has(task.headerId)}
      origin={originOf(task.headerId)}
      streak={
        oneStepHeaderIds.has(task.headerId)
          ? streakFor(streaks, task.name)
          : undefined
      }
      onToggleDone={handleToggleDone(task.headerId)}
      onEdit={handleEditTask(task.headerId)}
      onDelete={handleDeleteTask(task.headerId)}
      onCopy={handleCopyTask}
      onMakeUp={handleMakeUp}
      {...extra}
    />
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Task At Hand"
        subtitle={subtitle}
        right={
          titleBarAdd ? (
            <AddButton label={titleBarAdd.label} onPress={titleBarAdd.onPress} />
          ) : panel === "insights" ? (
            <Button
              title="Restart"
              icon="refresh"
              variant="secondary"
              size="sm"
              onPress={() => insightsRestartRef.current?.openRestart()}
              accessibilityHint="Wipe the history and start fresh"
              testID="insights-restart"
            />
          ) : null
        }
      >
        {/* View chips — one swipeable row instead of a wrapping grid */}
        <ScrollView
          ref={chipScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chipRow}
          accessibilityRole="tablist"
        >
          {PANELS.map((p) => {
            const id = p.key ?? "tasks";
            return (
              <View
                key={id}
                onLayout={(e) => {
                  chipX.current[id] = e.nativeEvent.layout.x;
                }}
              >
                <Chip
                  testID={`chip-${id}`}
                  label={p.label}
                  icon={p.icon}
                  dot={liveDots[p.key]}
                  selected={panel === p.key}
                  onPress={() => togglePanel(p.key)}
                />
              </View>
            );
          })}
        </ScrollView>
      </ScreenHeader>

      <ScrollView
        // Sheets opened from rows in here (edit task, every panel's forms,
        // affirmations) sit under this ScrollView in the responder tree: with
        // the default "never" the first tap on a sheet's Save only dismissed
        // the keyboard and the press was lost.
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!dragging}
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomClearance }]}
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

        {/* Shown in every view *except* the Vacation one, which carries its
            own fuller banner: booking time off and forgetting is the failure
            mode this feature actually has, but two banners stacked on the same
            screen is just noise. */}
        {vacationStatus?.onVacation && vacationStatus.active && panel !== "vacation" && (
          <Banner
            tone="info"
            icon="sunny"
            testID="vacation-banner"
            onPress={() => {
              if (panel !== "vacation") togglePanel("vacation");
            }}
          >
            <BannerText>
              <Text style={styles.bannerStrong}>On vacation</Text> — day{" "}
              {vacationStatus.active.dayOfVacation} of{" "}
              {vacationStatus.active.totalDays}
              {vacationStatus.active.note
                ? ` · ${vacationStatus.active.note}`
                : ""}
              . Missed days aren't counted against you.
            </BannerText>
          </Banner>
        )}

        {/* On call right now — every view, including On-call. Red edge, dashed
            for a secondary shift. */}
        {currentShift && (
          <Banner
            tone="alert"
            icon="notifications"
            testID="oncall-banner"
            dashed={currentShift.type === "secondary"}
            disabled={panel === "onCall"}
            onPress={() => togglePanel("onCall")}
          >
            <BannerText>
              <Text style={[styles.bannerStrong, styles.onCallType]}>
                {currentShift.type === "primary" ? "Primary" : "Secondary"}
              </Text>{" "}
              on call now · until {untilLabel(currentShift, clock)} ·{" "}
              {formatSpan(minutesLeft(currentShift, clock))} left
            </BannerText>
          </Banner>
        )}

        {(panel === "today" || panel === null) && tasksBlocked && loadState}

        {panel === "today" && !tasksBlocked && (
          <TodayList
            tasks={todayTasks(headers, todayDateKey())}
            restart={restartBanner(latestRestart?.date, todayDateKey())}
            streakFor={(task) =>
              oneStepHeaderIds.has(task.headerId)
                ? streakFor(streaks, task.name)
                : undefined
            }
            onToggleDone={async (task, alsoMakeUp) => {
              await handleToggleDone(task.headerId)(task._id);
              if (alsoMakeUp) await handleMakeUp(task._id);
            }}
            onMove={(task, priority) => handleMoveTask(task.headerId)(task._id, priority)}
            onDragStateChange={setDragging}
          />
        )}

        {panel === "insights" && (
          <InsightsSection
            restartRef={insightsRestartRef}
            onRestarted={() => {
              refreshRestart();
              refreshStreaks();
            }}
          />
        )}

        {panel === "events" && (
          <EventsSection
            onTasksAdded={loadAll}
            onViewTodo={() => setPanel(null)}
            addRef={eventsAddRef}
            onDragStateChange={setDragging}
          />
        )}

        {panel === "lifeEvents" && (
          <LifeEventsSection
            onTasksChanged={loadAll}
            addRef={lifeEventsAddRef}
            onDragStateChange={setDragging}
          />
        )}

        {panel === "goals" && (
          <GoalsSection
            onTasksChanged={loadAll}
            addRef={goalsAddRef}
            onDragStateChange={setDragging}
          />
        )}

        {panel === "projects" && (
          <ProjectsSection
            onTasksChanged={loadAll}
            addRef={projectsAddRef}
            onDragStateChange={setDragging}
          />
        )}

        {panel === "vacation" && (
          <VacationSection
            addRef={vacationAddRef}
            onStatusChanged={setVacationStatus}
            onVacationsChanged={setVacations}
            onTasksChanged={async () => {
              await loadAll();
              await refreshVacations();
            }}
          />
        )}

        {panel === "onCall" && (
          <OnCallSection addRef={onCallAddRef} onShiftsChanged={refreshOnCall} />
        )}

        {panel === null && !tasksBlocked && (
          <SegmentedControl
            testID="list-mode"
            style={styles.segmented}
            value={byDateMode ? "date" : "lists"}
            onChange={(v) => setByDateMode(v === "date")}
            options={[
              { value: "lists", label: "Lists", icon: "list-outline" },
              { value: "date", label: "By date", icon: "calendar-outline" },
            ]}
          />
        )}

        {/* Headers */}
        {panel === null &&
          !tasksBlocked &&
          !byDateMode &&
          (
          // Headers reorder like tasks: by the grip at the left of each
          // header (no done barrier between headers)
          <ReorderableList
            items={headers}
            getId={(header) => header._id}
            getLabel={(header) => header.name}
            gripLabel={(header) => `Reorder header ${header.name}`}
            onDragStateChange={setDragging}
            onMove={(header, to) =>
              handleMoveHeader(
                header._id,
                targetPriority(
                  headers.map((h) => h.priority),
                  to,
                ),
              )
            }
          >
          {(header, idx, headerReorder) => {
            const visibleTasks = header.tasks;
            const openCount = visibleTasks.filter((t) => !t.done).length;
            const open = headerSections.isOpen(header._id);

            return (
              <Card
                key={header._id}
                padded={false}
                style={[styles.section, headerReorder.lifted && styles.sectionLifted]}
              >
                <View style={[styles.headerRow, styles.headerRowSortable]}>
                  <DragGrip handle={headerReorder} testID={`header-grip-${header._id}`} />
                  <View style={styles.headerText}>
                    {/* A tap on the name folds the header too (the chevron
                        stays the screen-reader control); only the name */}
                    <Text
                      style={[styles.headerName, styles.nameToggle]}
                      numberOfLines={2}
                      accessibilityRole="header"
                      suppressHighlighting
                      onPress={() => headerSections.toggle(header._id)}
                      testID={`header-name-${header._id}`}
                    >
                      {header.name}
                    </Text>
                    {!open && openCount > 0 ? (
                      <Text style={styles.headerPreview} numberOfLines={1}>
                        {previewNames(
                          visibleTasks.filter((t) => !t.done).map((t) => t.name),
                        )}
                      </Text>
                    ) : null}
                  </View>
                  <CountPill count={openCount} />
                  <IconButton
                    icon="add"
                    label={`Add task to ${header.name}`}
                    color={colors.primary}
                    onPress={() => setAddTask({ headerId: header._id })}
                  />
                  <IconButton
                    icon="ellipsis-horizontal"
                    label={`More actions for ${header.name}`}
                    onPress={() => setHeaderMenu({ header, idx })}
                  />
                  <CollapseToggle
                    title={header.name}
                    open={open}
                    onToggle={() => headerSections.toggle(header._id)}
                    testID={`toggle-header-${header._id}`}
                  />
                </View>

                {open && (
                  <ReorderableList
                    items={visibleTasks}
                    getId={(task) => task._id}
                    groupOf={(task) => task.done}
                    getLabel={(task) => task.name}
                    onDragStateChange={setDragging}
                    onMove={(task, to) =>
                      handleMoveTask(header._id)(
                        task._id,
                        targetPriority(
                          visibleTasks.map((t) => t.priority),
                          to,
                        ),
                      )
                    }
                  >
                    {(task, _taskIdx, reorder) =>
                      renderTaskCard(task, {
                        reorder,
                        goalManaged: oneStepHeaderIds.has(header._id),
                        streak: oneStepHeaderIds.has(header._id)
                          ? streakFor(streaks, task.name)
                          : undefined,
                        onToggleDone: handleToggleDone(header._id),
                        onEdit: handleEditTask(header._id),
                        onDelete: handleDeleteTask(header._id),
                      })
                    }
                  </ReorderableList>
                )}
                {/* Tappable, like the web FE's empty-header button */}
                {open && visibleTasks.length === 0 && (
                  <Pressable
                    onPress={() => setAddTask({ headerId: header._id })}
                    accessibilityRole="button"
                    accessibilityLabel={`No tasks yet — add one to ${header.name}`}
                    style={({ pressed }) => [styles.emptyRow, pressed && styles.emptyRowPressed]}
                  >
                    <Text style={styles.emptyText}>No tasks yet — add one!</Text>
                  </Pressable>
                )}
              </Card>
            );
          }}
          </ReorderableList>
          )}

        {panel === null && !tasksBlocked && !byDateMode && headers.length === 0 && (
          <EmptyState
            compact
            icon="file-tray-outline"
            title="No headers yet — add one!"
            message="Headers group your tasks — try “Work”, “Home” or “Health”."
            actionLabel="Add header"
            onAction={() => setHeaderModalState({ mode: "add" })}
          />
        )}

        {/* By Date view: present, past and future sections headed by date,
            separated by labelled dividers */}
        {panel === null &&
          !tasksBlocked &&
          byDateMode &&
          byDateSections.map((section) => (
            <React.Fragment key={section.key}>
              <View style={styles.byDateDivider}>
                <Text
                  style={[
                    styles.byDateDividerText,
                    section.key === "past" && { color: colors.dangerText },
                    section.key === "present" && { color: colors.primaryText },
                  ]}
                >
                  {BY_DATE_SECTION_LABELS[section.key]}
                </Text>
                <View style={styles.byDateDividerLine} />
              </View>
              {section.groups.map((group) => (
                <Card key={group.key} padded={false} style={styles.section}>
                  <View style={styles.headerRow}>
                    <View style={styles.headerText}>
                      <Text
                        style={[styles.headerName, styles.nameToggle]}
                        numberOfLines={1}
                        suppressHighlighting
                        onPress={() => dateSections.toggle(group.key)}
                        testID={`date-name-${group.key}`}
                      >
                        {group.label}
                      </Text>
                      {!dateSections.isOpen(group.key) ? (
                        <Text style={styles.headerPreview} numberOfLines={1}>
                          {previewNames(group.tasks.map((t) => t.name))}
                        </Text>
                      ) : null}
                    </View>
                    <CountPill count={group.tasks.length} />
                    <CollapseToggle
                      title={group.label}
                      open={dateSections.isOpen(group.key)}
                      onToggle={() => dateSections.toggle(group.key)}
                      testID={`toggle-date-${group.key}`}
                    />
                  </View>
                  {/* A task moves only among its own header's tasks here
                      (each header's tasks sit together, header order first),
                      saved as that header's task order */}
                  {dateSections.isOpen(group.key) && (
                    <ReorderableList
                      items={group.tasks}
                      getId={(task) => task._id}
                      groupOf={(task) => task.headerId}
                      getLabel={(task) => task.name}
                      onDragStateChange={setDragging}
                      onMove={(task, to) =>
                        handleMoveTask(task.headerId)(
                          task._id,
                          targetPriority(
                            group.tasks.map((t) => t.priority),
                            to,
                          ),
                        )
                      }
                    >
                      {(task, _i, reorder) =>
                        renderTaskCard(task, {
                          reorder,
                          headerName: headerNameById.get(task.headerId),
                        })
                      }
                    </ReorderableList>
                  )}
                </Card>
              ))}
            </React.Fragment>
          ))}
        {panel === null && !tasksBlocked && byDateMode && byDateSections.length === 0 && (
          <EmptyState compact icon="calendar-outline" title="No dated tasks to show." />
        )}
      </ScrollView>

      {/* Header "⋯" menu — rename, delete (moving is the grip's job) */}
      <ActionSheet
        visible={!!headerMenu}
        title={headerMenu?.header.name}
        subtitle="Header"
        onClose={() => setHeaderMenu(null)}
        actions={
          headerMenu
            ? [
                {
                  key: "rename",
                  label: "Edit header",
                  icon: "pencil",
                  onPress: () =>
                    setHeaderModalState({
                      mode: "edit",
                      headerId: headerMenu.header._id,
                      name: headerMenu.header.name,
                    }),
                },
                {
                  key: "delete",
                  label: "Delete header",
                  icon: "trash-outline",
                  destructive: true,
                  hint: "Deletes all of its tasks too",
                  onPress: () =>
                    setDeleteTarget({
                      type: "header",
                      headerId: headerMenu.header._id,
                      id: headerMenu.header._id,
                      name: headerMenu.header.name,
                    }),
                },
              ]
            : []
        }
      />

      {/* Modals */}
      <ConfirmModal
        visible={!!deleteTarget}
        title={deleteTarget?.type === "header" ? "Delete header?" : "Delete task?"}
        message={
          deleteTarget?.type === "header"
            ? `Delete header "${deleteTarget?.name}" and all its tasks?`
            : `Delete task "${deleteTarget?.name}"?`
        }
        requireReason={
          deleteTarget?.type === "task" && deleteTarget?.done === false
        }
        error={deleteTarget?.error}
        onConfirm={
          deleteTarget?.type === "header"
            ? handleDeleteHeader
            : confirmDeleteTask
        }
        onCancel={() => setDeleteTarget(null)}
      />

      <AddTaskModal
        visible={!!addTaskHeaderId}
        headerName={addTaskHeader?.name || ""}
        initial={addTask?.initial}
        error={addTask?.error}
        onConfirm={handleAddTask}
        onCancel={() => setAddTask(null)}
      />

      <HeaderModal
        visible={!!headerModalState}
        headerName={
          headerModalState?.mode === "edit" ? headerModalState.name : undefined
        }
        onConfirm={
          headerModalState?.mode === "add" ? handleAddHeader : handleEditHeader
        }
        error={headerModalState?.error}
        onCancel={() => setHeaderModalState(null)}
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
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  padded: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  chipScroll: {
    marginHorizontal: -spacing.xl,
    marginTop: spacing.md,
  },
  chipRow: {
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  segmented: {
    marginBottom: spacing.md,
  },
  bannerStrong: {
    fontWeight: "700",
  },
  onCallType: {
    color: colors.dangerText,
  },
  byDateDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  byDateDividerText: {
    ...type.overline,
    color: colors.textSecondary,
  },
  byDateDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  section: {
    marginBottom: spacing.md,
    overflow: "hidden",
    borderRadius: radii.lg,
  },
  // The header being dragged, outlined in the brand colour
  sectionLifted: {
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    minHeight: 52,
  },
  // A draggable header: the grip takes the left inset
  headerRowSortable: {
    paddingLeft: spacing.xs,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  headerName: {
    ...type.headline,
  },
  headerPreview: {
    ...type.footnote,
    marginTop: 2,
  },
  emptyRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  emptyRowPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  emptyText: {
    ...type.subhead,
    color: colors.primaryText,
    textAlign: "center",
    paddingVertical: spacing.xl,
  },
});
