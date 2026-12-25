import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { StyleSheet, View, Text, Pressable } from "react-native";
import * as projectsApi from "../api/projects";
import * as headersApi from "../api/headers";
import * as tasksApi from "../api/tasks";
import ProjectModal from "./ProjectModal";
import ProjectTaskModal from "./ProjectTaskModal";
import ConfirmModal from "./ConfirmModal";
import FormattedText from "./FormattedText";
import {
  ActionSheet,
  Badge,
  Banner,
  BlockHead,
  Button,
  Card,
  Checkbox,
  EmptyState,
  IconButton,
  LoadingState,
  ProgressBar,
} from "./ui";
import { todayDateKey } from "../utils/ecd";
import { colors, radii, spacing, type, themed } from "../theme";
import CollapseToggle, { previewNames } from "./CollapseToggle";
import AddButton from "./AddButton";
import ReorderableList from "./ReorderableList";
import DragGrip from "./DragGrip";
import { targetPriority } from "../utils/reorder";

/** A longer project opens on its next step only; the rest is a tap away. */
const SHORT_PROJECT = 4;

/**
 * The group a project task moves within (mirrors the web FE's `moveGroup`).
 * The server sorts a project's tasks into dated-undone, undated-undone and
 * done, so a drag across those lines would be reverted on the next write —
 * the grip keeps each task inside its group.
 */
function moveGroup(task) {
  if (task.done) return "done";
  return task.date ? "dated" : "undated";
}

/** `M/D` (e.g. 8/14); adds `/YY` when not the current year. */
function formatTaskDate(date) {
  const [y, m, d] = date.split("-").map(Number);
  const label = `${m}/${d}`;
  return y === new Date().getFullYear()
    ? label
    : `${label}/${String(y % 100).padStart(2, "0")}`;
}

/**
 * The status badge for a project task: "Today" in brand, overdue-and-not-done
 * in red, otherwise none. The date itself is shown as a "(M/D)" suffix on
 * the task name, and undated tasks show nothing. Date keys
 * compare as strings (YYYY-MM-DD), never through `new Date("YYYY-MM-DD")`.
 */
function dateBadge(task, today = todayDateKey()) {
  if (!task.date) return null;
  if (task.date === today) {
    return { label: "Today", tone: "primary", icon: "calendar" };
  }
  if (task.date < today && !task.done) {
    return { label: "Overdue", tone: "danger", icon: "alert-circle" };
  }
  return null;
}

/**
 * Long-term projects (mirrors web FE `ProjectsPanel`). `onProjectTicked(project)`
 * gets the saved project after a step was ticked, `onShelve(project)` puts a
 * finished one on the shelf in Goals, where finished projects live.
 */
