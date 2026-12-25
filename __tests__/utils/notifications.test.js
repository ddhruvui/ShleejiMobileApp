// The real module: jest.setup.js mocks it for every other suite
jest.unmock("../../utils/notifications");
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted" })),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve()),
  cancelAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve()),
  scheduleNotificationAsync: jest.fn(() => Promise.resolve()),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
}));
jest.mock("../../utils/reminders", () => ({ buildReminders: jest.fn(() => []) }));

const Notifications = require("expo-notifications");
const { buildReminders } = require("../../utils/reminders");
const { syncDailyReminders } = jest.requireActual("../../utils/notifications");

const AT = new Date(2026, 11, 24, 8, 30);
const reminder = (title) => ({ at: AT, title, body: "Dhun." });
const titles = () =>
  Notifications.scheduleNotificationAsync.mock.calls.map(([n]) => n.content.title);

beforeEach(() => jest.clearAllMocks());

describe("syncDailyReminders", () => {
  it("replaces what was scheduled with what the data calls for", async () => {
    buildReminders.mockReturnValue([reminder("3 small wins today")]);
    await syncDailyReminders({ headers: [] });
    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: { title: "3 small wins today", body: "Dhun." },
      trigger: { type: "date", date: AT, channelId: "task-reminders" },
    });
  });

  it("runs one at a time and skips to the newest data", async () => {
    buildReminders.mockImplementation((data) => [reminder(data.title)]);
    await Promise.all([
      syncDailyReminders({ title: "first" }),
      syncDailyReminders({ title: "second" }),
      syncDailyReminders({ title: "third" }),
    ]);
    expect(titles()).toEqual(["first", "third"]);
    // …and it is ready for the next change
    await syncDailyReminders({ title: "fourth" });
    expect(titles()).toEqual(["first", "third", "fourth"]);
  });

  it("does nothing without permission, and never throws", async () => {
    Notifications.requestPermissionsAsync.mockResolvedValueOnce({ status: "denied" });
    await syncDailyReminders({ headers: [] });
    expect(Notifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();

    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    Notifications.requestPermissionsAsync.mockRejectedValueOnce(new Error("nope"));
    await syncDailyReminders({ headers: [] });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
