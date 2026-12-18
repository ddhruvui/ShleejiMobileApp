import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import EditTaskModal from "./EditTaskModal";
import ConfirmModal from "./ConfirmModal";
import MakeUpTickModal from "./MakeUpTickModal";
import FormattedText from "./FormattedText";
import { ActionSheet, Badge, Checkbox, IconButton } from "./ui";
import { daysLabel, makeUpDayLabel, makeUpDayPhrase } from "../utils/goalSync";
import { LEGACY_ORIGIN_NOTE } from "../utils/projectSync";
import { addDaysToDateKey, isTaskDueToday, todayDateKey } from "../utils/ecd";
import { colors, radii, spacing, type, HIT_TARGET } from "../theme";

function getOrdinal(n) {
  const v = n % 100;
  const suffix = ["th", "st", "nd", "rd"];
  return n + (suffix[(v - 20) % 10] || suffix[v] || suffix[0]);
}

function shortDate(value) {
  const [year, month, day] = value.split("-");
  const currentYear = new Date().getFullYear();
  const mm = String(parseInt(month, 10)).padStart(2, "0");
  const dd = String(parseInt(day, 10)).padStart(2, "0");
  if (parseInt(year, 10) === currentYear) return `${mm}/${dd}`;
  return `${mm}/${dd}/${year.slice(-2)}`;
}

/**
 * The due label for a task's ECD, with a tone that says how urgent it is:
 * today (brand), overdue and not done (red), recurring (repeat icon, "Today"
 * in brand when it is due today, else "Repeats" — never the days), otherwise
 * neutral. Undated tasks show no label — the
 * missing date chip says it. Date keys compare as strings (YYYY-MM-DD), never
 * through `new Date("YYYY-MM-DD")`.
 */
export function resolveEcd(task, today = todayDateKey()) {
  const ecd = task.ecd;
  if (!ecd) return null;

  switch (ecd.type) {
    case "date": {
      const value = ecd.value;
      if (value === today) return { label: "Today", tone: "primary", icon: "calendar" };
      if (value === addDaysToDateKey(today, 1))
        return { label: "Tomorrow", tone: "neutral", icon: "calendar-outline" };
      if (value < today && !task.done)
        return { label: `Overdue · ${shortDate(value)}`, tone: "danger", icon: "alert-circle" };
      return { label: shortDate(value), tone: "neutral", icon: "calendar-outline" };
    }
    case "day_of_week":
    case "day_of_month":
    case "day_of_year": {
      // The todo only marks a task as repeating — the days it repeats on
      // stay off the badge (they are in the edit modal) and only reach
      // screen readers, via `schedule`.
      let schedule;
      if (ecd.type === "day_of_week") schedule = daysLabel(ecd.value);
      else if (ecd.type === "day_of_month")
        schedule = [...ecd.value]
          .sort((a, b) => a - b)
          .map((d) => getOrdinal(d))
          .join(", ");
      else schedule = ecd.value;
      const dueToday = !task.done && isTaskDueToday(ecd);
      return {
        label: dueToday ? "Today" : "Repeats",
        schedule,
        tone: dueToday ? "primary" : "neutral",
        icon: "repeat",
        recurring: true,
      };
    }
    default:
      return null;
  }
}