export default function ProjectsSection({
  onTasksChanged,
  onProjectTicked,
  onShelve,
  onDragStateChange,
}) {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  // Synchronous re-entrancy guard for the task save flow: `busy` (state) only
  // disables the modal button after a re-render, which leaves a window where a
  // fast second tap re-enters handleSaveTask and creates a duplicate linked
  // todo task. A ref flips before the first await, so the re-entry is dropped.
  const savingTaskRef = useRef(false);

  // Modal states
  const [projectModalState, setProjectModalState] = useState(null);
  const [taskModalState, setTaskModalState] = useState(null);
  const [deleteProjectTarget, setDeleteProjectTarget] = useState(null);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState(null);

  const loadProjects = useCallback(async () => {
    try {
      const all = await projectsApi.getAll();
      // Finished projects live on the shelf in Goals
      setProjects(all.filter((p) => !p.finishedAt));
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  /* ── Todo link helpers ──
   * A project task with a date lives in the todo as a one-time date task
   * under the project's own header. The header is identified by `projectId`;
   * creating it is the backend's job (see createTodoTask), including where it
   * sits in the header list. */

  const findProjectHeader = async (project) => {
    const all = await headersApi.getAll();
    return (
      all.find((h) => h.projectId === project._id) ||
      // Header created before projectId existed — matched by name until the
      // server adopts it on the next project header create/cron run.
      all.find(
        (h) =>
          h.projectId == null &&
          h.name.trim().toLowerCase() === project.name.trim().toLowerCase(),
      )
    );
  };

  /**
   * Create the linked todo task for a dated project task; returns its _id.
   *
   * The header comes straight from `POST /headers { name, projectId }`: that
   * call is idempotent per project (it returns the existing header, adopting
   * a legacy name-matched one if needed) and the server places it in the
   * projects' priority order, so there is nothing to find-or-create or
   * re-order here.
   */
  const createTodoTask = async (project, taskName, date, notes) => {
    const header = await headersApi.create({
      name: project.name,
      projectId: project._id,
    });
    const created = await tasksApi.create({
      name: taskName,
      headerId: header._id,
      notes: notes || "",
      ecd: { type: "date", value: date },
    });
    return created._id;
  };

  /* ── Project CRUD ── */

  const handleSaveProject = async (name) => {
    if (!projectModalState) return;
    try {
      if (projectModalState.mode === "add") {
        await projectsApi.create({ name });
      } else {
        const project = projectModalState.project;
        await projectsApi.update(project._id, { name });
        // The server renames the linked todo header as part of the update;
        // just reload the todo so it shows the new name.
        if (name.trim().toLowerCase() !== project.name.trim().toLowerCase()) {
          onTasksChanged();
        }
      }
      await loadProjects();
      setProjectModalState(null);
      setError(null);
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setProjectModalState((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteProjectTarget) return;
    try {
      await projectsApi.remove(deleteProjectTarget._id);
      await loadProjects();
      setDeleteProjectTarget(null);
      setError(null);
      // The server unlinked the project's header and closed the block, so the
      // todo's header order changed even though no task did.
      onTasksChanged();
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteProjectTarget((s) => (s ? { ...s, error: err.message } : s));
    }
  };

  // A project card dropped (grip drag or a screen reader's Move up/down) at
  // `priority`: one save — the server shifts the others and mirrors the new
  // order onto the todo's project headers — then reload.
  const handleMoveProject = async (project, priority) => {
    try {
      await projectsApi.update(project._id, { priority });
      await loadProjects();
      onTasksChanged();
      setError(null);
    } catch (err) {
      // Reload first: a successful reload clears the error, so set it after.
      await loadProjects();
      setError(err.message);
    }
  };

  /* ── Task CRUD ── */

  const replaceTasks = async (project, tasks) => {
    const saved = await projectsApi.update(project._id, { tasks });
    await loadProjects();
    return saved;
  };

  const handleSaveTask = async (draft) => {
    if (!taskModalState || savingTaskRef.current) return;
    savingTaskRef.current = true;
    const { project, taskIndex } = taskModalState;
    setBusy(true);
    try {
      let todoTouched = false;

      if (taskIndex === undefined) {
        // Add: a dated task is mirrored into the todo immediately
        let todoTaskId = null;
        if (draft.date) {
          todoTaskId = await createTodoTask(
            project,
            draft.name,
            draft.date,
            draft.notes,
          );
          todoTouched = true;
        }
        await replaceTasks(project, [
          ...project.tasks,
          {
            name: draft.name,
            notes: draft.notes,
            date: draft.date,
            done: false,
            todoTaskId,
          },
        ]);
      } else {
        // Edit: keep the linked todo task in step with name/date/notes changes
        const current = project.tasks[taskIndex];
        let todoTaskId = current.todoTaskId;
        if (draft.date) {
          if (todoTaskId) {
            if (
              current.name !== draft.name ||
              current.date !== draft.date ||
              current.notes !== draft.notes
            ) {
              await tasksApi.update(todoTaskId, {
                name: draft.name,
                notes: draft.notes || "",
                ecd: { type: "date", value: draft.date },
              });
              todoTouched = true;
            }
          } else if (!current.done) {
            todoTaskId = await createTodoTask(
              project,
              draft.name,
              draft.date,
              draft.notes,
            );
            todoTouched = true;
          }
        } else if (todoTaskId) {
          // Date removed — the todo task no longer belongs there
          await tasksApi.remove(todoTaskId, "Removed from long term project");
          todoTaskId = null;
          todoTouched = true;
        }
        await replaceTasks(
          project,
          project.tasks.map((t, i) =>
            i === taskIndex
              ? {
                  ...t,
                  name: draft.name,
                  notes: draft.notes,
                  date: draft.date,
                  todoTaskId,
                }
              : t,
          ),
        );
      }

      setTaskModalState(null);
      setError(null);
      if (todoTouched) onTasksChanged();
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setTaskModalState((s) => (s ? { ...s, error: err.message } : s));
    } finally {
      setBusy(false);
      savingTaskRef.current = false;
    }
  };

  const handleToggleTaskDone = async (project, taskIndex) => {
    const task = project.tasks[taskIndex];
    const done = !task.done;
    setBusy(true);
    try {
      let todoTaskId = task.todoTaskId;
      let todoTouched = false;
      if (todoTaskId) {
        try {
          await tasksApi.update(todoTaskId, { done });
          todoTouched = true;
        } catch {
          // Linked todo task is gone (deleted outside this panel) — drop the
          // stale link and carry on with the project-side toggle
          todoTaskId = null;
        }
      } else if (!done && task.date) {
        // Undoing after the cron consumed the link: the dated task returns
        // to the todo
        todoTaskId = await createTodoTask(
          project,
          task.name,
          task.date,
          task.notes,
        );
        todoTouched = true;
      }
      const saved = await replaceTasks(
        project,
        project.tasks.map((t, i) =>
          i === taskIndex ? { ...t, done, todoTaskId } : t,
        ),
      );
      if (done) onProjectTicked(saved);
      setError(null);
      if (todoTouched) onTasksChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  /**
   * A task dropped (grip drag or a screen reader's Move up/down) at index
   * `to`: the task list is replaced once. When the moved task is linked to a
   * todo task, the todo keeps the same relative order among linked tasks —
   * the todo task takes the priority of the linked neighbour it passed (the
   * backend shifts the rest), only when the todo had them the other way.
   */
  const handleDropTask = async (project, from, to) => {
    const tasks = [...project.tasks];
    const [moved] = tasks.splice(from, 1);
    tasks.splice(to, 0, moved);
    try {
      await replaceTasks(project, tasks);
      if (moved.todoTaskId) {
        const movedUp = to < from;
        // The nearest linked task on the side the moved task passed
        const neighbour = movedUp
          ? tasks.slice(to + 1).find((t) => t.todoTaskId)
          : [...tasks.slice(0, to)].reverse().find((t) => t.todoTaskId);
        const header = neighbour ? await findProjectHeader(project) : null;
        if (header && neighbour) {
          const todoTasks = await tasksApi.getAll(header._id);
          const movedTodo = todoTasks.find((t) => t._id === moved.todoTaskId);
          const otherTodo = todoTasks.find((t) => t._id === neighbour.todoTaskId);
          const orderMismatch =
            movedTodo &&
            otherTodo &&
            (movedUp
              ? movedTodo.priority > otherTodo.priority
              : movedTodo.priority < otherTodo.priority);
          if (orderMismatch) {
            await tasksApi.update(movedTodo._id, {
              priority: otherTodo.priority,
            });
            onTasksChanged();
          }
        }
      }
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const confirmDeleteTask = async () => {
    if (!deleteTaskTarget) return;
    const { project, taskIndex } = deleteTaskTarget;
    const task = project.tasks[taskIndex];
    setBusy(true);
    try {
      let todoTouched = false;
      if (task.todoTaskId) {
        try {
          await tasksApi.remove(
            task.todoTaskId,
            task.done ? undefined : "Removed from long term project",
          );
          todoTouched = true;
        } catch {
          // Already gone — nothing to clean up
        }
      }
      await replaceTasks(
        project,
        project.tasks.filter((_, i) => i !== taskIndex),
      );
      setDeleteTaskTarget(null);
      setError(null);
      if (todoTouched) onTasksChanged();
    } catch (err) {
      setError(err.message);
      // The dialog stays open; show the failure inside it too
      setDeleteTaskTarget((s) => (s ? { ...s, error: err.message } : s));
    } finally {
      setBusy(false);
    }
  };

  /* ── Render ── */

  if (loading) {
    return <LoadingState compact label="Loading projects…" />;
  }

  return (
    <View>
      <BlockHead title="Projects">
        <AddButton
          label="Add project"
          onPress={() => setProjectModalState({ mode: "add" })}
        />
      </BlockHead>
      {error && (
        <Banner
          tone="danger"
          icon="alert-circle"
          onDismiss={() => setError(null)}
        >
          {`Action failed: ${error}`}
        </Banner>
      )}

      {/* Project cards reorder by the grip in their title row */}
      <ReorderableList
        items={projects}
        getId={(project) => project._id}
        getLabel={(project) => project.name}
        gripLabel={(project) => `Reorder project ${project.name}`}
        onDragStateChange={onDragStateChange}
        onMove={(project, to) =>
          handleMoveProject(
            project,
            targetPriority(
              projects.map((p) => p.priority),
              to,
            ),
          )
        }
      >
      {(project, _idx, projectReorder) => (
        <ProjectCard
          key={project._id}
          project={project}
          reorder={projectReorder}
          onAddTask={() => setTaskModalState({ project })}
          onRename={() => setProjectModalState({ mode: "edit", project })}
          onDelete={() => setDeleteProjectTarget(project)}
          onShelve={() => onShelve(project)}
        >
          {(tasks) => (
          <>
          {/* Tasks reorder by their grip, never across the done/undone
              barrier (same as the todo) nor the dated/undated one the
              server enforces among undone tasks */}
          <ReorderableList
            items={tasks}
            getId={(task) => task.name}
            groupOf={moveGroup}
            getLabel={(task) => task.name}
            gripLabel={(task) => `Reorder task ${task.name}`}
            onDragStateChange={onDragStateChange}
            onMove={(task, to) =>
              handleDropTask(project, project.tasks.indexOf(task), to)
            }
          >
          {(task, taskIdx, reorder) => (
              <ProjectTaskRow
                key={task.name}
                task={task}
                reorder={reorder}
                busy={busy}
                onToggleDone={() => handleToggleTaskDone(project, taskIdx)}
                onEdit={() => setTaskModalState({ project, taskIndex: taskIdx })}
                onCopy={() =>
                  setTaskModalState({
                    project,
                    initial: { name: task.name, notes: task.notes, date: task.date },
                  })
                }
                onDelete={() =>
                  setDeleteTaskTarget({ project, taskIndex: taskIdx })
                }
              />
          )}
          </ReorderableList>
          {project.tasks.length === 0 && (
            <Text style={styles.noTasksText}>
              No tasks yet — add the steps that get this project done.
            </Text>
          )}
          </>
          )}
        </ProjectCard>
      )}
      </ReorderableList>

      {projects.length === 0 && (
        <EmptyState
          compact
          icon="briefcase-outline"
          title="No projects yet — add one!"
          message={
            'A long term project (e.g. "Automated Stock Market") lists the ' +
            'steps that get it done (e.g. "get data from EODHD"). Give a step ' +
            "a date and it shows up in the todo under the project's name; " +
            "once it's done and the nightly cleanup runs, it leaves the todo " +
            "but stays here as a completed step."
          }
        />
      )}

      {/* Modals */}
      <ProjectModal
        visible={!!projectModalState}
        projectName={
          projectModalState?.mode === "edit"
            ? projectModalState.project.name
            : undefined
        }
        error={projectModalState?.error}
        onConfirm={handleSaveProject}
        onCancel={() => setProjectModalState(null)}
      />

      <ProjectTaskModal
        visible={!!taskModalState}
        busy={busy}
        projectName={taskModalState?.project.name ?? ""}
        task={
          taskModalState?.taskIndex !== undefined
            ? {
                name: taskModalState.project.tasks[taskModalState.taskIndex]
                  .name,
                notes:
                  taskModalState.project.tasks[taskModalState.taskIndex].notes,
                date: taskModalState.project.tasks[taskModalState.taskIndex]
                  .date,
              }
            : undefined
        }
        initial={taskModalState?.initial}
        error={taskModalState?.error}
        onConfirm={handleSaveTask}
        onCancel={() => setTaskModalState(null)}
      />

      <ConfirmModal
        visible={!!deleteProjectTarget}
        message={`Delete project "${deleteProjectTarget?.name}"? Tasks already added to the todo stay.`}
        error={deleteProjectTarget?.error}
        onConfirm={handleDeleteProject}
        onCancel={() => setDeleteProjectTarget(null)}
      />

      <ConfirmModal
        visible={!!deleteTaskTarget}
        message={
          deleteTaskTarget
            ? `Delete task "${deleteTaskTarget.project.tasks[deleteTaskTarget.taskIndex].name}" from "${deleteTaskTarget.project.name}"?${deleteTaskTarget.project.tasks[deleteTaskTarget.taskIndex].todoTaskId ? " Its todo entry is removed too." : ""}`
            : ""
        }
        error={deleteTaskTarget?.error}
        onConfirm={confirmDeleteTask}
        onCancel={() => setDeleteTaskTarget(null)}
      />
    </View>
  );
}

/**
 * One project as a card: the full name, a done/total meta line with a
 * progress bar, a grip at the left to reorder it, "+" to add a task and
 * "⋯" for the rest (rename, delete). `children(tasks)` renders the steps: a
 * longer project opens on its next one only.
 */
function ProjectCard({
  project,
  reorder,
  onAddTask,
  onRename,
  onDelete,
  onShelve,
  children,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Collapsed hides the tasks (the progress stays) — every project starts open
  const [open, setOpen] = useState(true);
  const total = project.tasks.length;
  const doneCount = project.tasks.filter((t) => t.done).length;
  const progress = total > 0 ? `${doneCount}/${total} done` : null;
  const finished = total > 0 && doneCount === total;
  const foldable = total > SHORT_PROJECT;
  const [expanded, setExpanded] = useState(false);
  const showAll = !foldable || expanded;

  const menuActions = [
    {
      key: "rename",
      label: "Rename project",
      icon: "pencil",
      onPress: onRename,
    },
    {
      key: "delete",
      label: "Delete project",
      icon: "trash-outline",
      destructive: true,
      onPress: onDelete,
    },
  ];

  return (
    <>
      <Card padded={false} style={styles.card} testID={`project-${project._id}`}>
        {/* Clips row press highlights to the card's corners without putting
            overflow:hidden on the Card itself, which would clip its shadow. */}
        <View style={styles.cardClip}>
          <View style={[styles.header, reorder && styles.headerSortable]}>
            {reorder ? (
              <DragGrip
                handle={reorder}
                testID={`project-grip-${project._id}`}
                style={styles.headerGrip}
              />
            ) : null}
            <View style={styles.headerText}>
              {/* A tap on the name folds the project too (the chevron
                  stays the screen-reader control); only the name */}
              <Text
                style={[styles.projectName, styles.nameToggle]}
                numberOfLines={2}
                accessibilityRole="header"
                suppressHighlighting
                onPress={() => setOpen((o) => !o)}
                testID={`project-name-${project._id}`}
              >
                {project.name}
              </Text>
              {progress ? (
                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>{progress}</Text>
                  <ProgressBar
                    value={doneCount / total}
                    tone={doneCount === total ? "success" : "primary"}
                    style={styles.progress}
                    testID={`project-progress-${project._id}`}
                  />
                </View>
              ) : null}
              {!open && project.tasks.some((t) => !t.done) ? (
                <Text style={styles.preview} numberOfLines={1}>
                  {previewNames(
                    project.tasks.filter((t) => !t.done).map((t) => t.name),
                  )}
                </Text>
              ) : null}
            </View>
            <IconButton
              icon="add"
              variant="tonal"
              label={`Add task to ${project.name}`}
              onPress={onAddTask}
            />
            <IconButton
              icon="ellipsis-horizontal"
              label={`More actions for ${project.name}`}
              onPress={() => setMenuOpen(true)}
            />
            {/* Expand/collapse at the very right of the title row */}
            <CollapseToggle
              title={project.name}
              open={open}
              onToggle={() => setOpen((o) => !o)}
              testID={`toggle-project-${project._id}`}
            />
          </View>
          {/* Undone steps sort first, so the first row is the next step. A
              long finished project folds to its "Put it on the shelf" alone. */}
          {open && (showAll || !finished)
            ? children(showAll ? project.tasks : project.tasks.slice(0, 1))
            : null}
          {open && foldable ? (
            <Button
              title={
                !showAll
                  ? `Show all ${total} steps`
                  : finished
                    ? "Hide the steps"
                    : "Show only the next step"
              }
              variant="ghost"
              onPress={() => setExpanded((all) => !all)}
            />
          ) : null}
          {open && finished ? (
            <View style={styles.finished}>
              <Text style={styles.finishedText}>Every step is done.</Text>
              <Button title="Put it on the shelf" size="sm" onPress={onShelve} />
            </View>
          ) : null}
        </View>
      </Card>

      <ActionSheet
        visible={menuOpen}
        title={project.name}
        subtitle={progress || undefined}
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />
    </>
  );
}

/**
 * A project task in the todo's TaskCard shape: checkbox (done), name, date
 * badge, notes preview, a grip to reorder it and "⋯" for Edit / Copy task /
 * Delete.
 * Tapping the row edits; a long press opens the menu. Everything except the
 * menu button is off while `busy`, as the inline buttons were.
 */
function ProjectTaskRow({
  task,
  reorder,
  busy,
  onToggleDone,
  onEdit,
  onCopy,
  onDelete,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const badge = dateBadge(task);
  const title = task.date
    ? `${task.name} (${formatTaskDate(task.date)})`
    : task.name;

  const menuActions = [
    {
      key: "edit",
      label: "Edit task",
      icon: "pencil",
      disabled: busy,
      onPress: onEdit,
    },
    // Opens Add task prefilled with this task's name, notes and date — a new,
    // undone task once added (a dated one gets its own todo task)
    {
      key: "copy",
      label: "Copy task",
      icon: "copy-outline",
      disabled: busy,
      onPress: onCopy,
    },
    {
      key: "delete",
      label: "Delete task",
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
          styles.taskRow,
          reorder && styles.taskRowSortable,
          pressed && styles.taskRowPressed,
          reorder?.lifted && styles.taskRowLifted,
        ]}
      >
        {/* The grip moves the task within its group (dated, undated, done) */}
        {reorder ? <DragGrip handle={reorder} style={styles.grip} /> : null}
        <Checkbox
          checked={!!task.done}
          label={task.done ? `Mark "${task.name}" as not done` : `Mark "${task.name}" as done`}
          onPress={onToggleDone}
          disabled={busy}
          style={styles.checkbox}
        />
        <Pressable
          onPress={onEdit}
          onLongPress={() => setMenuOpen(true)}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`${title}${task.done ? ", done" : ""}${
            badge ? `, ${badge.label}` : ""
          }`}
          accessibilityHint="Opens the task. Long press for more actions."
          style={styles.taskBody}
        >
          <Text style={[styles.taskName, task.done && styles.taskNameDone]}>
            {title}
          </Text>
          {badge ? (
            <View style={styles.badgeRow}>
              <Badge label={badge.label} tone={badge.tone} icon={badge.icon} />
            </View>
          ) : null}
          {task.notes ? (
            <FormattedText markup={task.notes} style={styles.taskNotes} />
          ) : null}
        </Pressable>
        <IconButton
          icon="ellipsis-horizontal"
          label={`More actions for ${task.name}`}
          onPress={() => setMenuOpen(true)}
        />
      </View>

      <ActionSheet
        visible={menuOpen}
        title={title}
        subtitle={badge?.label}
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  finished: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  finishedText: {
    ...type.callout,
    flex: 1,
  },
  // A section name that folds its section on tap: as wide as the text, so
  // the rest of the row doesn't react
  nameToggle: {
    alignSelf: "flex-start",
  },
  card: {
    marginBottom: spacing.lg,
  },
  cardClip: {
    borderRadius: radii.lg,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
  },
  // The grip takes the title row's left inset
  headerSortable: {
    paddingLeft: spacing.xs,
  },
  headerGrip: {
    marginTop: spacing.xs,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    paddingVertical: spacing.sm + 2,
  },
  projectName: {
    ...type.headline,
  },
  preview: {
    ...type.footnote,
    marginTop: spacing.xs,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs + 2,
  },
  metaText: {
    ...type.caption,
  },
  progress: {
    flex: 1,
    maxWidth: 160,
  },
  /* Task rows mirror the todo's TaskCard (checkbox, name, inline badge,
     notes line, "⋯" menu) so the two lists feel identical. */
  taskRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: spacing.xs,
    paddingRight: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    backgroundColor: colors.surface,
  },
  taskRowPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  // The grip takes the checkbox's left inset
  taskRowSortable: {
    paddingLeft: 0,
  },
  // The task being dragged, outlined in the brand colour
  taskRowLifted: {
    borderRadius: radii.md,
    borderTopColor: "transparent",
    borderWidth: 1.5,
    borderColor: colors.primaryText,
  },
  grip: {
    marginRight: -spacing.xs,
  },
  checkbox: {
    marginLeft: spacing.xs,
  },
  taskBody: {
    flex: 1,
    paddingVertical: spacing.sm + 3,
    paddingRight: spacing.xs,
  },
  taskName: {
    ...type.callout,
    lineHeight: 21,
  },
  taskNameDone: {
    textDecorationLine: "line-through",
    color: colors.textTertiary,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs + 2,
    marginTop: spacing.xs + 2,
  },
  taskNotes: {
    ...type.footnote,
    marginTop: spacing.xs,
  },
  noTasksText: {
    ...type.footnote,
    fontStyle: "italic",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
}));
