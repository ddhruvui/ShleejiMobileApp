import React, { useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import RemindersPanel from "../components/RemindersPanel";
import * as remindersApi from "../api/reminders";
import { REMINDER_DEFAULTS } from "../utils/reminders";

jest.mock("../api/reminders", () => ({ get: jest.fn(), update: jest.fn() }));

const evening = () => screen.getByLabelText("Evening reminder");
const seen = jest.fn();
function Panel() {
  const [settings, setSettings] = useState(REMINDER_DEFAULTS);
  return (
    <RemindersPanel
      settings={settings}
      onChange={(next) => {
        seen(next);
        setSettings(next);
      }}
    />
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  remindersApi.get.mockResolvedValue(REMINDER_DEFAULTS);
});

describe("RemindersPanel", () => {
  it("switches one off here and on the web, at once", async () => {
    const off = { ...REMINDER_DEFAULTS, evening: { ...REMINDER_DEFAULTS.evening, on: false } };
    remindersApi.update.mockResolvedValue(off);
    render(<Panel />);
    await waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    fireEvent(evening(), "valueChange", false);
    expect(evening().props.value).toBe(false);
    await waitFor(() =>
      expect(remindersApi.update).toHaveBeenCalledWith({ evening: { on: false } }),
    );
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(off));
  });

  it("goes back to what it was when the save fails", async () => {
    remindersApi.update.mockRejectedValue(new Error("offline"));
    render(<Panel />);
    await waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    fireEvent(evening(), "valueChange", false);
    expect(await screen.findByText("Action failed: offline")).toBeTruthy();
    expect(evening().props.value).toBe(true);
  });
});
