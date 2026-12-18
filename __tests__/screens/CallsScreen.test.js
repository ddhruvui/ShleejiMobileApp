import React from "react";
import { ScrollView } from "react-native";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import CallsScreen from "../../screens/CallsScreen";
import * as callsApi from "../../api/calls";

jest.mock("../../api/calls", () => ({
  getAll: jest.fn(),
  create: jest.fn(() => Promise.resolve({})),
  update: jest.fn(() => Promise.resolve({})),
  remove: jest.fn(() => Promise.resolve({})),
}));

const CALLS = [
  { _id: "c1", name: "Grandma", frequency: "biweekly", done: true, priority: 0 },
  { _id: "c2", name: "Alex (college)", frequency: "monthly", done: false, priority: 1 },
  { _id: "c3", name: "Uncle Raj", frequency: "monthly", done: false, priority: 2 },
];

beforeEach(() => {
  jest.clearAllMocks();
  callsApi.getAll.mockResolvedValue(CALLS);
});

describe("CallsScreen", () => {

  // Found on Android: sheets opened from rows sit under this ScrollView in the
  // responder tree, so with the default "never" the first tap on a sheet's
  // Save only closed the keyboard and the press was lost.
  it("lets a sheet's buttons work on the first tap while the keyboard is open", async () => {
    render(<CallsScreen />);
    await screen.findByText("Grandma");
    const lists = screen.UNSAFE_getAllByType(ScrollView).filter((v) => !v.props.horizontal);
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) expect(list.props.keyboardShouldPersistTaps).toBe("handled");
  });
  it("groups people by cycle with progress", async () => {
    render(<CallsScreen />);
    expect(await screen.findByText("Grandma")).toBeTruthy();
    expect(screen.getByText("1 of 3 called")).toBeTruthy();
    expect(screen.getByText("Biweekly")).toBeTruthy();
    expect(screen.getByText("Monthly")).toBeTruthy();
    expect(screen.getByText("0 / 2")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Mark Grandma as not called" })).toBeChecked();
  });

  it("ticks someone off as called", async () => {
    render(<CallsScreen />);
    fireEvent.press(await screen.findByRole("checkbox", { name: "Mark Uncle Raj as called" }));
    await waitFor(() => expect(callsApi.update).toHaveBeenCalledWith("c3", { done: true }));
    expect(callsApi.getAll).toHaveBeenCalledTimes(2); // refetch, no optimistic update
  });

  it("adds a monthly call from the header +", async () => {
    render(<CallsScreen />);
    await screen.findByText("Grandma");
    fireEvent.press(screen.getByLabelText("Add call"));
    fireEvent.changeText(screen.getByLabelText("Person to call"), " Priya ");
    fireEvent.press(screen.getByRole("tab", { name: "Monthly" }));
    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(callsApi.create).toHaveBeenCalledWith({ name: "Priya", frequency: "monthly" }),
    );
  });

  it("words empty sections and the empty list like the web app", async () => {
    callsApi.getAll.mockResolvedValueOnce(CALLS.filter((c) => c.frequency === "monthly"));
    const { unmount } = render(<CallsScreen />);
    expect(await screen.findByText("No biweekly calls.")).toBeTruthy();
    unmount();
    callsApi.getAll.mockResolvedValueOnce([]);
    render(<CallsScreen />);
    expect(await screen.findByText("No calls yet — add one!")).toBeTruthy();
    expect(
      screen.getByText("A call is someone you must ring biweekly (twice a month) or monthly."),
    ).toBeTruthy();
  });

  it("explains the chosen frequency under the picker", async () => {
    render(<CallsScreen />);
    await screen.findByText("Grandma");
    fireEvent.press(screen.getByLabelText("Add call"));
    expect(screen.getByTestId("call-frequency-hint")).toHaveTextContent("Twice a month.");
    fireEvent.press(screen.getByRole("tab", { name: "Monthly" }));
    expect(screen.getByTestId("call-frequency-hint")).toHaveTextContent("Once a month.");
  });

  it("adds from the keyboard's return key", async () => {
    render(<CallsScreen />);
    await screen.findByText("Grandma");
    fireEvent.press(screen.getByLabelText("Add call"));
    fireEvent.changeText(screen.getByLabelText("Person to call"), "Priya");
    fireEvent(screen.getByLabelText("Person to call"), "submitEditing");
    await waitFor(() =>
      expect(callsApi.create).toHaveBeenCalledWith({ name: "Priya", frequency: "biweekly" }),
    );
  });

  it("keeps the sheet and its draft open when a save fails", async () => {
    callsApi.create.mockRejectedValueOnce(new Error("Server down"));
    render(<CallsScreen />);
    await screen.findByText("Grandma");
    fireEvent.press(screen.getByLabelText("Add call"));
    fireEvent.changeText(screen.getByLabelText("Person to call"), "Priya");
    fireEvent.press(screen.getByRole("button", { name: "Add" }));
    // In the sheet and on the screen behind it
    expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
    expect(screen.getByLabelText("Person to call").props.value).toBe("Priya");
  });

  it("deletes through the ⋯ menu and a confirmation", async () => {
    render(<CallsScreen />);
    fireEvent.press(await screen.findByLabelText("More actions for Uncle Raj"));
    fireEvent.press(screen.getByRole("button", { name: "Delete call" }));
    expect(await screen.findByText('Delete call "Uncle Raj"?')).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(callsApi.remove).toHaveBeenCalledWith("c3"));
  });

  it("keeps the delete confirm open, with the error inside it, when the delete fails", async () => {
    callsApi.remove.mockRejectedValueOnce(new Error("Server down"));
    render(<CallsScreen />);
    fireEvent.press(await screen.findByLabelText("More actions for Uncle Raj"));
    fireEvent.press(screen.getByRole("button", { name: "Delete call" }));
    fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
    // Behind the dialog and inside it; the dialog is still up for a retry
    expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
    expect(screen.getByText('Delete call "Uncle Raj"?')).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(callsApi.remove).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('Delete call "Uncle Raj"?')).toBeNull());
  });

  it("edits when the name is tapped", async () => {
    render(<CallsScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Alex (college)" }));
    expect(screen.getByText("Edit call")).toBeTruthy();
    expect(screen.getByLabelText("Person to call").props.value).toBe("Alex (college)");
  });

  it("invites the first call when empty", async () => {
    callsApi.getAll.mockResolvedValue([]);
    render(<CallsScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Add a call" }));
    expect(screen.getByText("Add call")).toBeTruthy();
  });

  it("shows the failure and retries", async () => {
    callsApi.getAll.mockRejectedValueOnce(new Error("Network request failed"));
    render(<CallsScreen />);
    expect(await screen.findByText("Network request failed")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Grandma")).toBeTruthy();
  });
});

describe("CallsScreen — reorder", () => {
  it("puts a grip on every person, moving only within their section", async () => {
    render(<CallsScreen />);
    const actions = async (name) =>
      (await screen.findByLabelText(`Reorder ${name}`)).props.accessibilityActions.map((a) => a.name);
    expect(await actions("Grandma")).toEqual([]); // alone in Biweekly
    expect(await actions("Alex (college)")).toEqual(["moveDown"]);
    expect(await actions("Uncle Raj")).toEqual(["moveUp"]);
  });

  it("saves a move as the priority of the person it lands on, then reloads", async () => {
    render(<CallsScreen />);
    fireEvent(await screen.findByLabelText("Reorder Uncle Raj"), "accessibilityAction", {
      nativeEvent: { actionName: "moveUp" },
    });
    await waitFor(() => expect(callsApi.update).toHaveBeenCalledWith("c3", { priority: 1 }));
    await waitFor(() => expect(callsApi.getAll).toHaveBeenCalledTimes(2));
  });
});
