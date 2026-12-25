import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import AddButton from "./AddButton";
import CollapseToggle, { previewNames } from "./CollapseToggle";
import DragGrip from "./DragGrip";
import ReorderableList from "./ReorderableList";
import TaskCard from "./TaskCard";
import { ActionSheet, Button, Card, CountPill, Dropdown, EmptyState, IconButton } from "./ui";
import { formatDateKey, getEcdDateKey } from "../utils/ecd";
import { streakFor } from "../utils/goalSync";
import { planAlerts } from "../utils/planner";
import { targetPriority } from "../utils/reorder";
import { colors, radii, spacing, type, themed } from "../theme";

const BY_DATE_SECTION_LABELS = {
  present: "Today",
  past: "Overdue",
  future: "Upcoming",
};

/** Plan problems shown over the list at once; the next come as these go. */
const MAX_ALERTS = 3;

/**
 * Tasks, "To do": every header with its tasks, or the same tasks by date
 * ("View by"). Over it, plans that don't fit the calendar, each with one tap
 * that fixes it (`planAlerts`). `app` is `useAppData`; `byDate` and the folded
 * sections live above, so they last while the app is open.
 */
export default function TaskList({
  app,
  byDate: byDateMode,
  onByDate,
  headerSections,
  dateSections,
  onDragStateChange,
}) {
  const {
    headers,
    today,
    headerNameById,
    oneStepHeaderIds,
    originOf,
    isHabit,
    streaks,
    withToday,
    setAddTask,
    setHeaderModalState,
    setDeleteTarget,
    handleToggleDone,
    handleEditTask,
    handleDeleteTask,
    handleCopyTask,
    handleMakeUp,
    handleMoveTask,
    handleMoveHeader,
  } = app;
  // Header whose "⋯" menu is open: { header, idx }
  const [headerMenu, setHeaderMenu] = useState(null);

  const open = headers.flatMap((h) => h.tasks).filter((t) => !t.done);
  const due = open.filter((t) => {
    const key = getEcdDateKey(t.ecd);
    return key && key <= today;
  }).length;
  const alerts = planAlerts(headers, app.vacations, app.onCallShifts, app.clock, today);

  const badgeFor = (task) => {
    const streak = isHabit(task) ? streakFor(streaks, task.name) : undefined;
    return streak && withToday(task.name, streak);
  };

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

  const renderTaskCard = (task, extra) => (
    <TaskCard
      key={task._id}
      task={task}
      goalManaged={oneStepHeaderIds.has(task.headerId)}
      origin={originOf(task.headerId)}
      streak={badgeFor(task)}
      onToggleDone={handleToggleDone(task.headerId)}
      onEdit={handleEditTask(task.headerId)}
      onDelete={handleDeleteTask(task.headerId)}
      onCopy={handleCopyTask}
      onMakeUp={handleMakeUp}
      {...extra}
    />
  );

  return (
    <View>
      <View style={styles.toolbar}>
        <Text style={styles.summary} accessibilityLiveRegion="polite" testID="task-summary">
          {app.notice ?? `${open.length} open${due > 0 ? ` · ${due} due` : ""}`}
        </Text>
        <Dropdown
          testID="view-by"
          label="View by"
          value={byDateMode ? "date" : "headers"}
          onChange={(v) => onByDate(v === "date")}
          options={[
            { value: "headers", label: "Headers", icon: "list-outline" },
            { value: "date", label: "Date", icon: "calendar-outline" },
          ]}
        />
        {!byDateMode && (
          <AddButton label="Add header" onPress={() => setHeaderModalState({ mode: "add" })} />
        )}
      </View>

      {alerts.slice(0, MAX_ALERTS).map((alert) => (
        <View key={alert.key} style={styles.alert} testID="plan-alert">
          <Text style={styles.alertText}>{alert.text}</Text>
          <Button
            title={alert.button}
            variant="secondary"
            onPress={() => app.applyPlan(alert)}
            style={styles.alertButton}
          />
        </View>
      ))}

        {/* Headers */}
        {!byDateMode &&
          (
          // Headers reorder like tasks: by the grip at the left of each
          // header (no done barrier between headers)
          <ReorderableList
            items={headers}
            getId={(header) => header._id}
            getLabel={(header) => header.name}
            gripLabel={(header) => `Reorder header ${header.name}`}
            onDragStateChange={onDragStateChange}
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
                    color={colors.primaryText}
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
                    onDragStateChange={onDragStateChange}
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
                        streak: badgeFor(task),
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

        {!byDateMode && headers.length === 0 && (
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
        {byDateMode &&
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
                      onDragStateChange={onDragStateChange}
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
        {byDateMode && byDateSections.length === 0 && (
          <EmptyState compact icon="calendar-outline" title="No dated tasks to show." />
        )}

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
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  summary: {
    ...type.subhead,
    flexGrow: 1,
    flexShrink: 1,
    marginLeft: spacing.xs,
  },
  alert: {
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.accentSoft,
  },
  alertText: {
    ...type.callout,
  },
  alertButton: {
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
  },
  // A section name that folds its section on tap: as wide as the text, so
  // the rest of the row doesn't react
  nameToggle: {
    alignSelf: "flex-start",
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
    borderColor: colors.primaryText,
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
}));
