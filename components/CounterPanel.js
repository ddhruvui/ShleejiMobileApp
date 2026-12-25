import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as countsApi from "../api/counts";
import ConfirmModal from "./ConfirmModal";
import CountForm from "./CountForm";
import { Banner, Block, Button, Card, Choices, EmptyState, IconButton, ListRow, Note } from "./ui";
import {
  BEADS_PER_MALA,
  COUNT_MINUTES,
  averageLine,
  countsFor,
  formatNumber,
  malaParts,
  malaText,
  plotRange,
  summarizeCounts,
  totalOn,
} from "../utils/counts";
import { longDate } from "../utils/planner";
import { colors, spacing, type, themed } from "../theme";

/** Rows shown before "Show all" */
const RECENT = 8;
const DOT = 10;

/** The tap counter this page replaced kept its running total on the phone. */
const OLD_KEYS = ["clickCount", "madaCount"];

/** A day's total in malas; a ten-minute average stays one whole number. */
const countLabel = (c) => (c.minutes === null ? malaText(c.count) : formatNumber(c.count));

/** Malas large, the count left over under them. */
function MalaTotal({ label, total, style }) {
  const [first, rest] = malaParts(total);
  return (
    <View style={[styles.total, style]}>
      <Text style={type.footnote}>{label}</Text>
      <Text style={styles.totalValue}>{first}</Text>
      {rest ? <Text style={type.subhead}>{rest}</Text> : null}
    </View>
  );
}

async function loadOldTotal() {
  const [[, clicks], [, malas]] = await AsyncStorage.multiGet(OLD_KEYS);
  return (Number(malas) || 0) * BEADS_PER_MALA + (Number(clicks) || 0);
}

/**
 * Counter: write down what another program counted (mirrors web FE
 * `CounterPanel`). The day's total and the ten-minute average are two separate
 * numbers; only the second makes the overall average, so a long day never
 * changes it. A fresh start touches neither.
 *
 * A total left by the old tap counter is offered once, and only leaves the
 * phone's storage after it was saved or the user said to drop it.
 */
