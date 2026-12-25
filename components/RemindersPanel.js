import React, { useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import * as remindersApi from "../api/reminders";
import { TimeField } from "./DateField";
import { Banner, Card, ListRow, Note } from "./ui";
import { cacheReminderSettings } from "../utils/reminders";
import { colors, spacing, type, themed } from "../theme";

const REMINDERS = [
  {
    key: "morning",
    name: "Morning",
    text: "“5 small wins today.” Names what you picked last night to start with.",
  },
  {
    key: "afternoon",
    name: "Afternoon",
    text: "“2 left, and the sun is up.” Quiet when everything is done.",
  },
  {
    key: "evening",
    name: "Evening",
    text: "“One page keeps your 12-day streak.” Only when a streak is still open.",
  },
];

/**
 * When the phone reminds the user (mirrors web FE `RemindersPanel`). The
 * switches and times are shared by both apps; `onChange(settings)` lets the
 * phone schedule by them right away, and a copy is kept for offline starts.
 */
export default function RemindersPanel({ settings, onChange }) {
  const [error, setError] = useState(null);

  useEffect(() => {
    remindersApi.get().then(
      (fresh) => {
        cacheReminderSettings(fresh);
        onChange(fresh);
      },
      (err) => setError(err.message),
    );
    // Once per visit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = async (key, value) => {
    const before = settings;
    onChange({ ...settings, [key]: { ...settings[key], ...value } });
    try {
      const saved = await remindersApi.update({ [key]: value });
      cacheReminderSettings(saved);
      onChange(saved);
      setError(null);
    } catch (err) {
      onChange(before);
      setError(err.message);
    }
  };

  return (
    <View>
      <Text style={styles.lead}>
        These arrive on your phone. Each one says what you would gain, and goes
        quiet once there is nothing left to do.
      </Text>
      {error ? (
        <Banner tone="danger" icon="alert" onDismiss={() => setError(null)}>
          {`Action failed: ${error}`}
        </Banner>
      ) : null}
      <Card padded={false}>
        {REMINDERS.map(({ key, name, text }, i) => (
          <ListRow
            key={key}
            first={i === 0}
            name={name}
            detail={text}
            right={
              <Switch
                value={settings[key].on}
                onValueChange={(on) => change(key, { on })}
                accessibilityLabel={`${name} reminder`}
                trackColor={{ false: colors.borderStrong, true: colors.primary }}
                thumbColor={colors.white}
              />
            }
          >
            <View style={styles.time}>
              <TimeField
                label={`${name} reminder time`}
                value={settings[key].time}
                disabled={!settings[key].on}
                onChange={(time) => change(key, { time })}
              />
            </View>
          </ListRow>
        ))}
      </Card>
      <Note>Reminders stop by themselves while you are away.</Note>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  lead: {
    ...type.body,
    marginBottom: spacing.lg,
    marginHorizontal: spacing.xs,
  },
  time: {
    alignSelf: "flex-start",
    marginTop: spacing.sm,
  },
}));
