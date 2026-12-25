/**
 * Schedules the phone's reminders. What they say and when is `reminders.js`.
 *
 * Content for a scheduled notification is fixed at scheduling time, so we
 * (re)schedule the next few days' reminders every time task data loads or
 * changes — each app open refreshes the content. If the app isn't opened for
 * several days, reminders pause until the next open.
 */

import { Platform } from "react-native";
import Constants from "expo-constants";
import { buildReminders } from "./reminders";

// Notifications are unsupported in Expo Go on Android since SDK 53 — even
// importing the module logs an error there, so it's lazy-loaded and skipped.
// Use a development/EAS build to test reminders on Android.
const isExpoGoAndroid =
  Platform.OS === "android" &&
  Constants.executionEnvironment === "storeClient";

let Notifications = null;
let handlerConfigured = false;

function getNotifications() {
  if (isExpoGoAndroid) return null;
  if (!Notifications) {
    Notifications = require("expo-notifications");
  }
  if (!handlerConfigured) {
    // Show notifications even when the app is foregrounded
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    handlerConfigured = true;
  }
  return Notifications;
}

async function schedule(data) {
  const Notifications = getNotifications();
  if (!Notifications) return; // Expo Go on Android — reminders need a real build

  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("task-reminders", {
        name: "Task reminders",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const { at, title, body } of buildReminders(data)) {
      await Notifications.scheduleNotificationAsync({
        content: { title, body },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: at,
          channelId: "task-reminders",
        },
      });
    }
  } catch (error) {
    console.warn("[Notifications] Failed to sync reminders:", error.message);
  }
}

let latest = null;
let running = null;

/**
 * Replace the scheduled reminders with the ones `data` calls for (see
 * `buildReminders`). Safe to call often; never throws. One run at a time, so
 * two quick ticks can't both schedule; only the newest data waits its turn.
 */
export function syncDailyReminders(data) {
  latest = data;
  running ??= (async () => {
    while (latest) {
      const next = latest;
      latest = null;
      await schedule(next);
    }
    running = null;
  })();
  return running;
}
