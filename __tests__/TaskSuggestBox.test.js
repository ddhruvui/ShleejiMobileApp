import React from "react";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import AddTaskModal from "../components/AddTaskModal";
import { apiFetch } from "../api/client";

jest.mock("../api/client", () => ({ apiFetch: jest.fn() }));

const sheet = (props = {}) => (
  <AddTaskModal visible headerName="Home" onConfirm={() => {}} onCancel={() => {}} {...props} />
);
const box = () => screen.getByLabelText("Tell AI what you want to get done");
const suggestButton = () => screen.getByRole("button", { name: "Suggest name and notes" });
const field = (label) => screen.getByLabelText(label).props.value;

beforeEach(() => apiFetch.mockReset());

// Mirrors the web FE's AddTaskModal.test.tsx
describe("AddTaskModal AI box", () => {
  it("fills the name and notes, and adds them like typed ones", async () => {
    apiFetch.mockResolvedValue({ name: "Call the plumber", notes: "About the tap\nAsk the price" });
    const onConfirm = jest.fn();
    render(sheet({ onConfirm }));
    expect(suggestButton()).toBeDisabled();

    fireEvent.changeText(box(), " call plumber re tap ");
    fireEvent.press(suggestButton());
    await waitFor(() => expect(field("Task name")).toBe("Call the plumber"));
    expect(field("Notes")).toBe("About the tap\nAsk the price");

    const [path, options] = apiFetch.mock.calls[0];
    expect(path).toBe("/tasks/suggest");
    expect(JSON.parse(options.body)).toEqual({
      text: "call plumber re tap",
      headerName: "Home",
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });

    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));
    expect(onConfirm).toHaveBeenCalledWith({
      name: "Call the plumber",
      notes: "About the tap\nAsk the price",
      ecd: null,
    });
  });

  it("Undo brings back what was typed, until a filled field is edited", async () => {
    apiFetch.mockResolvedValue({ name: "Call the plumber", notes: "" });
    render(sheet({ initial: { name: "Old name", notes: "Old notes", ecd: null } }));
    fireEvent.changeText(box(), "call plumber");
    fireEvent.press(suggestButton());
    fireEvent.press(await screen.findByRole("button", { name: "Undo" }));
    expect(field("Task name")).toBe("Old name");
    expect(field("Notes")).toBe("Old notes");

    fireEvent.press(suggestButton());
    await screen.findByRole("button", { name: "Undo" });
    fireEvent.changeText(screen.getByLabelText("Task name"), "Call the plumber today");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("shows a failure in the box and leaves the form alone", async () => {
    apiFetch.mockRejectedValue(new Error("The AI model is busy right now."));
    render(sheet());
    fireEvent.changeText(screen.getByLabelText("Task name"), "My task");
    fireEvent.changeText(box(), "call plumber");
    fireEvent.press(suggestButton());
    expect(await screen.findByText(/The AI model is busy right now\./)).toBeTruthy();
    expect(field("Task name")).toBe("My task");
  });

  it("drops an answer that arrives after the sheet was closed and opened again", async () => {
    let answer;
    apiFetch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(sheet());
    fireEvent.changeText(box(), "call plumber");
    fireEvent.press(suggestButton());
    screen.rerender(sheet({ visible: false }));
    screen.rerender(sheet({ headerName: "Work" }));
    await act(async () => answer({ name: "Call the plumber", notes: "Late" }));
    expect(field("Task name")).toBe("");
    expect(field("Notes")).toBe("");
    expect(box().props.value).toBe("");
  });
});
