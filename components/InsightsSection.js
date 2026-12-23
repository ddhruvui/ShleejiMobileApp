import React, {
  useState,
  useEffect,
  useCallback,
  useImperativeHandle,
  useRef,
} from "react";
import { StyleSheet, View, Text, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as insightsApi from "../api/insights";
import * as restartApi from "../api/restart";
import ConfirmModal from "./ConfirmModal";
import {
  Badge,
  Banner,
  BannerText,
  Button,
  Card,
  CountPill,
  EmptyState,
  IconButton,
  LoadingState,
  ProgressBar,
  SectionHeader,
} from "./ui";
import { colors, spacing, type } from "../theme";
import { todayDateKey } from "../utils/ecd";
import { copyText } from "../utils/clipboard";
import { journalGroups, journalText } from "../utils/daySummary";

/**
 * Insights view: exact habit/task stats from the archive, plus the latest
 * AI coaching report with an on-demand "Generate now" button, and the
 * Journal: what got done today, grouped by header/project and written up in
 * plain language on request (mirrors the web FE's InsightsPanel).
 * Rendered inside TodoScreen's ScrollView when the Insights toggle is active.
 *
 * "Restart" wipes the history behind all of it (`POST /restart`, after a
 * confirmation): streaks, rates and reports start over from zero. Like the
 * web FE, the button sits in the header, top right — TodoScreen's title bar
 * opens the confirmation through `restartRef`. `onRestarted` lets TodoScreen
 * refresh what it reads from that history — Today's "Restarted from …" line
 * and the streak badges.
 */
export default function InsightsSection({ restartRef, onRestarted }) {
  const [stats, setStats] = useState(null);
  const [insight, setInsight] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [day, setDay] = useState(null);
  const [dayError, setDayError] = useState(null);
  const [summarizing, setSummarizing] = useState(false);

  // One write-up at a time: a second request (a reload, or a tap while the
  // automatic one is out) would only race the first.
  const summarizingRef = useRef(false);

  const handleSummarize = useCallback(async () => {
    if (summarizingRef.current) return;
    summarizingRef.current = true;
    setSummarizing(true);
    setDayError(null);
    try {
      setDay(
        await insightsApi.generateJournal(todayDateKey(), deviceTimeZone()),
      );
    } catch (err) {
      setDayError(err.message);
    }
    summarizingRef.current = false;
    setSummarizing(false);
  }, []);

  // Loaded on its own so a failure here never hides the stats above. The
  // summary writes itself (mirrors the web FE): when today has done tasks and
  // no write-up yet (or one written before more was ticked off), it is asked
  // for straight away; "Refresh" asks again.
  const loadDay = useCallback(async () => {
    setDayError(null);
    let view;
    try {
      view = await insightsApi.getJournal(todayDateKey(), deviceTimeZone());
    } catch (err) {
      setDayError(err.message);
      return;
    }
    setDay(view);
    if (view.taskCount > 0 && (!view.summary || view.stale)) {
      handleSummarize();
    }
  }, [handleSummarize]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const statsData = await insightsApi.getStats();
      setStats(statsData);
    } catch (err) {
      setError(err.message);
    }
    try {
      const latest = await insightsApi.getLatest();
      setInsight(latest);
    } catch {
      // No report yet is a normal state, not an error
      setInsight(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
    loadDay();
  }, [loadAll, loadDay]);


  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const fresh = await insightsApi.generate();
      setInsight(fresh);
    } catch (err) {
      setError(err.message);
    }
    setGenerating(false);
  };

  // ── Restart: wipe the history and start fresh ──
  const [confirmingRestart, setConfirmingRestart] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState(null);

  // This view has no toolbar of its own: TodoScreen's title-bar "Restart"
  // opens the confirmation through this handle while Insights shows.
  useImperativeHandle(restartRef, () => ({
    openRestart: () => {
      setRestartError(null);
      setConfirmingRestart(true);
    },
  }));

  const handleRestart = async () => {
    if (restarting) return;
    setRestarting(true);
    setRestartError(null);
    try {
      await restartApi.restart();
    } catch (err) {
      // A failed confirm keeps the dialog open, with the reason in it
      setRestartError(err.message);
      setRestarting(false);
      return;
    }
    setConfirmingRestart(false);
    setRestarting(false);
    onRestarted?.();
    // The reports went with the history; the stats are refetched so the
    // page shows what the server now has rather than an assumed zero.
    await loadAll();
  };

  if (loading) {
    return <LoadingState compact label="Loading insights…" />;
  }

  const hasArchiveData = stats && stats.eventCount > 0;
  const report = insight?.report;
  const vacation = stats?.vacation;
  const onVacation = vacation?.onVacation === true;

  return (
    <View>
      {error && (
        <Banner tone="danger" icon="alert" onDismiss={() => setError(null)}>
          {`Insights error: ${error}`}
        </Banner>
      )}

      {/* ── Vacation notice ──
          Without this the numbers below look broken: a frozen window explains
          why nothing moved, and excluded days explain a denominator that
          shrank. */}
      {onVacation && (
        <Banner tone="info" icon="sunny">
          <BannerText>
            <Text style={styles.strong}>You're on vacation.</Text> These
            numbers are as of {vacation.frozenAt ?? "before you left"} and stay
            put until you're back — days off aren't counted against you, and
            coach reports are paused. Anything you do tick off still counts and
            will show up when you return.
          </BannerText>
        </Banner>
      )}
      {!onVacation && vacation?.justReturnedFrom && (
        <Banner tone="info" icon="home">
          <BannerText>
            <Text style={styles.strong}>Welcome back.</Text> You were away{" "}
            {vacation.justReturnedFrom.days} day
            {vacation.justReturnedFrom.days === 1 ? "" : "s"} — those days
            don't count as misses, and habit streaks start fresh from here.
          </BannerText>
        </Banner>
      )}
      {!onVacation && vacation?.vacationDaysInWindow > 0 && (
        <Text style={styles.vacationHint}>
          {vacation.vacationDaysInWindow} vacation day
          {vacation.vacationDaysInWindow === 1 ? "" : "s"} in this period are
          excluded from the rates below.
        </Text>
      )}

      {/* ── Habits ── */}
      <View style={styles.section}>
        {/* Count + window mirror the web FE's Habits heading, so the rates
            below say which period they cover. */}
        <SectionHeader
          title="Habits"
          right={
            stats ? (
              <View style={styles.headerMeta}>
                {stats.habits.length > 0 ? (
                  <CountPill count={stats.habits.length} />
                ) : null}
                <Text style={styles.periodText}>Last {stats.periodDays} days</Text>
              </View>
            ) : null
          }
        />
        {stats && stats.habits.length > 0 ? (
          stats.habits.map((h) => (
            <HabitCard key={`${h.taskName}-${h.headerName}`} habit={h} />
          ))
        ) : (
          <Card padded={false}>
            <EmptyState
              compact
              icon="repeat"
              title="No habit history yet"
              message="Habits are tasks scheduled by day of week — results are recorded each night."
            />
          </Card>
        )}
      </View>

      {/* ── Tasks ── */}
      <View style={styles.section}>
        <SectionHeader title="Tasks" />
        {hasArchiveData ? (
          <Card>
            <StatRow
              value={stats.oneTimeTasks.completedCount}
              label={`one-time tasks completed in the last ${stats.periodDays} days`}
              testID="insights-completed"
            />
            {/* On or before the planned date is a win — shown first, and
                the slip line only appears when something was actually
                late. Older backends don't send the counts, hence the
                guard. Mirrors the web FE's InsightsPanel. */}
            {stats.oneTimeTasks.onTimeCount !== undefined && (
              <StatRow
                value={stats.oneTimeTasks.onTimeCount}
                label="on or before the planned date"
                tone="success"
                ratio={
                  stats.oneTimeTasks.completedCount > 0
                    ? stats.oneTimeTasks.onTimeCount /
                      stats.oneTimeTasks.completedCount
                    : null
                }
                testID="insights-on-time"
              />
            )}
            {stats.oneTimeTasks.avgSlippageDays !== null &&
              stats.oneTimeTasks.avgSlippageDays > 0 && (
                <StatRow
                  value={`${stats.oneTimeTasks.avgSlippageDays} days`}
                  label="average slip past the planned date"
                  tone="danger"
                  testID="insights-slip"
                />
              )}

            {stats.reschedules.length > 0 && (
              <View style={styles.reschedules}>
                <Text style={styles.subheading}>Most rescheduled:</Text>
                {stats.reschedules.slice(0, 5).map((r, i) => (
                  <View
                    // name + header can repeat in the data, so add the position
                    key={`${r.taskName}-${r.headerName}-${i}`}
                    style={styles.rescheduleRow}
                  >
                    <Text style={styles.rescheduleName} numberOfLines={2}>
                      {r.taskName}
                    </Text>
                    <Text style={styles.rescheduleMeta}>
                      moved {r.total}×
                      {r.pushedLater > 0 ? ` (${r.pushedLater}× pushed later)` : ""}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </Card>
        ) : (
          <Card padded={false}>
            <EmptyState
              compact
              icon="archive-outline"
              title="No task history yet"
              message="Completed tasks are archived by the nightly job."
            />
          </Card>
        )}
      </View>

      {/* ── Coach (AI report) ── */}
      <View style={styles.section}>
        <SectionHeader
          title="Coach"
          right={
            <Button
              title="Generate now"
              icon="sparkles"
              variant="tonal"
              onPress={handleGenerate}
              loading={generating}
              // Paused while away — the backend answers 409 on vacation, so
              // the button is disabled rather than letting the tap fail
              // (mirrors the web FE).
              disabled={!hasArchiveData || onVacation}
              accessibilityHint={
                onVacation
                  ? "Paused while you're on vacation"
                  : hasArchiveData
                    ? "Generate a fresh AI report"
                    : "No archive data to analyze yet"
              }
              testID="insights-generate"
            />
          }
        />
        {onVacation ? (
          <Text style={styles.pausedText}>Paused while you're on vacation</Text>
        ) : null}
        <Card>
          {report ? (
            <>
              <Text style={styles.metaText}>
                Generated {new Date(insight.generatedAt).toLocaleString()}
              </Text>
              <Text style={styles.summaryText}>{report.summary}</Text>
              <ReportBlock
                title="On track"
                items={report.habitsOnTrack}
                tone="success"
                icon="checkmark-circle-outline"
              />
              <ReportBlock
                title="Slipping"
                items={report.habitsSlipping}
                tone="danger"
                icon="trending-down-outline"
              />
              <ReportBlock
                title="Tasks"
                items={report.taskInsights}
                tone="neutral"
                icon="list-outline"
              />
              <ReportBlock
                title="Procrastination flags"
                items={report.procrastinationFlags}
                tone="danger"
                icon="flag-outline"
              />
              <ReportBlock
                title="Calls to make"
                items={report.callReminders}
                tone="neutral"
                icon="call-outline"
              />
              <ReportBlock
                title="Suggestions"
                items={report.suggestions}
                tone="success"
                icon="bulb-outline"
              />
            </>
          ) : (
            <Text style={styles.emptyText}>
              {onVacation
                ? "Coach reports are paused while you're on vacation — the next one lands after you're back, with a plan for restarting."
                : 'No AI report yet — one is generated automatically each day, or tap "Generate now".'}
            </Text>
          )}
        </Card>
      </View>

      {/* ── Journal: what got done today ── */}
      <JournalBlock
        day={day}
        error={dayError}
        onDismissError={() => setDayError(null)}
        summarizing={summarizing}
        onSummarize={handleSummarize}
      />

      {/* Same words as the web FE's dialog */}
      <ConfirmModal
        visible={confirmingRestart}
        title="Restart and wipe your history?"
        message="Streaks, completion rates, the task archive and coach reports all start over from zero. Your tasks, goals, projects and journal stay as they are."
        icon="refresh"
        confirmLabel="Restart"
        error={restartError}
        onConfirm={handleRestart}
        onCancel={() => setConfirmingRestart(false)}
      />
    </View>
  );
}

/** The phone's IANA time zone, so the server reads "today" the same way. */
export function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
  } catch {
    return "America/New_York";
  }
}

/**
 * Today's done tasks grouped by header/project — each group an underlined
 * "Name:" line, like a heading in the journal — with the AI's plain-language
 * lines once written, or the task names until then. The copy button puts what
 * is shown on the clipboard as plain text.
 */
function JournalBlock({ day, error, onDismissError, summarizing, onSummarize }) {
  const hasTasks = day != null && day.taskCount > 0;
  const summary = day?.summary ?? null;
  // The stored write-up wins; until there is one, the plain task names
  const groups = journalGroups(day);

  // The button shows a tick for a moment after a copy
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleCopy = () => {
    copyText(journalText(groups));
    setCopied(true);
  };

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Journal"
        right={
          hasTasks ? (
            <View style={styles.headerMeta}>
              <CountPill count={day.taskCount} />
              <IconButton
                icon={copied ? "checkmark" : "copy-outline"}
                label={copied ? "Copied" : "Copy journal"}
                variant="tonal"
                onPress={handleCopy}
                testID="insights-journal-copy"
              />
              <Button
                title={summary ? "Refresh" : "Summarize"}
                icon="sparkles"
                variant="tonal"
                onPress={onSummarize}
                loading={summarizing}
                accessibilityHint="Write today's summary in plain language with AI"
                testID="insights-journal-summarize"
              />
            </View>
          ) : null
        }
      />
      {error ? (
        <Banner tone="danger" icon="alert" onDismiss={onDismissError}>
          {`Journal error: ${error}`}
        </Banner>
      ) : null}
      <Card>
        {day == null && !error ? (
          <Text style={styles.emptyText}>Loading today's work…</Text>
        ) : !hasTasks ? (
          day != null ? (
            <Text style={styles.emptyText}>
              Nothing ticked off yet today. Tasks you mark done show up here,
              grouped by project.
            </Text>
          ) : null
        ) : (
          <>
            {summarizing ? (
              <Text style={styles.metaText}>
                Writing today's summary — this can take a minute.
              </Text>
            ) : !summary ? (
              <Text style={styles.metaText}>
                Done today — not summarized yet. Tap "Summarize" to try again.
              </Text>
            ) : day.stale ? (
              <Text style={[styles.metaText, styles.staleText]}>
                You've ticked off more since this was written — tap "Refresh"
                to include it.
              </Text>
            ) : null}
            {groups.map((g) => (
              <View key={g.name} style={styles.journalGroup}>
                <Text style={styles.journalHeading}>
                  <Text style={styles.journalName}>{g.name}</Text>:
                </Text>
                {g.lines.map((line, i) => (
                  <View key={i} style={styles.journalLineRow}>
                    <Text style={styles.journalDash}>–</Text>
                    <Text style={styles.journalLine}>{line}</Text>
                  </View>
                ))}
              </View>
            ))}
            {summary ? (
              <Text style={styles.metaText}>
                Written {new Date(summary.generatedAt).toLocaleString()}
              </Text>
            ) : null}
          </>
        )}
      </Card>
    </View>
  );
}

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sun 1 Nov" from "YYYY-MM-DD", parsed component-wise (no timezone shift). */
export function dotDayLabel(dueDate) {
  const [y, m, d] = dueDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${SHORT_WEEKDAYS[date.getDay()]} ${d} ${SHORT_MONTHS[m - 1]}`;
}

/** What one recent day means — the web FE's dot tooltip wording. */
export function dotStatus(r) {
  if (r.completed) return "done";
  if (r.madeUp) return "made up the next day";
  if (r.vacation) return "on vacation — not counted";
  return "missed";
}

/** One habit: big completion rate, its bar, streak and the recent-days dots. */
function HabitCard({ habit: h }) {
  // The dots are too small to tap one by one, so the row is one control that
  // lists each day's date and status (the web FE shows them as hover titles).
  const [daysOpen, setDaysOpen] = useState(false);
  const daysSpoken = h.recentResults
    .map((r) => `${dotDayLabel(r.dueDate)}: ${dotStatus(r)}`)
    .join(", ");
  return (
    <Card style={styles.habitCard}>
      <View style={styles.habitTitleRow}>
        <Text style={styles.habitTitle} numberOfLines={1}>
          {h.taskName}
        </Text>
        <Text style={styles.habitHeader}>{h.headerName || ""}</Text>
      </View>

      <View style={styles.rateRow}>
        <Text style={styles.bigNumber}>{h.completionRate}%</Text>
        <Text style={styles.rateDetail}>
          {h.completed}/{h.scheduled}
        </Text>
        <Badge
          label={`streak ${h.currentStreak} (best ${h.longestStreak})`}
          icon="flame"
          tone="accent"
          outline
          style={styles.streakBadge}
        />
      </View>
      <ProgressBar
        value={h.completionRate / 100}
        tone="success"
        style={styles.rateBar}
        testID={`habit-rate-${h.taskName}`}
      />

      {/* All-time count, deliberately separate from the windowed
          figures above — it ignores the reporting period entirely. */}
      {h.lifetimeCompleted !== undefined && (
        <Text style={styles.habitLifetime}>
          Done {h.lifetimeCompleted} time
          {h.lifetimeCompleted === 1 ? "" : "s"} all-time
        </Text>
      )}
      {h.pausedDays > 0 && (
        <Text style={styles.habitPaused}>
          {h.pausedDays} vacation day
          {h.pausedDays === 1 ? "" : "s"} excluded
        </Text>
      )}
      <Pressable
        onPress={() => setDaysOpen((o) => !o)}
        disabled={!h.recentResults.length}
        accessibilityRole="button"
        accessibilityLabel={`Recent scheduled days, oldest to newest: ${daysSpoken}`}
        accessibilityState={{ expanded: daysOpen }}
        accessibilityHint={daysOpen ? "Hides the list of days" : "Lists each day and what happened"}
        testID={`habit-days-${h.taskName}`}
        style={styles.dotRow}
      >
        {h.recentResults.map((r) => {
          // Three states, not two: a vacation day the user didn't act
          // on is neither a hit nor a miss. Drawing it as a miss would
          // make the excluded day look like a failure; dropping it
          // would make the streak restart look like a bug.
          // A made-up day was covered the next day — it is kept, so it
          // draws as a hit, never as a miss.
          const kept = r.completed || r.madeUp;
          const paused = !kept && r.vacation;
          return (
            <View
              key={r.dueDate}
              style={[
                styles.dot,
                kept ? styles.dotHit : paused ? styles.dotPaused : styles.dotMiss,
              ]}
            />
          );
        })}
        {h.recentResults.length ? (
          <Ionicons
            name={daysOpen ? "chevron-up" : "chevron-down"}
            size={14}
            color={colors.textTertiary}
            style={styles.dotChevron}
          />
        ) : null}
      </Pressable>
      {daysOpen ? (
        <View style={styles.dayList}>
          {h.recentResults.map((r) => (
            <Text key={r.dueDate} style={styles.dayLine}>
              <Text style={styles.dayDate}>{dotDayLabel(r.dueDate)}</Text>
              {` — ${dotStatus(r)}`}
            </Text>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const STAT_TONES = {
  neutral: colors.text,
  success: colors.successText,
  danger: colors.dangerText,
};

/** Big number on the left, what it counts on the right; optional ratio bar. */
function StatRow({ value, label, tone = "neutral", ratio = null, testID }) {
  return (
    <View style={styles.statRow} testID={testID}>
      <Text style={[styles.statValue, { color: STAT_TONES[tone] }]}>{value}</Text>
      <View style={styles.statBody}>
        <Text style={styles.statLabel}>{label}</Text>
        {ratio !== null ? (
          <ProgressBar
            value={ratio}
            tone="success"
            style={styles.statBar}
            testID={testID ? `${testID}-bar` : undefined}
          />
        ) : null}
      </View>
    </View>
  );
}

const REPORT_TONES = {
  success: { edge: colors.success, fg: colors.successText },
  danger: { edge: colors.danger, fg: colors.dangerText },
  neutral: { edge: colors.borderStrong, fg: colors.textSecondary },
};

function ReportBlock({ title, items, tone, icon }) {
  if (!items || items.length === 0) return null;
  const t = REPORT_TONES[tone] || REPORT_TONES.neutral;
  return (
    <View style={[styles.reportBlock, { borderLeftColor: t.edge }]}>
      <View style={styles.reportTitleRow}>
        <Ionicons name={icon} size={16} color={t.fg} />
        <Text style={[styles.reportTitle, { color: t.fg }]}>{title}</Text>
      </View>
      {items.map((item, i) => (
        <Text key={i} style={styles.listItem}>
          • {item}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: spacing.xxl,
  },
  strong: {
    fontWeight: "700",
  },
  vacationHint: {
    ...type.footnote,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },

  /* Habits */
  habitCard: {
    marginBottom: spacing.md,
  },
  habitTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: spacing.sm,
  },
  habitTitle: {
    ...type.headline,
    flex: 1,
  },
  habitHeader: {
    ...type.caption,
    fontWeight: "400",
  },
  rateRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  bigNumber: {
    ...type.largeTitle,
  },
  rateDetail: {
    ...type.subhead,
    fontWeight: "600",
  },
  streakBadge: {
    alignSelf: "center",
  },
  rateBar: {
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  habitLifetime: {
    ...type.footnote,
    marginBottom: spacing.xxs,
  },
  habitPaused: {
    ...type.footnote,
    fontStyle: "italic",
    marginBottom: spacing.xs,
  },
  dotRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
    minHeight: 44,
  },
  dotChevron: { marginLeft: spacing.xxs },
  dayList: { marginTop: spacing.xxs, gap: 2 },
  dayLine: { ...type.footnote, color: colors.textSecondary },
  dayDate: { fontWeight: "600", color: colors.text },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  dotHit: {
    backgroundColor: colors.success,
  },
  dotMiss: {
    backgroundColor: colors.danger,
    opacity: 0.55,
  },
  /* A vacation day the user didn't act on: neither a hit nor a miss. Hollow so
     it reads as "nothing happened here" rather than a failure — which is
     exactly what it is, and also why the streak restarts after it. */
  dotPaused: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: colors.textTertiary,
    borderStyle: "dashed",
  },

  /* Tasks */
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  statValue: {
    ...type.title,
    minWidth: 56,
  },
  statBody: {
    flex: 1,
  },
  statLabel: {
    ...type.subhead,
  },
  statBar: {
    marginTop: spacing.xs + 2,
  },
  reschedules: {
    marginTop: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  subheading: {
    ...type.overline,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  rescheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  rescheduleName: {
    ...type.callout,
    flex: 1,
  },
  rescheduleMeta: {
    ...type.footnote,
    color: colors.dangerText,
    fontWeight: "600",
  },

  headerMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  periodText: {
    ...type.caption,
    fontWeight: "400",
  },

  /* Coach */
  pausedText: {
    ...type.caption,
    fontWeight: "400",
    marginBottom: spacing.sm,
  },
  metaText: {
    ...type.caption,
    fontWeight: "400",
    marginBottom: spacing.sm,
  },
  summaryText: {
    ...type.callout,
    marginBottom: spacing.md,
  },
  reportBlock: {
    borderLeftWidth: 3,
    paddingLeft: spacing.md,
    marginBottom: spacing.md,
  },
  reportTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
    marginBottom: spacing.xs,
  },
  reportTitle: {
    ...type.subhead,
    fontWeight: "700",
  },
  listItem: {
    ...type.footnote,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  emptyText: {
    ...type.subhead,
    textAlign: "center",
    paddingVertical: spacing.sm,
  },

  /* Journal */
  staleText: {
    color: colors.warningText,
  },
  journalGroup: {
    marginBottom: spacing.md,
  },
  journalHeading: {
    ...type.callout,
    fontWeight: "600",
    color: colors.text,
    marginBottom: spacing.xs,
  },
  journalName: {
    textDecorationLine: "underline",
  },
  journalLineRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  journalDash: {
    ...type.footnote,
    color: colors.textSecondary,
  },
  journalLine: {
    ...type.footnote,
    color: colors.text,
    flex: 1,
  },
});
