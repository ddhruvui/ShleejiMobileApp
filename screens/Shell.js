import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AddTaskModal from "../components/AddTaskModal";
import AwayCalendar from "../components/AwayCalendar";
import CallsSection from "../components/CallsSection";
import { useCollapsedSections } from "../components/CollapseToggle";
import ConfirmModal from "../components/ConfirmModal";
import CounterPanel from "../components/CounterPanel";
import DreamBoard from "../components/DreamBoard";
import EditTaskModal from "../components/EditTaskModal";
import EventsSection from "../components/EventsSection";
import GoalsSection from "../components/GoalsSection";
import { CountSheet, HabitDetailSheet } from "../components/HabitSheets";
import HeaderModal from "../components/HeaderModal";
import InsightsSection from "../components/InsightsSection";
import LifeEventsSection from "../components/LifeEventsSection";
import MakeUpTickModal from "../components/MakeUpTickModal";
import Moment from "../components/Moment";
import OnCallSection from "../components/OnCallSection";
import PageScroll from "../components/PageScroll";
import ProjectsSection from "../components/ProjectsSection";
import RemindersPanel from "../components/RemindersPanel";
import Sky from "../components/Sky";
import TabBar from "../components/TabBar";
import TaskList from "../components/TaskList";
import TodayAside from "../components/TodayAside";
import TodayList from "../components/TodayList";
import VacationSection from "../components/VacationSection";
import {
  ActionSheet,
  Banner,
  BannerText,
  ErrorState,
  SegmentedControl,
  SkeletonList,
} from "../components/ui";
import JournalScreen from "./JournalScreen";
import { MAIN_PAGES, pageOf } from "../pages";
import useAppData from "../state/useAppData";
import { colors, spacing, themed } from "../theme";
import { isCountable } from "../utils/counts";
import { addDaysToDateKey } from "../utils/ecd";
import { makeUpDayPhrase, streakFor } from "../utils/goalSync";
import { detailFor } from "../utils/journal";
import { activeShift, formatSpan, minutesLeft, untilLabel } from "../utils/oncall";
import { goalOfHabit, habitPurpose, smallerOn } from "../utils/patterns";
import { comingUp, longDate, planAlerts } from "../utils/planner";
import { habitWeek } from "../utils/progress";
import { restartBanner } from "../utils/restart";
import { dayTally, plural, skyLine } from "../utils/sunrise";
import { firstTaskChoices } from "../utils/today";

const [TODAY] = MAIN_PAGES;

/**
 * The whole app around one sunrise (mirrors web FE `App`): the sky, the banners
 * and the page, over one bar of pages. `useAppData` holds what the pages share,
 * so a tick anywhere moves the same sun; everything else belongs to its page.
 *
 * `view` is a key from `pages.js`. Pages mount when opened and read their own
 * data then. Android's back goes to Today first, and leaves the app from there.
 */