export default function TaskCard({
  task,
  // Drag-to-reorder wiring from the header's ReorderableList —
  // `{ gripProps, lifted }`: shows the grip left of the checkbox and lifts
  // the card while it is dragged. Absent in By Date (no order to change).
  reorder,
  // Daily habit under "One Step At A Time" — the goal links to it by name,
  // so the edit modal locks name and schedule (notes/done stay editable)
  goalManaged,
  // Habit streak for this task, when it has one under "One Step At A Time" —
  // the same "🔥 N" badge the Goals view puts on the matching step. Absent for
  // ordinary tasks, and for a habit the nightly archive has no results for yet.
  streak,
  // The task's header name, shown as a tag after the name — passed only in the
  // By Date view, where tasks from every header are mixed (mirrors the web
  // FE's `.task-card__header-tag`). Absent in the header list.
  headerName,
  // { kind: "goal" | "project", name? } when another view owns the task —
  // named in the edit sheet; the card itself stays plain. Absent otherwise.
  origin,
  onToggleDone,
  onEdit,
  onDelete,
  // Replicate the task: TodoScreen opens the add-task sheet for the same
  // header prefilled with its name, notes and due date. Offered only when
  // passed and the task isn't goal-managed (a second same-named habit would
  // break the goal's name link). Mirrors the web FE's "Copy task" button.
  onCopy,
  // Cover the habit's open missed day (after this card's own confirm). The
  // action shows only when this is passed and `streak.makeUp` is set.
  onMakeUp,
}) {
  const [editModalOpen, setEditModalOpen] = useState(false);
  // Which make-up question is open (mirrors web FE TaskCard): "button" — the
  // "⋯" menu's Make up item, make up only — or "tick" — ticking the habit
  // done while a miss is open: "Make up <day> too?" / "Just today".
  const [makeUpAsk, setMakeUpAsk] = useState(null);
  // A missed habit day still open for a make-up — "skipped Mon, doing it
  // twice today" keeps the streak.
  const makeUp = onMakeUp && streak ? streak.makeUp || null : null;
  const makeUpDay = makeUp ? makeUpDayLabel(makeUp.dueDate) : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const due = resolveEcd(task);
  // The days the streak is measured over, worded as the Goals view words them
  // (a seven-day habit reads "Daily"). Habits always carry a day_of_week ECD.
  const streakDays =
    task.ecd && task.ecd.type === "day_of_week"
      ? daysLabel(task.ecd.value)
      : null;

  const notes =
    origin && task.notes && LEGACY_ORIGIN_NOTE.test(task.notes.trim())
      ? ""
      : task.notes;

  const menuActions = [
    ...(makeUp
      ? [
          {
            key: "makeup",
            label: `Make up ${makeUpDay}`,
            icon: "refresh",
            onPress: () => setMakeUpAsk("button"),
          },
        ]
      : []),
    {
      key: "edit",
      label: "Edit task",
      icon: "pencil",
      onPress: () => setEditModalOpen(true),
    },
    ...(onCopy && !goalManaged
      ? [
          {
            key: "copy",
            label: "Copy task",
            icon: "copy-outline",
            onPress: () => onCopy(task),
          },
        ]
      : []),
    {
      key: "delete",
      label: "Delete task",
      icon: "trash-outline",
      destructive: true,
      onPress: () => onDelete(task._id),
    },
  ];

  return (
    <>
      {/* Checkbox, body and "⋯" are siblings (not nested in one pressable) so
          screen readers can reach each control on its own. The whole row
          still highlights while the body is pressed. */}
      <View
        style={[
          styles.card,
          reorder && styles.cardSortable,
          pressed && styles.pressed,
          reorder?.lifted && styles.lifted,
        ]}
      >
        {/* Drag handle — a sibling like the checkbox and "⋯", so screen
            readers reach it on its own (with Move up / Move down actions) */}
        {reorder ? (
          <View
            {...reorder.gripProps}
            testID={`grip-${task._id}`}
            hitSlop={{ left: spacing.sm }}
            style={styles.grip}
          >
            <MaterialCommunityIcons
              name="drag-vertical"
              size={22}
              color={reorder.lifted ? colors.primary : colors.textTertiary}
            />
          </View>
        ) : null}
        <Checkbox
          checked={task.done}
          label={task.done ? `Mark "${task.name}" as not done` : `Mark "${task.name}" as done`}
          onPress={() =>
            !task.done && makeUp
              ? setMakeUpAsk("tick")
              : onToggleDone(task._id)
          }
          style={styles.checkbox}
        />

        <Pressable
          testID={`task-${task._id}`}
          onPress={() => setEditModalOpen(true)}
          onLongPress={() => setMenuOpen(true)}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={`${task.name}${headerName ? `, in ${headerName}` : ""}${task.done ? ", done" : ""}${
            due ? `, ${due.label}` : ""
          }${
            due && due.schedule ? `, repeats ${due.schedule}` : ""
          }`}
          accessibilityHint="Opens the task. Long press for more actions."
          style={styles.body}
        >
          {/* One line — due badge, name, streak — and a second line only
              when there are notes */}
          <View style={styles.titleRow}>
            {due ? (
              <Badge
                label={due.label}
                tone={due.tone}
                icon={due.icon}
                style={styles.dueBadge}
              />
            ) : null}
            <Text style={[styles.name, task.done && styles.nameDone]}>
              {task.name}
            </Text>
            {/* Habit streak, same badge the Goals view shows on the step this
                task belongs to — counted over the days the task is due, so an
                untouched off-day never breaks it. */}
            {streak ? (
              <Badge
                label={String(streak.current)}
                icon="flame"
                tone="accent"
                outline
                style={styles.dueBadge}
                accessibilityLabel={`Current streak: ${streak.current} scheduled ${
                  streak.current === 1 ? "day" : "days"
                } in a row (best ${streak.longest})${
                  streakDays ? `, counting only ${streakDays}` : ""
                }`}
              />
            ) : null}
          </View>
          {/* By Date's header tag — its own line, so a long header name
              never squeezes the task name on a phone */}
          {headerName ? (
            <View style={styles.hintRow}>
              <Badge label={headerName} tone="neutral" outline testID="task-header-tag" />
            </View>
          ) : null}
          {/* A hint, not a control: the row's controls stay siblings, so the
              make-up itself lives in the "⋯" menu. Its own line, so it never
              squeezes the name on a phone. */}
          {makeUp ? (
            <View style={styles.hintRow}>
              <Badge
                label={`Missed ${makeUpDay} · make up to keep 🔥 ${makeUp.restores}`}
                icon="refresh"
                tone="accent"
                accessibilityLabel={`Missed ${makeUpDay}: can be made up from the more actions menu to keep a ${makeUp.restores}-day streak`}
              />
            </View>
          ) : null}
          {notes ? (
            // In full, like the web FE (no one-line clamp)
            <FormattedText markup={notes} style={styles.notesText} />
          ) : null}
        </Pressable>

        <IconButton
          icon="ellipsis-horizontal"
          label={`More actions for ${task.name}`}
          onPress={() => setMenuOpen(true)}
          size="sm"
          style={styles.more}
        />
      </View>

      <ActionSheet
        visible={menuOpen}
        title={task.name}
        subtitle={due ? due.label : undefined}
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />

      <EditTaskModal
        visible={editModalOpen}
        taskName={task.name}
        createdAt={task.createdAt}
        updatedAt={task.updatedAt}
        ecd={task.ecd}
        goalManaged={goalManaged}
        origin={origin}
        notes={notes}
        onConfirm={(payload) => {
          onEdit(task._id, payload);
          setEditModalOpen(false);
        }}
        onCancel={() => setEditModalOpen(false)}
      />

      {makeUp ? (
        makeUpAsk === "tick" ? (
          <MakeUpTickModal
            visible
            taskName={task.name}
            dayLabel={makeUpDayPhrase(makeUp.dueDate)}
            restores={makeUp.restores}
            onConfirm={async () => {
              setMakeUpAsk(null);
              await onToggleDone(task._id);
              await onMakeUp(task._id);
            }}
            onDecline={() => {
              setMakeUpAsk(null);
              onToggleDone(task._id);
            }}
            onCancel={() => setMakeUpAsk(null)}
          />
        ) : (
          <ConfirmModal
            visible={makeUpAsk === "button"}
            tone="accent"
            icon="refresh"
            title={`Make up ${makeUpDay}?`}
            message={`You missed "${task.name}" on ${makeUpDay}. Do an extra session to cover it and your 🔥 ${makeUp.restores}-day streak keeps going. ${makeUpDay} then counts as kept. This can't be undone.`}
            confirmLabel="I made it up"
            onConfirm={() => {
              setMakeUpAsk(null);
              onMakeUp(task._id);
            }}
            onCancel={() => setMakeUpAsk(null)}
          />
        )
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: spacing.xs,
    paddingRight: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    backgroundColor: colors.surface,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  // The grip takes the checkbox's left inset
  cardSortable: {
    paddingLeft: 0,
  },
  // The card being dragged: lifted off the list, outlined in the brand colour
  lifted: {
    borderRadius: radii.md,
    borderTopColor: "transparent",
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  grip: {
    width: 28,
    height: HIT_TARGET,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -spacing.xs,
  },
  checkbox: {
    marginLeft: spacing.xs,
  },
  body: {
    flex: 1,
    paddingVertical: 11,
    paddingRight: spacing.xs,
  },
  name: {
    flexShrink: 1,
    ...type.callout,
    fontWeight: "500",
    lineHeight: 21,
  },
  nameDone: {
    textDecorationLine: "line-through",
    color: colors.textTertiary,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  dueBadge: {
    marginTop: 2,
    flexShrink: 0,
  },
  hintRow: {
    flexDirection: "row",
    marginTop: 6,
  },
  notesText: {
    ...type.footnote,
    marginTop: 4,
  },
  more: {
    marginTop: 6,
  },
});