export default function CounterPanel({ counts, habits, today, onSave, onCountsChanged }) {
  const [deleting, setDeleting] = useState(null);
  const [all, setAll] = useState(false);
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState(null);
  const [oldTotal, setOldTotal] = useState(0);
  const [dropping, setDropping] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadOldTotal().then(setOldTotal, () => {});
  }, []);

  const names = [
    ...new Set([...habits, ...counts.map((c) => c.habitName).filter(Boolean)]),
  ];
  const habit = picked ?? names[0];

  const forgetOldTotal = async () => {
    await AsyncStorage.multiRemove(OLD_KEYS);
    setOldTotal(0);
    setDropping(false);
  };

  const keepOldTotal = async () => {
    setSaving(true);
    try {
      // Added to what the day already has, so neither number is lost
      const before = totalOn(counts, habit, today);
      if (before) await countsApi.update(before._id, { count: before.count + oldTotal });
      else {
        await countsApi.create({ date: today, habitName: habit, count: oldTotal, minutes: null });
      }
      await forgetOldTotal();
      onCountsChanged(await countsApi.getAll());
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await countsApi.remove(deleting._id);
      onCountsChanged(counts.filter((c) => c._id !== deleting._id));
      setError(null);
      setDeleting(null);
    } catch (err) {
      setError(err.message);
      setDeleting((d) => (d ? { ...d, error: err.message } : d));
    }
  };

  const oldCard =
    oldTotal > 0 ? (
      <Card style={styles.old} testID="old-count">
        <Text style={type.headline}>
          {`${formatNumber(oldTotal)} from the old tap counter`}
        </Text>
        <Text style={type.subhead}>
          {habit
            ? `It is still on this phone. Save it to ${habit} so it counts in your total.`
            : "It is still on this phone. Add a habit to count, and you can save it there."}
        </Text>
        <View style={styles.oldActions}>
          {habit ? (
            <Button title="Add to today's total" loading={saving} onPress={keepOldTotal} />
          ) : null}
          <Button title="Don't keep it" variant="ghost" onPress={() => setDropping(true)} />
        </View>
      </Card>
    ) : null;

  const dropConfirm = (
    <ConfirmModal
      visible={dropping}
      message={`Remove the old count of ${formatNumber(oldTotal)} from this phone?`}
      onConfirm={forgetOldTotal}
      onCancel={() => setDropping(false)}
    />
  );

  if (!habit) {
    return (
      <View>
        {oldCard}
        <EmptyState
          compact
          icon="calculator-outline"
          title="Nothing to count yet."
          message="Add a habit with “Dhun” in its name to a goal, and its counts live here."
        />
        {dropConfirm}
      </View>
    );
  }

  const tens = countsFor(counts, habit);
  const totals = countsFor(counts, habit, null);
  const summary = summarizeCounts(tens);
  const range = summary && plotRange(summary);
  const place = (value) => ((value - range.from) / (range.to - range.from)) * 100;
  const month = today.slice(0, 7);
  const sum = (list) => list.reduce((a, c) => a + c.count, 0);
  const history = [...tens, ...totals].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <View>
      {error ? (
        <Banner tone="danger" icon="alert" onDismiss={() => setError(null)}>
          {`Action failed: ${error}`}
        </Banner>
      ) : null}
      {oldCard}
      {names.length > 1 ? (
        <Choices
          label="Habit to count"
          options={names.map((name) => ({ value: name, label: name }))}
          value={habit}
          onPick={setPicked}
          style={styles.habits}
        />
      ) : null}

      <Block title="Add a count">
        <Card>
          <CountForm
            key={habit}
            habitName={habit}
            counts={counts}
            today={today}
            pickDay
            onSave={onSave}
          />
        </Card>
      </Block>

      <Block title={`Your ${COUNT_MINUTES}-minute average`}>
        {summary ? (
          <>
            <Text style={styles.average}>{`About ${formatNumber(summary.average)}`}</Text>
            <Note>
              {`${averageLine(summary)} Lowest ${formatNumber(summary.lowest)}, highest ${formatNumber(summary.highest)}. Days you don't count never pull it down.`}
            </Note>
            <View
              style={styles.plot}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Each count, from ${formatNumber(summary.lowest)} to ${formatNumber(summary.highest)}, around an average of ${formatNumber(summary.average)}`}
            >
              <View style={[styles.plotLine, { left: `${place(summary.average)}%` }]} />
              {tens.map((c, i) => (
                <View
                  key={c._id}
                  // Close counts sit at different heights so each shows
                  style={[
                    styles.dot,
                    { left: `${place(c.count)}%`, bottom: 8 + (i % 4) * 13 },
                  ]}
                />
              ))}
            </View>
            <View style={styles.axis} importantForAccessibility="no-hide-descendants">
              <Text style={type.footnote}>{formatNumber(range.from)}</Text>
              <Text style={type.footnote}>{formatNumber(range.to)}</Text>
            </View>
          </>
        ) : (
          <Note>{`Add a ${COUNT_MINUTES}-minute average and it starts here.`}</Note>
        )}
      </Block>

      <Block title="Total count">
        {totals.length === 0 ? (
          <Note>No totals yet. Add one when you have it.</Note>
        ) : (
          <Card padded={false} style={styles.totals}>
            <MalaTotal
              label="This month"
              total={sum(totals.filter((c) => c.date.startsWith(month)))}
            />
            <MalaTotal label="All time" total={sum(totals)} style={styles.totalDivider} />
          </Card>
        )}
      </Block>

      {history.length > 0 ? (
        <Block title="Every count, kept">
          <Card padded={false}>
            {(all ? history : history.slice(0, RECENT)).map((c, i) => (
              <ListRow
                key={c._id}
                first={i === 0}
                name={countLabel(c)}
                detail={`${c.minutes === null ? "Total" : `${c.minutes}-minute average`}, ${longDate(c.date)}`}
                right={
                  <IconButton
                    icon="trash-outline"
                    label={`Delete ${countLabel(c)} from ${longDate(c.date)}`}
                    onPress={() => setDeleting(c)}
                  />
                }
              />
            ))}
          </Card>
          {history.length > RECENT ? (
            <Button
              title={all ? "Show fewer" : `Show all ${history.length}`}
              variant="ghost"
              onPress={() => setAll((v) => !v)}
            />
          ) : null}
        </Block>
      ) : null}

      <ConfirmModal
        visible={!!deleting}
        message={
          deleting
            ? `Delete the count of ${countLabel(deleting)} from ${longDate(deleting.date)}?`
            : ""
        }
        error={deleting?.error}
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
      {dropConfirm}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  old: {
    gap: spacing.sm,
    marginBottom: spacing.xl,
    backgroundColor: colors.accentSoft,
  },
  oldActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  habits: {
    marginBottom: spacing.xl,
  },
  average: {
    ...type.hand,
    fontSize: 42,
    lineHeight: 54,
    marginHorizontal: spacing.xs,
  },
  plot: {
    height: 64,
    marginTop: spacing.lg,
    marginHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderStrong,
  },
  plotLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: colors.accent,
  },
  dot: {
    position: "absolute",
    width: DOT,
    height: DOT,
    marginLeft: -DOT / 2,
    borderRadius: DOT / 2,
    backgroundColor: colors.primaryText,
  },
  axis: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.xs,
  },
  totals: {
    flexDirection: "row",
  },
  total: {
    flex: 1,
    padding: spacing.lg,
  },
  totalDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.divider,
  },
  totalValue: {
    ...type.title,
    fontVariant: ["tabular-nums"],
  },
}));
