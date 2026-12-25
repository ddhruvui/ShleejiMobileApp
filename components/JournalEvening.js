import React, { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import * as journalApi from "../api/journal";
import { Banner, Card, Choices, TextField } from "./ui";
import { spacing, type, themed } from "../theme";

const CUES = ["After waking", "After breakfast", "After lunch", "After work"];

/** A pause in typing this long saves the line, as on the rest of the page. */
const SAVE_DELAY_MS = 700;

/**
 * The end of the day: what made it work, and what tomorrow starts with. Both
 * are fields of the day's Journal page, saved apart from its lines so neither
 * writes over the other. Tomorrow's first task tops Today in the morning.
 * `choices` are tomorrow's open tasks. Mount it per day (`key={dateKey}`).
 * Mirrors web FE `JournalEvening`.
 */
export default function JournalEvening({ dateKey, isToday, choices, onSaved }) {
  const [saved, setSaved] = useState(null);
  const [worked, setWorked] = useState("");
  const [first, setFirst] = useState(null);
  const [error, setError] = useState(null);
  // The line as last sent, so each version goes out once; null after a failure
  const sentWorked = useRef(null);
  // One save at a time, so a slow one can't land on top of a later one
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    journalApi.get(dateKey).then(
      (page) => {
        if (cancelled) return;
        setSaved(page);
        setWorked(page.worked ?? "");
        sentWorked.current = page.worked ?? "";
        setFirst(page.tomorrow?.name ?? null);
      },
      (err) => {
        if (!cancelled) setError(err.message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [dateKey]);

  const save = (body, leaving = false) => {
    const run = async () => {
      try {
        const page = await journalApi.save(dateKey, body);
        setSaved(page);
        setError(null);
        onSaved?.(page);
      } catch (err) {
        if (body.worked !== undefined) sentWorked.current = null;
        setError(err.message);
      }
    };
    // An app being closed can't wait its turn
    writes.current = leaving ? run() : writes.current.then(run);
  };

  const saveWorked = (leaving = false) => {
    const text = worked.trim();
    if (!saved || text === sentWorked.current) return;
    sentWorked.current = text;
    save({ worked: text }, leaving);
  };

  const latestSave = useRef(saveWorked);
  latestSave.current = saveWorked;

  useEffect(() => {
    const timer = setTimeout(() => latestSave.current(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [worked]);

  // Leaving the page or the app while still typing never blurs the field on Android
  useEffect(() => {
    const leave = () => latestSave.current(true);
    const sub = AppState.addEventListener?.("change", (state) => {
      if (state !== "active") leave();
    });
    return () => {
      sub?.remove?.();
      leave();
    };
  }, []);

  if (!saved) {
    return error ? (
      <Banner tone="danger" icon="alert">{`Couldn't load the end of this day: ${error}`}</Banner>
    ) : null;
  }

  const tomorrow = saved.tomorrow ?? null;
  // The saved one stays on offer even after it left the list
  const names = first && !choices.includes(first) ? [first, ...choices] : choices;
  const toOptions = (list) => list.map((value) => ({ value, label: value }));

  const pickFirst = (name) => {
    if (first === name) {
      setFirst(null);
      if (tomorrow) save({ tomorrow: null });
    } else {
      setFirst(name);
      if (tomorrow) save({ tomorrow: { name, when: tomorrow.when } });
    }
  };

  return (
    <Card style={styles.card} testID="journal-evening">
      {error ? (
        <Banner tone="danger" icon="alert">{`Couldn't save: ${error}`}</Banner>
      ) : null}
      <TextField
        label={`What made ${isToday ? "today" : "this day"} work?`}
        placeholder="One line is plenty"
        value={worked}
        onChangeText={setWorked}
        onBlur={() => saveWorked()}
        maxLength={500}
        multiline
        minHeight={64}
        style={styles.field}
      />
      {isToday && names.length > 0 ? (
        <View style={styles.group}>
          <Text style={type.headline}>Tomorrow starts with</Text>
          <Choices
            label="Tomorrow starts with"
            options={toOptions(names)}
            value={first}
            onPick={pickFirst}
          />
        </View>
      ) : null}
      {isToday && first ? (
        <View style={styles.group}>
          <Text style={type.headline}>When will you do it?</Text>
          <Choices
            label="When will you do it?"
            options={toOptions(CUES)}
            value={tomorrow?.when}
            onPick={(when) => save({ tomorrow: { name: first, when } })}
          />
        </View>
      ) : null}
      {tomorrow ? (
        <Text style={styles.plan} accessibilityLiveRegion="polite">
          <Text style={styles.strong}>
            {tomorrow.when}, {tomorrow.name}.
          </Text>
          {isToday ? " It will be at the top of Today in the morning." : ""}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    gap: spacing.lg,
    marginTop: spacing.lg,
  },
  field: {
    marginBottom: 0,
  },
  group: {
    gap: spacing.sm,
  },
  plan: {
    ...type.subhead,
  },
  strong: {
    fontWeight: "700",
  },
}));
