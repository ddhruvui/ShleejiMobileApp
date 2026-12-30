import React, { useState, useEffect, useCallback } from "react";
import { StyleSheet, View, Text, Pressable } from "react-native";
import AddButton from "./AddButton";
import Mala from "./Mala";
import * as goalsApi from "../api/goals";
import * as headersApi from "../api/headers";
import * as projectsApi from "../api/projects";
import * as tasksApi from "../api/tasks";
import GoalModal from "./GoalModal";
import AddStepModal from "./AddStepModal";
import StepDaysModal from "./StepDaysModal";
import ConfirmModal from "./ConfirmModal";
import {
  ActionSheet,
  Badge,
  Banner,
  Block,
  BlockHead,
  Button,
  Card,
  Checkbox,
  Choices,
  EmptyState,
  IconButton,
  ListRow,
  LoadingState,
  ProgressBar,
} from "./ui";
import { colors, radii, spacing, type, themed } from "../theme";
import CollapseToggle, { previewNames } from "./CollapseToggle";
import ReorderableList from "./ReorderableList";
import DragGrip from "./DragGrip";
import PhotoTile, { PHOTO_GAP, photoRatio } from "./PhotoTile";
import * as dreamPhotos from "../state/dreamPhotos";
import { masonry, targetPriority } from "../utils/reorder";
import { averageLine, countsFor, isCountable, summarizeCounts } from "../utils/counts";
import { todayDateKey } from "../utils/ecd";
import { shortDate } from "../utils/planner";
import { habitWeek } from "../utils/progress";
import { plural } from "../utils/sunrise";
import {
  ONE_STEP_HEADER,
  WEEK_DAYS,
  daysLabel,
  daysToEcd,
  fetchOneStepStreaks,
  isOneStepHeaderName,
  stepDays,
  streakFor,
} from "../utils/goalSync";

const CHECKIN = [
  { value: "not_yet", label: "Not yet" },
  { value: "a_little", label: "A little" },
  { value: "yes", label: "Yes" },
];

/**
 * Under-progress steps sort above the pending backlog (stable within each
 * group) — the goals-side mirror of the todo's undone-above-done barrier.
 * Every step mutation persists this order, and the render applies it too so
 * legacy goals stored unsorted display correctly before their next write.
 */
function sortSteps(steps) {
  return [
    ...steps.filter((s) => s.status !== "pending"),
    ...steps.filter((s) => s.status === "pending"),
  ];
}

/**
 * Goals (mirrors web FE `GoalsPanel`): why the daily habits are done. Each
 * goal shows its Dream Board pictures, how its habits went this week, a mala of
 * every day ever kept per habit, and asks once a month whether the goal itself
 * is closer. Finished projects stand on the shelf below.
 *
 * `withToday(name, streak)` returns the streak with today's tick counted (the
 * shell knows what is ticked), so a step shows the same number as its task on
 * Today and in the todo; `beadsOf(name)` counts every day it was kept.
 */
