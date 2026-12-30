import { useCallback, useEffect, useRef, useState } from "react";
import * as dreamPhotos from "./dreamPhotos";
import * as affirmationsApi from "../api/affirmations";
import * as countsApi from "../api/counts";
import * as goalsApi from "../api/goals";
import * as headersApi from "../api/headers";
import * as journalApi from "../api/journal";
import * as lifeEventsApi from "../api/lifeevents";
import * as onCallApi from "../api/oncall";
import * as projectsApi from "../api/projects";
import * as restartApi from "../api/restart";
import * as tasksApi from "../api/tasks";
import * as vacationsApi from "../api/vacations";
import { COUNT_MINUTES, afterCountDeleted, countText, countsFor, withCountText } from "../utils/counts";
import { addDaysToDateKey, getEcdDateKey, todayDateKey } from "../utils/ecd";
import {
  fetchOneStepStreaks,
  isOneStepHeaderName,
  pauseAllStartedSteps,
  pauseStepsMatchingTask,
  streakFor,
} from "../utils/goalSync";
import { detailFor, withHabitDetail } from "../utils/journal";
import {
  syncLifeEventsForTodoDone,
  syncLifeEventsForTodoEdit,
  unlinkLifeEventsForTodoTasks,
} from "../utils/lifeEventSync";
import { syncDailyReminders } from "../utils/notifications";
import { liveBeads, liveStreak, withMakeUp } from "../utils/progress";
import {
  LEGACY_ORIGIN_NOTE,
  syncProjectTaskOrderForTodo,
  syncProjectTasksForTodoDone,
  syncProjectTasksForTodoEdit,
  unlinkProjectTasksForTodoTasks,
} from "../utils/projectSync";
import { REMINDER_DEFAULTS, loadReminderSettings } from "../utils/reminders";
import { projectMoment, streakMoment } from "../utils/sunrise";
import { doneDateKey, doneTodayTasks, todayTasks } from "../utils/today";

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Everything the pages share: the todo and its changes, habit streaks, and the
 * context around them (goals, trips, shifts, counts, two journal pages). It
 * lives above the pages so work done on one is felt on the others; the web
 * FE's `App.tsx` holds the same. `openView` is called when an action leads to
 * another page. Failed context loads are swallowed: they never block the todo.
 */