export default function Shell() {
  const insets = useSafeAreaInsets();
  const scroll = useRef(null);
  const [view, setView] = useState("today");
  const openView = useCallback((key) => {
    setDragging(false);
    setView(key);
    scroll.current?.scrollTo?.({ y: 0, animated: false });
  }, []);
  const app = useAppData({ openView });
  // A pull to refresh opens the page anew, so its own data is read again too
  const [turn, setTurn] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [byDate, setByDate] = useState(false);
  const headerSections = useCollapsedSections();
  const dateSections = useCollapsedSections();
  // A task that keeps moving, being settled from Insights: { taskId, times }
  const [deciding, setDeciding] = useState(null);
  const [dating, setDating] = useState(null);

  const page = pageOf(view);
  const { headers, today, todayOpen, todayDone, nextTask, counts, goals } = app;
  const { setNotice, refreshContext } = app;

  // "Spread over 6 days" and the like are about the page they were said on
  useEffect(() => setNotice(null), [view, setNotice]);

  // What other pages may have changed: goals, dates, counts, the Journal page
  useEffect(() => {
    refreshContext();
  }, [page, refreshContext]);

  useEffect(() => {
    if (page === TODAY) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      openView("today");
      return true;
    });
    return () => sub.remove();
  }, [page, openView]);

  const refresh = async () => {
    await app.refreshAll();
    setTurn((n) => n + 1);
  };

  const total = todayOpen.length + todayDone.length;
  const complete = todayOpen.length === 0 && todayDone.length > 0;
  const blocked = app.loading || !!app.error;
  const currentShift = activeShift(app.onCallShifts, app.clock);
  const trip = app.vacationStatus?.onVacation ? app.vacationStatus.active : null;
  const openCount = headers.flatMap((h) => h.tasks).filter((t) => !t.done).length;
  const isOpenTask = (id) =>
    headers.some((h) => h.tasks.some((t) => t._id === id && !t.done));

  const top = (
    <Sky
      title={page === TODAY ? longDate(today) : page.label}
      description={
        page === TODAY ? (blocked ? "" : skyLine(todayDone.length, total)) : page.description
      }
      done={todayDone.length}
      total={total}
      slim={page !== TODAY}
      next={
        page !== TODAY && nextTask ? { name: nextTask.name, onDone: app.tickNext } : null
      }
    />
  );

  const notices = (
    <>
      {app.actionError ? (
        <Banner tone="danger" icon="alert" onDismiss={() => app.setActionError(null)}>
          {`Action failed: ${app.actionError}`}
        </Banner>
      ) : null}

      {/* On every page but Time away, which carries its own fuller banner:
          booking time off and forgetting it is this feature's real failure */}
      {trip && page.key !== "away" ? (
        <Banner
          tone="info"
          icon="sunny"
          testID="vacation-banner"
          onPress={() => openView("away")}
        >
          <BannerText>
            <Text style={styles.strong}>On vacation</Text> — day {trip.dayOfVacation} of{" "}
            {trip.totalDays}
            {trip.note ? ` · ${trip.note}` : ""}. Missed days aren't counted against you.
          </BannerText>
        </Banner>
      ) : null}

      {/* On call right now — every page. Dashed for a secondary shift. */}
      {currentShift ? (
        <Banner
          tone="alert"
          icon="notifications"
          testID="oncall-banner"
          dashed={currentShift.type === "secondary"}
          disabled={page.key === "away"}
          onPress={() => openView("away")}
        >
          <BannerText>
            <Text style={[styles.strong, styles.onCallType]}>
              {currentShift.type === "primary" ? "Primary" : "Secondary"}
            </Text>{" "}
            on call now · until {untilLabel(currentShift, app.clock)} ·{" "}
            {formatSpan(minutesLeft(currentShift, app.clock))} left
          </BannerText>
        </Banner>
      ) : null}

      {app.moment ? (
        <Moment
          moment={app.moment}
          onAct={() => {
            if (app.moment.projectId) app.shelveProject(app.moment.projectId);
            else {
              app.setMoment(null);
              openView("goals");
            }
          }}
          onClose={() => app.setMoment(null)}
        />
      ) : null}
    </>
  );

  const renderToday = () => {
    const habitsDone = todayDone.filter(app.isHabit).length;
    const habitsDue = habitsDone + todayOpen.filter(app.isHabit).length;
    return (
      <>
        <TodayList
          tasks={todayOpen}
          done={todayDone}
          today={today}
          tally={dayTally(habitsDone, todayDone.length - habitsDone)}
          first={app.planned}
          goalOf={(task) => (app.isHabit(task) ? habitPurpose(goals, task.name) : undefined)}
          smallerFor={(task) => smallerOn(goalOfHabit(goals, task.name)?.step, today)}
          detailFor={(task) => detailFor(app.todayPage?.habits ?? [], task.name)}
          onDetail={app.openDetail}
          isCounted={(task) => isCountable(task.name, counts)}
          onAdd={app.addForToday}
          onSeeBuilt={() => openView("goals")}
          onCloseDay={() => openView("journal")}
          // A habit the archive has never scored starts from 0
          streakFor={(task) =>
            app.isHabit(task) && app.streaks
              ? (streakFor(app.streaks, task.name) ?? { current: 0, longest: 0 })
              : undefined
          }
          onToggleDone={app.handleTodayToggle}
          onMove={(task, priority) => app.handleMoveTask(task.headerId)(task._id, priority)}
          onDragStateChange={setDragging}
        />
        <TodayAside
          affirmations={app.affirmations}
          upcoming={comingUp(
            {
              shifts: app.onCallShifts,
              lifeEvents: app.lifeEvents,
              vacations: app.vacations,
              alerts: planAlerts(headers, app.vacations, app.onCallShifts, app.clock, today),
            },
            app.clock,
            today,
          )}
          onOpen={(target) => openView(target === "tasks" ? "todo" : target)}
          week={habitWeek(app.streaks, { done: habitsDone, total: habitsDue }, today)}
          restart={restartBanner(app.latestRestart?.date, today)}
        />
      </>
    );
  };

  /** Loading and load errors block only the views built from the task list. */
  const renderList = (list) => {
    if (app.loading) return <SkeletonList groups={3} rows={3} />;
    if (app.error) return <ErrorState message={app.error} onRetry={app.loadAll} />;
    return list();
  };

  const renderView = () => {
    switch (view) {
      case "today":
        return renderList(renderToday);
      case "todo":
        return renderList(() => (
          <TaskList
            app={app}
            byDate={byDate}
            onByDate={setByDate}
            headerSections={headerSections}
            dateSections={dateSections}
            onDragStateChange={setDragging}
          />
        ));
      case "projects":
        return (
          <ProjectsSection
            onTasksChanged={app.loadAll}
            onProjectTicked={(project) => app.checkProjectFinished(project, false)}
            onShelve={(project) => app.shelveProject(project._id)}
            onDragStateChange={setDragging}
          />
        );
      case "lists":
        return (
          <EventsSection
            onTasksAdded={app.loadAll}
            onViewTodo={() => openView("todo")}
            onDragStateChange={setDragging}
          />
        );
      case "goals":
        return (
          <GoalsSection
            onTasksChanged={app.loadAll}
            withToday={app.withToday}
            beadsOf={app.beadsOf}
            isDoneToday={app.isDoneToday}
            counts={counts}
            onDragStateChange={setDragging}
          />
        );
      case "dreams":
        return <DreamBoard goals={goals} onOpenProjects={() => openView("projects")} />;
      case "counter":
        return (
          <CounterPanel
            counts={counts}
            habits={goals
              .flatMap((g) => g.steps)
              .map((step) => step.name)
              .filter((name) => isCountable(name, counts))}
            today={today}
            onSave={app.saveCounts}
            onCountsChanged={app.setCounts}
          />
        );
      case "people":
        return (
          <View style={styles.blocks}>
            <LifeEventsSection onTasksChanged={app.loadAll} />
            <CallsSection onDragStateChange={setDragging} />
          </View>
        );
      case "away":
        return (
          <View style={styles.blocks}>
            <AwayCalendar
              vacations={app.vacations}
              shifts={app.onCallShifts}
              headers={headers}
              today={today}
            />
            <VacationSection
              onTasksChanged={async () => {
                await app.loadAll();
                await app.refreshVacations();
              }}
              onVacationsChanged={app.refreshVacations}
            />
            <OnCallSection onShiftsChanged={app.refreshOnCall} />
          </View>
        );
      case "reminders":
        return <RemindersPanel settings={app.reminders} onChange={app.setReminders} />;
      default:
        return (
          <InsightsSection
            view={view}
            goals={goals}
            onGoalsChanged={refreshContext}
            onDecide={setDeciding}
            isOpenTask={isOpenTask}
            onRestarted={() => {
              app.refreshRestart();
              app.refreshStreaks();
            }}
          />
        );
    }
  };

  const { deleteTarget, addTask, headerModalState, nextMakeUp, detailTask } = app;
  const deletesHeader = deleteTarget?.type === "header";
  const addTaskHeader = addTask && headers.find((h) => h._id === addTask.headerId);
  const nextMissed = nextMakeUp && streakFor(app.streaks, nextMakeUp.name)?.makeUp;
  const decided =
    deciding && headers.flatMap((h) => h.tasks).find((t) => t._id === deciding.taskId);

  return (
    <View style={styles.screen}>
      <View style={{ height: insets.top, backgroundColor: colors.skyEdge }} />
      {view === "journal" ? (
        <JournalScreen
          top={top}
          notices={notices}
          firstChoices={firstTaskChoices(headers, addDaysToDateKey(today, 1))}
          writes={app.journalWrites}
          onEveningSaved={app.keepEvening}
          onRefresh={app.refreshAll}
        />
      ) : (
        <PageScroll ref={scroll} top={top} onRefresh={refresh} scrollEnabled={!dragging}>
          {notices}
          {page.views.length > 1 ? (
            <SegmentedControl
              testID="page-tabs"
              style={styles.tabs}
              options={page.views.map((v) => ({ value: v.key, label: v.label }))}
              value={view}
              onChange={openView}
            />
          ) : null}
          {/* Insights keeps what it has read while its tabs change */}
          <View key={`${page.key === "insights" ? page.key : view}-${turn}`}>{renderView()}</View>
        </PageScroll>
      )}

      <TabBar
        page={page}
        // The page already open goes back to its first view
        onOpen={(next) => openView(next.views[0].key)}
        marks={{
          today: blocked ? undefined : { count: todayOpen.length, complete },
          tasks: blocked ? undefined : { count: openCount },
          away: currentShift
            ? { live: colors.danger, label: "on call now" }
            : trip
              ? { live: colors.primaryText, label: "on vacation now" }
              : undefined,
        }}
      />

      <ConfirmModal
        visible={!!deleteTarget}
        title={deletesHeader ? "Delete header?" : "Delete task?"}
        message={
          deletesHeader
            ? `Delete header "${deleteTarget?.name}" and all its tasks?`
            : `Delete task "${deleteTarget?.name}"?`
        }
        requireReason={deleteTarget?.type === "task" && deleteTarget?.done === false}
        error={deleteTarget?.error}
        onConfirm={deletesHeader ? app.handleDeleteHeader : app.confirmDeleteTask}
        onCancel={() => app.setDeleteTarget(null)}
      />

      <AddTaskModal
        visible={!!addTaskHeader}
        headerName={addTaskHeader?.name || ""}
        choice={
          addTask?.choose
            ? {
                headers: app.plainHeaders,
                value: addTask.headerId,
                onChange: (headerId) =>
                  app.setAddTask((prev) => prev && { ...prev, headerId }),
              }
            : undefined
        }
        initial={addTask?.initial}
        error={addTask?.error}
        onConfirm={app.handleAddTask}
        onCancel={() => app.setAddTask(null)}
      />

      <HeaderModal
        visible={!!headerModalState}
        headerName={headerModalState?.mode === "edit" ? headerModalState.name : undefined}
        onConfirm={
          headerModalState?.mode === "add" ? app.handleAddHeader : app.handleEditHeader
        }
        error={headerModalState?.error}
        onCancel={() => app.setHeaderModalState(null)}
      />

      {/* The Next bar's tick on a habit that still has yesterday to cover */}
      {nextMissed ? (
        <MakeUpTickModal
          visible
          taskName={nextMakeUp.name}
          dayLabel={makeUpDayPhrase(nextMissed.dueDate)}
          restores={nextMissed.restores}
          onConfirm={() => app.answerNext(true)}
          onDecline={() => app.answerNext(false)}
          onCancel={() => app.setNextMakeUp(null)}
        />
      ) : null}

      {detailTask && isCountable(detailTask.name, counts) ? (
        <CountSheet
          habitName={detailTask.name}
          counts={counts}
          today={today}
          error={app.detailError}
          onSave={app.saveCounts}
          onCancel={app.closeDetail}
        />
      ) : detailTask ? (
        <HabitDetailSheet
          habitName={detailTask.name}
          value={detailFor(app.todayPage?.habits ?? [], detailTask.name)}
          error={app.detailError}
          onConfirm={(detail) => app.saveHabitDetail(detailTask.name, detail)}
          onCancel={app.closeDetail}
        />
      ) : null}

      <ActionSheet
        visible={!!decided}
        testID="decide-sheet"
        title={decided?.name}
        subtitle={deciding ? `Moved ${plural(deciding.times, "time")}. Time to choose.` : ""}
        onClose={() => setDeciding(null)}
        actions={
          decided
            ? [
                {
                  key: "today",
                  label: "Do it today",
                  icon: "sunny-outline",
                  onPress: async () => {
                    await app.handleEditTask(decided.headerId)(decided._id, {
                      name: decided.name,
                      notes: decided.notes,
                      ecd: { type: "date", value: today },
                    });
                    openView("today");
                  },
                },
                {
                  key: "date",
                  label: "Give it a real date",
                  icon: "calendar-outline",
                  onPress: () => setDating(decided),
                },
                {
                  key: "delete",
                  label: "Let it go",
                  icon: "trash-outline",
                  destructive: true,
                  onPress: () => app.handleDeleteTask(decided.headerId)(decided._id),
                },
              ]
            : []
        }
      />

      {dating ? (
        <EditTaskModal
          visible
          taskName={dating.name}
          notes={dating.notes}
          createdAt={dating.createdAt}
          updatedAt={dating.updatedAt}
          ecd={dating.ecd}
          origin={app.originOf(dating.headerId)}
          onConfirm={(payload) => {
            app.handleEditTask(dating.headerId)(dating._id, payload);
            setDating(null);
          }}
          onCancel={() => setDating(null)}
        />
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  // Two or three blocks on one page (People, Time away)
  blocks: {
    gap: spacing.xl,
  },
  strong: {
    fontWeight: "700",
  },
  onCallType: {
    color: colors.dangerText,
  },
  tabs: {
    marginBottom: spacing.lg,
  },
}));