export default function GoalsSection({
  onTasksChanged,
  onDragStateChange,
  withToday,
  beadsOf,
  isDoneToday,
  counts,
}) {
  const [goals, setGoals] = useState([]);
  /** Current/best streak of a started step, keyed by lower-cased step name. */
  const [streaks, setStreaks] = useState(null);
  // Context: a goal still works without its pictures or the shelf
  const { photos, files } = dreamPhotos.useDreamPhotos();
  const [shelf, setShelf] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyStep, setBusyStep] = useState(null);

  // Modal states. There is no edit mode: the goal heading has no Edit button,
  // so a goal is created here and afterwards only its steps change.
  // false, or {} while open ({ error } after a failed save)
  const [addGoalOpen, setAddGoalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [addStepGoal, setAddStepGoal] = useState(null);
  const [addingStep, setAddingStep] = useState(false);
  const [deleteStepTarget, setDeleteStepTarget] = useState(null);
  // Day picker, opened either to start a pending step or to reschedule a
  // started one. `mode` decides which of the two the confirm handler runs.
  const [daysTarget, setDaysTarget] = useState(null);

  const loadGoals = useCallback(async () => {
    try {
      const all = await goalsApi.getAll();
      setGoals(all);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Habit streaks for the started steps — the same map the todo builds for its
   * "One Step At A Time" cards, so both views show a habit the same number.
   * A failure leaves it null and simply hides the badges.
   */
  const loadStreaks = useCallback(async () => {
    setStreaks(await fetchOneStepStreaks());
  }, []);

  const loadShelf = useCallback(async () => {
    const all = await projectsApi.getAll();
    setShelf(
      all
        .filter((p) => p.finishedAt)
        .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt)),
    );
  }, []);

  useEffect(() => {
    loadGoals();
    loadStreaks();
    loadShelf().catch(() => {});
    dreamPhotos.sync();
  }, [loadGoals, loadStreaks, loadShelf]);

  /** "Is the goal itself closer?": one answer a month, changeable. */
  const handleCheckin = async (goal, answer) => {
    try {
      await goalsApi.update(goal._id, {
        checkin: { month: todayDateKey().slice(0, 7), answer },
      });
      await loadGoals();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReopen = async (project) => {
    try {
      await projectsApi.update(project._id, { finished: false });
      await loadShelf();
      setNotice(`"${project.name}" is back in Projects.`);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  /** "9 of 12 habit days kept this week", over the goal's own habits. */
  const weekLine = (goal) => {
    const weekday = WEEK_DAYS[new Date().getDay()];
    const started = goal.steps.filter((s) => s.status !== "pending");
    const own = {};
    for (const step of started) {
      const streak = streakFor(streaks, step.name);
      if (streak) own[step.name.trim().toLowerCase()] = streak;
    }
    const due = started.filter((s) => stepDays(s).includes(weekday));
    const week = habitWeek(
      own,
      { done: due.filter((s) => isDoneToday(s.name)).length, total: due.length },
      todayDateKey(),
    );
    if (!week) return null;
    const kept = week.reduce((sum, d) => sum + d.done, 0);
    const total = week.reduce((sum, d) => sum + d.total, 0);
    return total > 0 ? `${kept} of ${plural(total, "habit day")} kept this week` : null;
  };

  /* ── Goal CRUD ── */

  const handleSaveGoal = async (draft) => {
    try {
      await goalsApi.create({
        name: draft.name,
        steps: draft.stepNames.map((name) => ({ name, status: "pending" })),
      });
      await loadGoals();
      setAddGoalOpen(false);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setAddGoalOpen((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  /**
   * Append one step to a goal's backlog — the goals-side equivalent of adding
   * a task to a header. New steps start pending.
   */
  const handleAddStep = async (name) => {
    if (!addStepGoal) return;
    setAddingStep(true);
    try {
      await goalsApi.update(addStepGoal._id, {
        steps: [...addStepGoal.steps, { name, status: "pending" }],
      });
      await loadGoals();
      setAddStepGoal(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setAddStepGoal((s) => (s ? { ...s, error: err.message } : s));
    } finally {
      setAddingStep(false);
    }
  };

  /** Reorder goals; the server shifts the others to keep 0..n-1 contiguous. */
  // A goal card dropped (grip drag or a screen reader's Move up/down) at
  // `priority`: one save — the server shifts the others — then reload.
  const handleMoveGoal = async (goal, priority) => {
    try {
      await goalsApi.update(goal._id, { priority });
      await loadGoals();
      setError(null);
    } catch (err) {
      // Reload first: a successful reload clears the error, so set it after.
      await loadGoals();
      setError(err.message);
    }
  };

  /** A step dropped (grip drag or a screen reader's Move up/down) at index
   * `to` of the sorted (started-first) list the card renders: the step list
   * is replaced wholesale, once. The grip never crosses the started/pending
   * barrier (`groupOf` below). */
  const handleDropStep = async (goal, from, to) => {
    const steps = sortSteps(goal.steps);
    const [moved] = steps.splice(from, 1);
    steps.splice(to, 0, moved);
    setBusyStep(`${goal._id}:${to}`);
    try {
      await goalsApi.update(goal._id, { steps });
      await loadGoals();
      setError(null);
    } catch (err) {
      await loadGoals();
      setError(err.message);
    } finally {
      setBusyStep(null);
    }
  };

  const handleDeleteGoal = async () => {
    if (!deleteTarget) return;
    try {
      await goalsApi.remove(deleteTarget._id);
      setGoals((prev) => prev.filter((g) => g._id !== deleteTarget._id));
      setDeleteTarget(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteTarget((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  /* ── Step transitions ──
   * A step is under progress exactly while its daily task lives under the
   * "One Step At A Time" header. Start creates the task on the weekdays the
   * user picked (header reused when one exists, created otherwise — same
   * find-or-create pattern as event scheduling) and the habit is kept for
   * life; Pause removes the task and shelves the step. Deleting the task from
   * the todo pauses the step too (see utils/goalSync). */

  const findOneStepHeader = async () => {
    const all = await headersApi.getAll();
    return all.find((h) => isOneStepHeaderName(h.name));
  };

  /** The started step's task under "One Step At A Time", matched by name. */
  const findStepTask = async (stepName) => {
    const header = await findOneStepHeader();
    if (!header) return null;
    const tasks = await tasksApi.getAll(header._id);
    return (
      tasks.find(
        (t) => t.name.trim().toLowerCase() === stepName.trim().toLowerCase(),
      ) || null
    );
  };

  const patchStep = async (goal, stepIndex, patch) => {
    const steps = sortSteps(goal.steps).map((s, i) =>
      i === stepIndex ? { ...s, ...patch } : s,
    );
    // Re-sort so the step joins its new group (a started step rises to the
    // under-progress block, a paused one drops back to the backlog)
    await goalsApi.update(goal._id, { steps: sortSteps(steps) });
  };

  const updateStepStatus = (goal, stepIndex, status) =>
    patchStep(goal, stepIndex, { status });

  /**
   * Begin a step on the chosen weekdays. The task's ECD is set from `days`
   * even when the task already exists, so a re-start can't leave the todo on
   * an older schedule than the goal claims.
   */
  const handleStartStep = async (goal, stepIndex, days, cue) => {
    const step = sortSteps(goal.steps)[stepIndex];
    setBusyStep(`${goal._id}:${stepIndex}`);
    try {
      const header =
        (await findOneStepHeader()) ||
        (await headersApi.create({ name: ONE_STEP_HEADER }));
      const existing = await tasksApi.getAll(header._id);
      const alreadyThere = existing.find(
        (t) => t.name.trim().toLowerCase() === step.name.trim().toLowerCase(),
      );
      if (alreadyThere) {
        await tasksApi.update(alreadyThere._id, { ecd: daysToEcd(days) });
      } else {
        await tasksApi.create({
          name: step.name,
          headerId: header._id,
          // No "Step towards …" note: the todo marks the task with the
          // Goals icon instead (TaskCard's `origin`).
          notes: "",
          ecd: daysToEcd(days),
        });
      }
      await patchStep(goal, stepIndex, { status: "under_progress", days, cue });
      await loadGoals();
      setDaysTarget(null);
      setError(null);
      setNotice(
        `Started "${step.name}" — under progress every ${days.join(", ")} in "${ONE_STEP_HEADER}".`,
      );
      onTasksChanged();
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDaysTarget((s) => (s ? { ...s, error: err.message } : s));
    } finally {
      setBusyStep(null);
    }
  };

  /**
   * Reschedule a step already under progress: the goal keeps the new days and
   * its task's ECD is rewritten to match, so the streak starts counting the
   * new set from the next nightly archive run.
   */
  const handleChangeDays = async (goal, stepIndex, days, cue) => {
    const step = sortSteps(goal.steps)[stepIndex];
    setBusyStep(`${goal._id}:${stepIndex}`);
    try {
      const task = await findStepTask(step.name);
      if (task) await tasksApi.update(task._id, { ecd: daysToEcd(days) });
      await patchStep(goal, stepIndex, { days, cue });
      await loadGoals();
      setDaysTarget(null);
      setError(null);
      setNotice(
        `"${step.name}" is now due every ${days.join(", ")} — its streak counts those days.`,
      );
      onTasksChanged();
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDaysTarget((s) => (s ? { ...s, error: err.message } : s));
    } finally {
      setBusyStep(null);
    }
  };

  /* under_progress → pending: back to the backlog, daily task removed. */
  const handlePauseStep = async (goal, stepIndex) => {
    const step = sortSteps(goal.steps)[stepIndex];
    setBusyStep(`${goal._id}:${stepIndex}`);
    try {
      const match = await findStepTask(step.name);
      if (match) await tasksApi.remove(match._id);
      await updateStepStatus(goal, stepIndex, "pending");
      await loadGoals();
      setError(null);
      setNotice(
        `"${step.name}" paused — moved back to the backlog and removed from the daily list.`,
      );
      onTasksChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyStep(null);
    }
  };

  /**
   * Remove a step from the backlog. An under-progress step still owns a daily
   * task under "One Step At A Time", so drop that first — same cleanup pause
   * does, otherwise the todo keeps an orphan habit no goal points at.
   */
  const handleDeleteStep = async () => {
    if (!deleteStepTarget) return;
    const { goal, index } = deleteStepTarget;
    const steps = sortSteps(goal.steps);
    const step = steps[index];
    setBusyStep(`${goal._id}:${index}`);
    try {
      if (step.status !== "pending") {
        const match = await findStepTask(step.name);
        if (match) await tasksApi.remove(match._id);
      }
      await goalsApi.update(goal._id, {
        steps: steps.filter((_, i) => i !== index),
      });
      await loadGoals();
      setDeleteStepTarget(null);
      setError(null);
      if (step.status !== "pending") onTasksChanged();
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteStepTarget((s) => (s ? { ...s, error: err.message } : s));
    } finally {
      setBusyStep(null);
    }
  };

  /* ── Render ── */

  if (loading) {
    return <LoadingState compact label="Loading goals…" />;
  }

  return (
    <View>
      <BlockHead title="Goals">
        <AddButton label="Add goal" onPress={() => setAddGoalOpen({})} />
      </BlockHead>
      {error && (
        <Banner
          tone="danger"
          icon="alert"
          onDismiss={() => setError(null)}
          dismissLabel="Dismiss error"
        >
          {`Action failed: ${error}`}
        </Banner>
      )}
      {notice && (
        <Banner
          tone="success"
          icon="checkmark"
          onDismiss={() => setNotice(null)}
          dismissLabel="Dismiss notice"
        >
          {notice}
        </Banner>
      )}

      {/* Goal cards reorder by the grip in their title row, like the todo's
          headers */}
      <ReorderableList
        items={goals}
        getId={(goal) => goal._id}
        getLabel={(goal) => goal.name}
        gripLabel={(goal) => `Reorder goal ${goal.name}`}
        onDragStateChange={onDragStateChange}
        onMove={(goal, to) =>
          handleMoveGoal(
            goal,
            targetPriority(
              goals.map((g) => g.priority),
              to,
            ),
          )
        }
      >
      {(goal, _idx, goalReorder) => {
        // Under-progress steps render above the pending backlog; all step
        // handlers index into this sorted list
        const steps = sortSteps(goal.steps);
        return (
          <GoalCard
            key={goal._id}
            goal={goal}
            reorder={goalReorder}
            photos={photos.filter((p) => p.goalId === goal._id)}
            photoFiles={files}
            week={weekLine(goal)}
            answer={
              goal.checkins?.find((c) => c.month === todayDateKey().slice(0, 7))?.answer
            }
            onCheckin={(answer) => handleCheckin(goal, answer)}
            onAddStep={() => setAddStepGoal(goal)}
            onDeleteGoal={() => setDeleteTarget(goal)}
          >
            {/* Steps reorder by their grip and never leave their group —
                under-progress above the pending backlog, mirroring the
                todo's done/undone barrier */}
            <ReorderableList
              items={steps}
              getId={(step) => step.name}
              groupOf={(step) => step.status !== "pending"}
              getLabel={(step) => step.name}
              gripLabel={(step) => `Reorder step ${step.name}`}
              onDragStateChange={onDragStateChange}
              onMove={(step, to) => handleDropStep(goal, steps.indexOf(step), to)}
            >
            {(step, i, reorder) => {
              const started = step.status !== "pending";
              const isLast = i === steps.length - 1;
              const streak = streakFor(streaks, step.name);
              const doneToday = isDoneToday(step.name);
              const counted = isCountable(step.name, counts)
                ? summarizeCounts(countsFor(counts, step.name))
                : null;
              return (
                <StepRow
                  key={step.name}
                  step={step}
                  reorder={reorder}
                  started={started}
                  isLast={isLast}
                  days={stepDays(step)}
                  streak={streak && withToday(step.name, streak)}
                  beads={beadsOf(step.name)}
                  doneToday={doneToday}
                  waiting={
                    started &&
                    !doneToday &&
                    stepDays(step).includes(WEEK_DAYS[new Date().getDay()])
                  }
                  average={counted ? averageLine(counted) : null}
                  busy={busyStep === `${goal._id}:${i}`}
                  onToggle={() =>
                    started
                      ? handlePauseStep(goal, i)
                      : setDaysTarget({ goal, index: i, mode: "start" })
                  }
                  onSetDays={() =>
                    setDaysTarget({ goal, index: i, mode: "edit" })
                  }
                  onDelete={() => setDeleteStepTarget({ goal, index: i })}
                />
              );
            }}
            </ReorderableList>
          </GoalCard>
        );
      }}
      </ReorderableList>

      {goals.length === 0 && (
        <EmptyState
          compact
          icon="flag-outline"
          title="No goals yet — add one!"
          message={
            'A goal (e.g. "Improve Health") lists the small habits that get you there, built one step at a time: start a step, pick the weekdays it runs on and it\'s under progress — for life — then start the next when it sticks. Its streak counts only those days. Pause anytime to shelve one.'
          }
        />
      )}

      {shelf.length > 0 && (
        <Block title="Finished, and kept" style={styles.shelf} testID="goals-shelf">
          <Card padded={false}>
            {shelf.map((project, i) => (
              <ListRow
                key={project._id}
                first={i === 0}
                left={<View style={styles.orb} />}
                name={project.name}
                detail={`${plural(project.tasks.length, "step")}, finished ${shortDate(project.finishedAt.slice(0, 10))}`}
                right={
                  <Button
                    title="Open again"
                    variant="ghost"
                    size="sm"
                    accessibilityLabel={`Open ${project.name} again`}
                    onPress={() => handleReopen(project)}
                  />
                }
              />
            ))}
          </Card>
        </Block>
      )}

      {/* Modals */}
      <GoalModal
        visible={!!addGoalOpen}
        error={addGoalOpen?.error}
        onConfirm={handleSaveGoal}
        onCancel={() => setAddGoalOpen(false)}
      />

      <StepDaysModal
        visible={!!daysTarget}
        goalName={daysTarget?.goal.name}
        stepName={
          daysTarget
            ? sortSteps(daysTarget.goal.steps)[daysTarget.index].name
            : ""
        }
        initialDays={
          daysTarget
            ? stepDays(sortSteps(daysTarget.goal.steps)[daysTarget.index])
            : undefined
        }
        mode={daysTarget?.mode}
        initialCue={
          daysTarget
            ? sortSteps(daysTarget.goal.steps)[daysTarget.index].cue
            : undefined
        }
        error={daysTarget?.error}
        busy={
          !!daysTarget &&
          busyStep === `${daysTarget.goal._id}:${daysTarget.index}`
        }
        onConfirm={(days, cue) =>
          daysTarget?.mode === "start"
            ? handleStartStep(daysTarget.goal, daysTarget.index, days, cue)
            : handleChangeDays(daysTarget.goal, daysTarget.index, days, cue)
        }
        onCancel={() => setDaysTarget(null)}
      />

      <AddStepModal
        visible={!!addStepGoal}
        goalName={addStepGoal?.name}
        busy={addingStep}
        error={addStepGoal?.error}
        onConfirm={handleAddStep}
        onCancel={() => setAddStepGoal(null)}
      />

      <ConfirmModal
        visible={!!deleteStepTarget}
        message={
          deleteStepTarget
            ? `Delete step "${sortSteps(deleteStepTarget.goal.steps)[deleteStepTarget.index].name}" from "${deleteStepTarget.goal.name}"?${
                sortSteps(deleteStepTarget.goal.steps)[deleteStepTarget.index]
                  .status !== "pending"
                  ? ` Its daily task in "${ONE_STEP_HEADER}" is removed too.`
                  : ""
              }`
            : ""
        }
        error={deleteStepTarget?.error}
        onConfirm={handleDeleteStep}
        onCancel={() => setDeleteStepTarget(null)}
      />

      <ConfirmModal
        visible={!!deleteTarget}
        message={`Delete goal "${deleteTarget?.name}"? Tasks already added to the todo stay.`}
        error={deleteTarget?.error}
        onConfirm={handleDeleteGoal}
        onCancel={() => setDeleteTarget(null)}
      />
    </View>
  );
}

/**
 * One goal: its full name, the "+" that adds a step and a "⋯" menu for the
 * goal-level actions, then the under-progress summary and the step rows.
 * Deliberately no edit action — a goal is created once and afterwards only
 * its steps change, so GoalModal stays create-only.
 */
function GoalCard({
  goal,
  reorder,
  photos,
  photoFiles,
  week,
  answer,
  onCheckin,
  onAddStep,
  onDeleteGoal,
  children,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Collapsed hides the steps (the progress stays) — every goal starts open
  const [open, setOpen] = useState(true);
  const photoSlots = masonry(photos.map(photoRatio));
  const total = goal.steps.length;
  // Anything non-pending counts (covers legacy statuses from old data)
  const underProgressCount = goal.steps.filter(
    (s) => s.status !== "pending",
  ).length;
  const progressLabel = `${underProgressCount} of ${total} under progress`;
  const percent = total > 0 ? Math.round((underProgressCount / total) * 100) : 0;

  // Goal order is manual, like todo headers and projects — changed by the
  // grip in the title row; the server shifts neighbours to stay contiguous.
  const menuActions = [
    {
      key: "delete",
      label: "Delete goal",
      icon: "trash-outline",
      destructive: true,
      onPress: onDeleteGoal,
    },
  ];

  return (
    <>
      <Card padded={false} style={styles.card} testID={`goal-${goal._id}`}>
        <View style={[styles.goalHeader, reorder && styles.goalHeaderSortable]}>
          {reorder ? <DragGrip handle={reorder} testID={`goal-grip-${goal._id}`} /> : null}
          <View style={styles.goalText}>
            {/* A tap on the name folds the goal too (the chevron stays
                the screen-reader control); only the name */}
            <Text
              style={[styles.goalName, styles.nameToggle]}
              numberOfLines={2}
              accessibilityRole="header"
              suppressHighlighting
              onPress={() => setOpen((o) => !o)}
              testID={`goal-name-${goal._id}`}
            >
              {goal.name}
            </Text>
            {!open && total > 0 ? (
              <Text style={styles.preview} numberOfLines={1}>
                {previewNames(sortSteps(goal.steps).map((s) => s.name))}
              </Text>
            ) : null}
          </View>
          <View style={styles.goalActions}>
            {/* Same trailing "+" the todo puts on a header, adding one step
                at a time instead of retyping the whole list. */}
            <IconButton
              icon="add"
              label={`Add step to ${goal.name}`}
              variant="tonal"
              size="sm"
              onPress={onAddStep}
            />
            <IconButton
              icon="ellipsis-horizontal"
              label={`More actions for ${goal.name}`}
              size="sm"
              onPress={() => setMenuOpen(true)}
            />
          </View>
          {/* Expand/collapse at the very right of the title row */}
          <CollapseToggle
            title={goal.name}
            open={open}
            onToggle={() => setOpen((o) => !o)}
            testID={`toggle-goal-${goal._id}`}
          />
        </View>

        {total > 0 && (
          <View style={styles.progress}>
            <View style={styles.progressRow}>
              <Text style={styles.progressText}>{progressLabel}</Text>
              <Text style={styles.progressPct}>{`${percent}%`}</Text>
            </View>
            <ProgressBar
              value={underProgressCount / total}
              tone="success"
              testID={`goal-${goal._id}-progress`}
            />
          </View>
        )}

        {open && photos.length > 0 ? (
          <View style={styles.photos} testID={`goal-${goal._id}-photos`}>
            {[0, 1].map((column) => (
              <View key={column} style={styles.photoColumn}>
                {photos.map((photo, i) =>
                  photoSlots[i].column === column ? (
                    <PhotoTile
                      key={photo._id}
                      uri={dreamPhotos.sourceOf(photo, photoFiles, 500)}
                      ratio={photoRatio(photo)}
                      caption={photo.caption}
                      label={photo.caption || `A picture for ${goal.name}`}
                    />
                  ) : null,
                )}
              </View>
            ))}
          </View>
        ) : null}
        {open && week ? <Text style={styles.week}>{week}</Text> : null}
        {open ? children : null}
        {/* Keeping habits doesn't prove the goal is closer, so ask */}
        {open && underProgressCount > 0 ? (
          <View style={styles.checkin}>
            <Text style={type.subhead}>Is the goal itself closer this month?</Text>
            <Choices
              label={`Is ${goal.name} closer this month?`}
              options={CHECKIN}
              value={answer}
              onPick={onCheckin}
            />
          </View>
        ) : null}
        {open && total === 0 && (
          <Text style={styles.noStepsText}>No steps yet — add one!</Text>
        )}
      </Card>

      <ActionSheet
        visible={menuOpen}
        title={goal.name}
        subtitle={total > 0 ? progressLabel : undefined}
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />
    </>
  );
}

/**
 * A step row in TaskCard's shape so the two lists feel identical: checkbox,
 * name, badges in the todo's ECD slot and a "⋯" menu for the rest. Tapping
 * or long-pressing the row opens the same menu — a step has no edit form.
 */
function StepRow({
  step,
  reorder,
  started,
  isLast,
  days,
  streak,
  beads,
  doneToday,
  waiting,
  average,
  busy,
  onToggle,
  onSetDays,
  onDelete,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const openMenu = () => setMenuOpen(true);
  const schedule = daysLabel(days);
  const status = started ? "Under progress" : "Not started";

  const menuActions = [
    // Only a started step has a schedule to change; a pending one is asked
    // for its days when it starts. The todo can't do it — EditTaskModal
    // locks the ECD of goal-managed tasks, so this is the only way in.
    ...(started
      ? [
          {
            key: "days",
            label: "Set days",
            icon: "calendar-outline",
            disabled: busy,
            onPress: onSetDays,
          },
        ]
      : []),
    {
      key: "delete",
      label: "Delete step",
      icon: "trash-outline",
      destructive: true,
      disabled: busy,
      onPress: onDelete,
    },
  ];

  return (
    <>
      {/* Checkbox, body and "⋯" are siblings so each is its own
          screen-reader stop; the whole row highlights while the body is
          pressed. */}
      <View
        style={[
          styles.stepRow,
          reorder && styles.stepRowSortable,
          isLast && styles.stepRowLast,
          pressed && styles.stepRowPressed,
          reorder?.lifted && styles.stepRowLifted,
        ]}
      >
        {/* The grip moves the step within its group (started or backlog) */}
        {reorder ? <DragGrip handle={reorder} style={styles.grip} /> : null}
        {/* Checkbox drives the step lifecycle: checked = under progress.
            Deliberately no done styling — a started step is active, not
            finished. */}
        <Checkbox
          checked={started}
          label={started ? `Pause "${step.name}"` : `Start "${step.name}"`}
          onPress={onToggle}
          disabled={busy}
          style={styles.checkbox}
        />

        <Pressable
          onPress={openMenu}
          onLongPress={openMenu}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={`${step.name}, ${status}${
            started ? `, ${schedule}` : ""
          }`}
          accessibilityHint="Opens the actions for this step."
          style={styles.stepBody}
        >
          <Text style={styles.stepName}>
            {step.name}
          </Text>
          {/* Same slot the todo uses for the ECD badge. A started step is a
              recurring task there, so it gets the same day list its task
              card shows. */}
          <View style={styles.metaRow}>
            <Badge label={status} tone={started ? "success" : "neutral"} />
            {started && (
              <Badge label={schedule} icon="calendar-outline" tone="neutral" />
            )}
            {started && step.cue ? <Badge label={step.cue} tone="neutral" /> : null}
            {/* Streak over the step's own days — a habit set to Mon/Wed/Fri
                isn't broken by an untouched Tuesday, because no result is
                archived for a day the task wasn't due. Same badge and
                wording TaskCard shows on the habit in the todo. */}
            {started && streak && streak.current > 0 && (
              <Badge
                label={String(streak.current)}
                icon="flame"
                tone="accent"
                outline
                accessibilityLabel={`Current streak: ${streak.current} scheduled ${
                  streak.current === 1 ? "day" : "days"
                } in a row (best ${streak.longest}), counting only ${schedule}`}
              />
            )}
          </View>
          {/* Its beads: every day ever kept. A paused habit keeps its own. */}
          {started || beads > 0 ? (
            <View style={styles.beads}>
              <Mala beads={beads} today={doneToday} waiting={waiting} />
            </View>
          ) : null}
          {beads > 0 ? (
            <Text style={styles.beadsText}>{plural(beads, "day")} kept, for good</Text>
          ) : null}
          {average ? <Text style={styles.beadsText}>{average}</Text> : null}
        </Pressable>

        <IconButton
          icon="ellipsis-horizontal"
          label={`More actions for ${step.name}`}
          onPress={openMenu}
          size="sm"
          style={styles.more}
        />
      </View>

      <ActionSheet
        visible={menuOpen}
        title={step.name}
        subtitle={started ? `${status} · ${schedule}` : status}
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  // A section name that folds its section on tap: as wide as the text, so
  // the rest of the row doesn't react
  nameToggle: {
    alignSelf: "flex-start",
  },
  card: {
    marginBottom: spacing.lg,
  },
  goalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
  },
  // The grip takes the title row's left inset
  goalHeaderSortable: {
    paddingLeft: spacing.xs,
  },
  goalText: {
    flex: 1,
    minWidth: 0,
  },
  goalName: {
    ...type.headline,
  },
  preview: {
    ...type.footnote,
    marginTop: 2,
  },
  goalActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  // The Dream Board's two columns, inside the card
  photos: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: PHOTO_GAP,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xs,
  },
  photoColumn: {
    flex: 1,
  },
  week: {
    ...type.callout,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  checkin: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  beads: {
    marginTop: spacing.md,
  },
  beadsText: {
    ...type.footnote,
    marginTop: spacing.xs,
  },
  shelf: {
    marginTop: spacing.md,
  },
  orb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.gold,
  },
  progress: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.xs + 2,
  },
  progressText: {
    ...type.footnote,
    flex: 1,
  },
  progressPct: {
    ...type.caption,
    color: colors.successText,
  },
  /* Step rows mirror the todo's TaskCard (square checkbox, badges in the
     ECD slot, trailing "⋯") so the two lists feel identical. */
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: spacing.xs,
    paddingRight: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    backgroundColor: colors.surface,
  },
  stepRowLast: {
    borderBottomLeftRadius: radii.lg,
    borderBottomRightRadius: radii.lg,
  },
  // The grip takes the checkbox's left inset
  stepRowSortable: {
    paddingLeft: 0,
  },
  // The step being dragged, outlined in the brand colour
  stepRowLifted: {
    borderRadius: radii.md,
    borderTopColor: "transparent",
    borderWidth: 1.5,
    borderColor: colors.primaryText,
  },
  grip: {
    marginRight: -spacing.xs,
  },
  stepRowPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  checkbox: {
    marginLeft: spacing.xs,
  },
  stepBody: {
    flex: 1,
    paddingVertical: spacing.md - 1,
    paddingRight: spacing.xs,
  },
  stepName: {
    ...type.callout,
    fontWeight: "500",
    lineHeight: 21,
  },
  /* Status, schedule and streak sit together in the todo's ECD slot */
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs + 2,
    marginTop: spacing.xs + 2,
  },
  more: {
    marginTop: spacing.xs + 2,
  },
  noStepsText: {
    ...type.footnote,
    fontStyle: "italic",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
}));