export default function useAppData({ openView }) {
  const [headers, setHeaders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Habit streaks for the tasks under "One Step At A Time", keyed by name.
  // Null while loading and after a failed fetch, which just hides them.
  const [streaks, setStreaks] = useState(null);
  const [onCallShifts, setOnCallShifts] = useState([]);
  const [clock, setClock] = useState(() => new Date());
  const [vacationStatus, setVacationStatus] = useState(null);
  const [vacations, setVacations] = useState([]);
  // The latest fresh start (POST /restart), for Today's "Restarted from …"
  const [latestRestart, setLatestRestart] = useState(null);

  const [goals, setGoals] = useState([]);
  const [lifeEvents, setLifeEvents] = useState([]);
  const [affirmations, setAffirmations] = useState([]);
  const [counts, setCounts] = useState([]);
  const [todayPage, setTodayPage] = useState(null);
  // Counts what ticks and counts write in the Journal, so an open page re-reads
  const [journalWrites, setJournalWrites] = useState(0);
  // Yesterday's page: it may say what today starts with
  const [lastPage, setLastPage] = useState(null);
  const [reminders, setReminders] = useState(REMINDER_DEFAULTS);

  // A milestone or finished project, shown once at the top of the page
  const [moment, setMoment] = useState(null);
  const [notice, setNotice] = useState(null);

  // Dialogs
  const [deleteTarget, setDeleteTarget] = useState(null);
  // The add-task sheet: { headerId, initial?, choose? } — `initial` prefills it
  // (Copy task), `choose` lets the header be picked in the sheet (from Today)
  const [addTask, setAddTask] = useState(null);
  const addTaskHeaderId = addTask ? addTask.headerId : null;
  const [headerModalState, setHeaderModalState] = useState(null);
  // The Next bar's habit whose missed day can still be covered
  const [nextMakeUp, setNextMakeUp] = useState(null);
  // The habit whose detail (or count) is being written, with a failed save
  const [detailTask, setDetailTask] = useState(null);
  const [detailError, setDetailError] = useState(null);

  /* ── Loading ── */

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
    }
  }, []);

  /**
   * Habit streaks. The archive scores a day at the following midnight, so these
   * are the numbers up to yesterday; `withToday` adds today's tick.
   */
  const refreshStreaks = useCallback(async () => {
    setStreaks(await fetchOneStepStreaks());
  }, []);

  /** Trips, for the banner, the calendar and silencing the reminders. */
  const refreshVacations = useCallback(async () => {
    const [status, all] = await Promise.allSettled([
      vacationsApi.getStatus(),
      vacationsApi.getAll(),
    ]);
    setVacationStatus(status.status === "fulfilled" ? status.value : null);
    if (all.status === "fulfilled") setVacations(all.value);
  }, []);

  const refreshRestart = useCallback(async () => {
    try {
      setLatestRestart(await restartApi.getLatest());
    } catch {
      setLatestRestart(null);
    }
  }, []);

  const refreshOnCall = useCallback(async () => {
    try {
      setOnCallShifts(await onCallApi.getAll());
    } catch {
      setOnCallShifts([]);
    }
  }, []);

  /** Goals, people, affirmations, counts and the two journal pages around
      today. Each keeps its last value when its own request fails. */
  const refreshContext = useCallback(async () => {
    const day = todayDateKey();
    const keep = async (request, set) => {
      try {
        set(await request);
      } catch {
        /* context only */
      }
    };
    await Promise.all([
      keep(goalsApi.getAll(), setGoals),
      keep(lifeEventsApi.getAll(), setLifeEvents),
      keep(affirmationsApi.getAll(), setAffirmations),
      keep(countsApi.getAll(), setCounts),
      keep(journalApi.get(day), setTodayPage),
      keep(journalApi.get(addDaysToDateKey(day, -1)), setLastPage),
    ]);
  }, []);

  const refreshAll = useCallback(
    () => {
      // Not waited for: uploads may take longer than a pull should
      dreamPhotos.sync();
      return Promise.all([
        loadAll(),
        refreshStreaks(),
        refreshVacations(),
        refreshOnCall(),
        refreshRestart(),
        refreshContext(),
      ]);
    },
    [loadAll, refreshStreaks, refreshVacations, refreshOnCall, refreshRestart, refreshContext],
  );

  useEffect(() => {
    loadAll();
    refreshStreaks();
    refreshVacations();
    refreshOnCall();
    refreshRestart();
    loadReminderSettings().then(setReminders);
    dreamPhotos.sync();
  }, [loadAll, refreshStreaks, refreshVacations, refreshOnCall, refreshRestart]);

  // "Time left" on call, and a shift's end, follow the device clock.
  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  // The reminders say what is still open, so they follow every change.
  useEffect(() => {
    if (loading || headers.length === 0) return;
    const today = todayDateKey();
    const tomorrow = addDaysToDateKey(today, 1);
    syncDailyReminders({
      headers,
      vacations,
      streaks,
      settings: reminders,
      firstTask: (key) =>
        (key === today ? lastPage : key === tomorrow ? todayPage : null)?.tomorrow ?? null,
    });
  }, [loading, headers, vacations, streaks, reminders, lastPage, todayPage]);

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

  /* ── What each header is ── */

  const headerNameById = new Map(headers.map((h) => [h._id, h.name]));
  // Daily habits under "One Step At A Time" belong to a goal step by name;
  // TaskCard locks name and schedule edits for them.
  const oneStepHeaderIds = new Set(
    headers.filter((h) => isOneStepHeaderName(h.name)).map((h) => h._id),
  );
  const projectHeaderIds = new Set(
    headers.filter((h) => h.projectId != null).map((h) => h._id),
  );
  /** Which other view owns a header's tasks, named in the edit sheet. */
  const originOf = (headerId) =>
    oneStepHeaderIds.has(headerId)
      ? { kind: "goal" }
      : projectHeaderIds.has(headerId)
        ? { kind: "project", name: headerNameById.get(headerId) }
        : undefined;
  const isHabit = (task) => oneStepHeaderIds.has(task.headerId);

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
      // Today showed the covered day already: put the archive's streak back
      await refreshStreaks();
    }
  };

  /** Put `task` in its header as given, undone tasks still above done ones. */
  const showTask = (task) =>
    setHeaders((prev) =>
      prev.map((h) => {
        if (h._id !== task.headerId) return h;
        const tasks = h.tasks.map((t) => (t._id === task._id ? task : t));
        return {
          ...h,
          tasks: [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)],
        };
      }),
    );

  /** The moment a tick earns: a habit's milestone. Project endings follow the
      save, once the project itself says every step is done. */
  const celebrate = (task, streak) => {
    if (task.done || !isHabit(task)) {
      setMoment(null);
      return;
    }
    setMoment(
      streakMoment(task.name, streak ? liveStreak(streak, true, todayDateKey()) : 1),
    );
  };

  /** Say so when the project just had its last step ticked. */
  const checkProjectFinished = (project, early) => {
    if (
      project &&
      !project.finishedAt &&
      project.tasks.length > 0 &&
      project.tasks.every((t) => t.done)
    ) {
      setMoment(projectMoment(project, project.tasks.length, early));
    }
  };

  // Done saves still on their way, per header. Only the last one refetches:
  // an earlier refetch would answer before the later tick was stored and
  // briefly untick it.
  const savingDone = useRef({});

  /**
   * Tick or untick a task. It shows at once — the tick is the moment that has
   * to feel rewarding, so it does not wait for the network — and is put back
   * if the save fails. Resolves to whether it was saved.
   */
  const handleToggleDone = (headerId) => async (taskId) => {
    const header = headers.find((h) => h._id === headerId);
    const task = header?.tasks.find((t) => t._id === taskId);
    if (!task) return false;
    celebrate({ ...task, headerId }, streakFor(streaks, task.name));
    const saving = savingDone.current;
    showTask({
      ...task,
      headerId,
      done: !task.done,
      doneAt: task.done ? null : new Date().toISOString(),
    });
    saving[headerId] = (saving[headerId] ?? 0) + 1;
    try {
      await tasksApi.update(taskId, { done: !task.done });
    } catch (err) {
      saving[headerId] -= 1;
      showTask({ ...task, headerId });
      setActionError(err.message);
      return false;
    }
    saving[headerId] -= 1;
    setJournalWrites((n) => n + 1);
    try {
      if (saving[headerId] === 0) await reloadHeaderTasks(headerId);
      // A task linked from a long-term project mirrors its done state there
      await syncProjectTasksForTodoDone(taskId, !task.done);
      // A task linked from a life event mirrors its done state there too
      await syncLifeEventsForTodoDone(taskId, !task.done);
      if (!task.done && header.projectId) {
        const projects = await projectsApi.getAll();
        checkProjectFinished(
          projects.find((p) => p._id === header.projectId),
          (getEcdDateKey(task.ecd) ?? "") > todayDateKey(),
        );
      }
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    }
    return true;
  };

  /**
   * A tick (or an undo) on Today. When the missed day was done too, its
   * covered streak shows together with the tick, before the server confirms.
   */
  const handleTodayToggle = async (task, alsoMakeUp) => {
    const key = task.name.trim().toLowerCase();
    if (alsoMakeUp) {
      setStreaks((prev) =>
        prev?.[key] ? { ...prev, [key]: withMakeUp(prev[key]) } : prev,
      );
    }
    const saving = handleToggleDone(task.headerId)(task._id);
    const before = streakFor(streaks, task.name);
    // The covered streak is the one that may have reached a milestone
    if (alsoMakeUp && before) celebrate(task, withMakeUp(before));
    const saved = await saving;
    if (!alsoMakeUp) return;
    if (saved) await handleMakeUp(task._id);
    else await refreshStreaks();
  };

  const handleEditTask = (headerId) => async (taskId, payload) => {
    try {
      await tasksApi.update(taskId, {
        name: payload.name,
        notes: payload.notes,
        ecd: payload.ecd,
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

  const confirmDeleteTask = async () => {
    if (!deleteTarget || deleteTarget.type !== "task") return;
    try {
      const header = headers.find((h) => h._id === deleteTarget.headerId);
      await tasksApi.remove(deleteTarget.id);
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

  /** Save a plan alert's moves, then show the list as it now is. */
  const applyPlan = async (alert) => {
    try {
      for (const move of alert.moves) {
        const task = headers
          .find((h) => h._id === move.headerId)
          ?.tasks.find((t) => t._id === move.taskId);
        if (!task) continue;
        const ecd = { type: "date", value: move.date };
        await tasksApi.update(move.taskId, { ecd });
        await syncProjectTasksForTodoEdit(move.taskId, task.name, ecd, task.notes);
      }
      setNotice(alert.done);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    }
    await loadAll();
  };

  /* ── What stands beside a habit: a detail or a count ── */

  /**
   * Write `detail` beside a habit on a day's Journal line. The page is read
   * again first, so a line written meanwhile is never lost.
   */
  const writeHabitDetail = async (date, habitName, detail) => {
    const current = await journalApi.get(date);
    const before = detailFor(current.habits, habitName);
    const after = detail(before);
    if (after === before) return;
    const saved = await journalApi.save(date, {
      habits: withHabitDetail(current.habits, habitName, after),
      base: { habits: current.habits },
    });
    if (date === todayDateKey()) setTodayPage(saved);
    setJournalWrites((n) => n + 1);
  };

  const openDetail = (task) => {
    setDetailError(null);
    setDetailTask(task);
  };

  const saveHabitDetail = async (habitName, detail) => {
    try {
      await writeHabitDetail(todayDateKey(), habitName, () => detail);
      setDetailTask(null);
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
      setDetailError(err.message);
    }
  };

  /**
   * Save a day's counts. A total is always added to the day, as its own entry,
   * so nothing saved earlier (here or on the web) is ever overwritten; the
   * ten-minute average is one per day, and a new one replaces it. They show
   * beside the habit in the Journal, and counting today's habit ticks it too.
   * Resolves to whether the numbers were saved.
   */
  const saveCounts = async ({ habitName, date, total, inTen }) => {
    let added = false;
    try {
      if (inTen !== null) {
        const before = countsFor(counts, habitName).find(
          (c) => c.date === date && c.source === "app",
        );
        if (before) await countsApi.update(before._id, { count: inTen });
        else await countsApi.create({ date, habitName, count: inTen, minutes: COUNT_MINUTES });
      }
      // Last, so a save that failed before it can be repeated without adding twice
      if (total !== null) {
        const made = await countsApi.create({ date, habitName, count: total, minutes: null });
        added = true;
        setCounts((prev) => [...prev, made]);
      }
      const all = await countsApi.getAll();
      setCounts(all);

      if (date === todayDateKey()) {
        const open = headers
          .filter((h) => isOneStepHeaderName(h.name))
          .flatMap((h) => h.tasks)
          .find((t) => !t.done && sameName(t.name, habitName));
        if (open) {
          if (streakFor(streaks, open.name)?.makeUp) setNextMakeUp(open);
          else await handleTodayToggle(open);
        }
      }
      const saved = countsFor(all, habitName)
        .filter((c) => c.date === date)
        .map((c) => c.count);
      await writeHabitDetail(date, habitName, (detail) =>
        withCountText(detail, countText(all, habitName, date), saved),
      );
      setDetailTask(null);
      setActionError(null);
      return true;
    } catch (err) {
      if (!added) {
        setActionError(err.message);
        setDetailError(err.message);
        return false;
      }
      // The number is in: the form must clear, or saving again adds it twice
      setDetailTask(null);
      setActionError(`your count was added, but not everything else: ${err.message}`);
      return true;
    }
  };

  /** Delete one count, and take it out of that day's Journal line. */
  const deleteCount = async (count) => {
    await countsApi.remove(count._id);
    const left = counts.filter((c) => c._id !== count._id);
    setCounts(left);
    const { date, habitName } = count;
    try {
      await writeHabitDetail(date, habitName, (detail) =>
        afterCountDeleted(detail, countText(left, habitName, date)),
      );
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    }
  };

  /** Put a finished project on the shelf in Goals, and show it there. */
  const shelveProject = async (projectId) => {
    try {
      await projectsApi.update(projectId, { finished: true });
      setMoment(null);
      openView("goals");
    } catch (err) {
      setActionError(err.message);
    }
  };

  /* ── Today, derived ── */

  const today = todayDateKey();
  const todayOpen = todayTasks(headers, today);
  const todayDone = doneTodayTasks(headers, today);

  // Habits ticked today, by name — the archive has not scored them yet.
  const habitsDoneToday = new Set(
    headers
      .flatMap((h) => h.tasks)
      .filter((t) => isHabit(t) && doneDateKey(t) === today)
      .map((t) => t.name.trim().toLowerCase()),
  );
  const isDoneToday = (name) => habitsDoneToday.has(name.trim().toLowerCase());
  /** The streak with today's tick counted, for the todo and Goals badges. */
  const withToday = (name, streak) => {
    const current = liveStreak(streak, isDoneToday(name), today);
    return { ...streak, current, longest: Math.max(streak.longest, current) };
  };
  /** Every day ever kept, today's tick included. */
  const beadsOf = (name) => liveBeads(streakFor(streaks, name), isDoneToday(name), today);

  // What last night's page said to start with, while it is still open
  const planned = lastPage?.tomorrow ?? null;
  const plannedTask = planned && todayOpen.find((t) => sameName(t.name, planned.name));
  const nextTask = plannedTask || todayOpen[0];
  const tickNext = () => {
    if (!nextTask) return;
    const makeUp = isHabit(nextTask) ? streakFor(streaks, nextTask.name)?.makeUp : null;
    if (makeUp) setNextMakeUp(nextTask);
    else handleTodayToggle(nextTask);
  };
  const answerNext = (alsoMakeUp) => {
    if (nextMakeUp) handleTodayToggle(nextMakeUp, alsoMakeUp);
    setNextMakeUp(null);
  };

  // Headers a plain task can go under: habits and project steps have their own
  const plainHeaders = headers.filter(
    (h) => !oneStepHeaderIds.has(h._id) && !projectHeaderIds.has(h._id),
  );
  const addForToday = () => {
    const header = plainHeaders[0];
    if (!header) {
      setHeaderModalState({ mode: "add" });
      return;
    }
    setAddTask({
      headerId: header._id,
      choose: true,
      initial: { name: "", notes: "", ecd: { type: "date", value: today } },
    });
  };

  /** The Journal's end of the day, so tomorrow's reminder can start with it. */
  const keepEvening = (page) => {
    if (page.date === todayDateKey()) setTodayPage(page);
  };

  return {
    // Shared data
    headers,
    loading,
    error,
    streaks,
    onCallShifts,
    clock,
    vacationStatus,
    vacations,
    latestRestart,
    goals,
    lifeEvents,
    affirmations,
    counts,
    setCounts,
    todayPage,
    journalWrites,
    reminders,
    setReminders,
    // Loading
    loadAll,
    refreshAll,
    refreshContext,
    refreshStreaks,
    refreshVacations,
    refreshOnCall,
    refreshRestart,
    // Derived
    today,
    todayOpen,
    todayDone,
    planned: plannedTask ? planned : null,
    nextTask,
    headerNameById,
    oneStepHeaderIds,
    plainHeaders,
    originOf,
    isHabit,
    isDoneToday,
    withToday,
    beadsOf,
    // Changes
    handleAddHeader,
    handleEditHeader,
    handleDeleteHeader,
    handleMoveHeader,
    handleAddTask,
    handleCopyTask,
    handleEditTask,
    handleMoveTask,
    handleDeleteTask,
    confirmDeleteTask,
    handleToggleDone,
    handleTodayToggle,
    handleMakeUp,
    applyPlan,
    checkProjectFinished,
    shelveProject,
    saveHabitDetail,
    saveCounts,
    deleteCount,
    keepEvening,
    tickNext,
    answerNext,
    addForToday,
    // Messages and dialogs
    actionError,
    setActionError,
    moment,
    setMoment,
    notice,
    setNotice,
    deleteTarget,
    setDeleteTarget,
    addTask,
    setAddTask,
    headerModalState,
    setHeaderModalState,
    nextMakeUp,
    setNextMakeUp,
    detailTask,
    detailError,
    openDetail,
    closeDetail: () => setDetailTask(null),
  };
}
