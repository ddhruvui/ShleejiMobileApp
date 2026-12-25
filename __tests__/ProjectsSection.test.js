import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import ProjectsSection from "../components/ProjectsSection";
import * as projectsApi from "../api/projects";
import * as headersApi from "../api/headers";
import * as tasksApi from "../api/tasks";
import { dateShortcuts } from "../components/EcdPicker";
import { todayDateKey } from "../utils/ecd";

/* No test ever reaches the real (production) backend. */
jest.mock("../api/projects", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));
jest.mock("../api/headers", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));
jest.mock("../api/tasks", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));

const FUTURE = "2099-03-01";
const FUTURE_LATER = "2099-04-15";

/**
 * Fresh fixtures per call. The task order is the server's: dated undone,
 * then undated undone, then done.
 */
function stockProject() {
  return {
    _id: "p1",
    name: "Automated Stock Market",
    priority: 0,
    tasks: [
      {
        name: "Get EODHD data",
        notes: "",
        date: FUTURE,
        done: false,
        todoTaskId: "t1",
      },
      {
        name: "Build the backtester",
        notes: "use vectorbt",
        date: FUTURE_LATER,
        done: false,
        todoTaskId: "t2",
      },
      {
        name: "Pick a broker",
        notes: "",
        date: null,
        done: false,
        todoTaskId: null,
      },
      {
        name: "Sketch the idea",
        notes: "",
        date: null,
        done: true,
        todoTaskId: null,
      },
    ],
  };
}

function pianoProject() {
  return { _id: "p2", name: "Learn Piano", priority: 1, tasks: [] };
}

async function renderSection(props = {}) {
  const onTasksChanged = jest.fn();
  render(
    <ProjectsSection
      onTasksChanged={onTasksChanged}
      onProjectTicked={jest.fn()}
      onShelve={jest.fn()}
      {...props}
    />,
  );
  await screen.findByText("Automated Stock Market");
  return { onTasksChanged };
}

async function openMenu(label) {
  fireEvent.press(screen.getByLabelText(`More actions for ${label}`));
  await screen.findByRole("button", { name: "Cancel" });
}

function closeMenu() {
  fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
}

beforeEach(() => {
  jest.clearAllMocks();
  projectsApi.getAll.mockImplementation(() =>
    Promise.resolve([stockProject(), pianoProject()]),
  );
  projectsApi.create.mockResolvedValue({});
  projectsApi.update.mockResolvedValue({});
  projectsApi.remove.mockResolvedValue({});
  headersApi.getAll.mockResolvedValue([]);
  headersApi.create.mockResolvedValue({ _id: "h1" });
  tasksApi.getAll.mockResolvedValue([]);
  tasksApi.create.mockResolvedValue({ _id: "todo-new" });
  tasksApi.update.mockResolvedValue({});
  tasksApi.remove.mockResolvedValue({});
});

describe("ProjectsSection rendering", () => {
  it("renders every project from the API with its tasks and progress", async () => {
    await renderSection();

    expect(projectsApi.getAll).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Learn Piano")).toBeTruthy();
    // Full project name, done/total meta line and a progress bar
    expect(screen.getByText("1/4 done")).toBeTruthy();
    expect(
      screen.getByTestId("project-progress-p1").props.accessibilityValue.now,
    ).toBe(25);
    expect(screen.queryByTestId("project-progress-p2")).toBeNull();
    // Task rows: dated name carries a "(M/D)" suffix, undated shows no date
    expect(screen.getByText("Get EODHD data (3/1/99)")).toBeTruthy();
    expect(screen.queryByText("No date")).toBeNull();
    expect(screen.getByText("use vectorbt")).toBeTruthy();
    // Done task is checked
    expect(
      screen.getByRole("checkbox", { name: 'Mark "Sketch the idea" as not done' }),
    ).toBeChecked();
    // A project with no tasks keeps its hint
    expect(
      screen.getByText(
        "No tasks yet — add the steps that get this project done.",
      ),
    ).toBeTruthy();
    // Icon-only controls carry accessible names
    expect(
      screen.getByLabelText("Add task to Automated Stock Market"),
    ).toBeTruthy();
    expect(screen.getByLabelText("More actions for Learn Piano")).toBeTruthy();
  });

  it("tones the date badge: Today in brand, overdue-and-undone in red", async () => {
    projectsApi.getAll.mockResolvedValue([
      {
        _id: "p1",
        name: "Automated Stock Market",
        priority: 0,
        tasks: [
          { name: "Due now", date: todayDateKey(), done: false },
          { name: "Late", date: "2001-02-03", done: false },
          { name: "Late but done", date: "2001-02-04", done: true },
        ],
      },
    ]);
    await renderSection();
    expect(screen.getByText("Today")).toBeTruthy();
    expect(screen.getByText("Overdue")).toBeTruthy();
    expect(screen.getByText("Late (2/3/01)")).toBeTruthy();
    // Done tasks are never overdue
    expect(screen.getByText("Late but done (2/4/01)")).toBeTruthy();
  });

  it("shows the compact empty state with the original guidance", async () => {
    projectsApi.getAll.mockResolvedValue([]);
    render(<ProjectsSection onTasksChanged={jest.fn()} />);
    expect(await screen.findByText("No projects yet — add one!")).toBeTruthy();
    expect(
      screen.getByText(/A long term project \(e\.g\. "Automated Stock Market"\)/),
    ).toBeTruthy();
  });
});

describe("a project's steps", () => {
  const MANY = {
    _id: "p9",
    name: "Kitchen shelves",
    priority: 9,
    tasks: ["One", "Two", "Three", "Four", "Five"].map((name, i) => ({
      name,
      done: i === 4,
      date: null,
      notes: "",
      todoTaskId: null,
    })),
  };
  const useOnly = (project) => projectsApi.getAll.mockResolvedValue([project]);

  it("shows only the next step of a long project until asked for all", async () => {
    useOnly(MANY);
    render(<ProjectsSection onTasksChanged={jest.fn()} />);
    await screen.findByText("Kitchen shelves");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: 'Mark "One" as done' })).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Show all 5 steps" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
    fireEvent.press(screen.getByRole("button", { name: "Show only the next step" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });

  it("tells the shell about a tick, with the project as saved", async () => {
    useOnly(MANY);
    const saved = { ...MANY, tasks: MANY.tasks.map((t) => ({ ...t, done: true })) };
    projectsApi.update.mockResolvedValue(saved);
    const onProjectTicked = jest.fn();
    render(<ProjectsSection onTasksChanged={jest.fn()} onProjectTicked={onProjectTicked} />);
    fireEvent.press(await screen.findByRole("checkbox", { name: 'Mark "One" as done' }));
    await waitFor(() => expect(onProjectTicked).toHaveBeenCalledWith(saved));
  });

  it("offers the shelf when every step is done, and hides shelved projects", async () => {
    const done = { ...MANY, tasks: MANY.tasks.map((t) => ({ ...t, done: true })) };
    projectsApi.getAll.mockResolvedValue([
      done,
      { ...MANY, _id: "p8", name: "Old project", finishedAt: "2026-11-01T00:00:00Z" },
    ]);
    const onShelve = jest.fn();
    render(<ProjectsSection onTasksChanged={jest.fn()} onShelve={onShelve} />);
    expect(await screen.findByText("Every step is done.")).toBeTruthy();
    expect(screen.queryByText("Old project")).toBeNull();
    // A long one folds, so the offer isn't below every finished step
    expect(screen.queryByText(done.tasks[0].name)).toBeNull();
    fireEvent.press(
      screen.getByRole("button", { name: `Show all ${done.tasks.length} steps` }),
    );
    expect(screen.getByText(done.tasks[0].name)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Hide the steps" }));
    fireEvent.press(screen.getByRole("button", { name: "Put it on the shelf" }));
    expect(onShelve).toHaveBeenCalledWith(expect.objectContaining({ _id: "p9" }));
  });
});

describe("adding a project with its Add button", () => {
  it("opens the sheet, submits the trimmed name and reloads", async () => {
    await renderSection();
    projectsApi.getAll.mockImplementation(() =>
      Promise.resolve([
        stockProject(),
        pianoProject(),
        { _id: "p3", name: "Write a novel", priority: 2, tasks: [] },
      ]),
    );

    fireEvent.press(screen.getByRole("button", { name: "Add project" }));
    expect(screen.getByText("Add project")).toBeTruthy();
    const add = screen.getByRole("button", { name: "Add" });
    expect(add).toBeDisabled();

    fireEvent.changeText(screen.getByLabelText("Project name"), "  Write a novel  ");
    fireEvent.press(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(projectsApi.create).toHaveBeenCalledWith({ name: "Write a novel" }),
    );
    expect(await screen.findByText("Write a novel")).toBeTruthy();
    expect(projectsApi.getAll).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByLabelText("Project name")).toBeNull());
  });

  it("keeps the sheet open and shows a dismissible banner when the save fails", async () => {
    await renderSection();
    projectsApi.create.mockRejectedValueOnce(new Error("Network down"));

    fireEvent.press(screen.getByRole("button", { name: "Add project" }));
    fireEvent.changeText(screen.getByLabelText("Project name"), "Write a novel");
    fireEvent.press(screen.getByRole("button", { name: "Add" }));

    // On the panel behind the sheet, and inside the still-open sheet
    expect(await screen.findAllByText("Action failed: Network down")).toHaveLength(2);
    expect(screen.getByLabelText("Project name").props.value).toBe("Write a novel");

    fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.getAllByText("Action failed: Network down")).toHaveLength(1);
    fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Action failed: Network down")).toBeNull();
  });
});

describe("project ⋯ menu", () => {
  it("moves projects by their grip — no Move up/down in the project's ⋯ menu", async () => {
    await renderSection();
    const actions = (name) =>
      screen.getByLabelText(`Reorder project ${name}`).props.accessibilityActions.map((a) => a.name);
    expect(actions("Automated Stock Market")).toEqual(["moveDown"]);
    expect(actions("Learn Piano")).toEqual(["moveUp"]);

    await openMenu("Automated Stock Market");
    expect(screen.getByRole("button", { name: "Rename project" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
    closeMenu();
  });

  it("deletes a project after the sheet closes and the dialog confirms", async () => {
    const { onTasksChanged } = await renderSection();

    await openMenu("Learn Piano");
    fireEvent.press(screen.getByRole("button", { name: "Delete project" }));

    // The action runs after the sheet has closed
    expect(
      await screen.findByText(
        'Delete project "Learn Piano"? Tasks already added to the todo stay.',
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(projectsApi.remove).toHaveBeenCalledWith("p2"));
    await waitFor(() => expect(onTasksChanged).toHaveBeenCalledTimes(1));
    expect(projectsApi.getAll).toHaveBeenCalledTimes(2);
  });

  it("moves a project with a priority write, then reloads the todo", async () => {
    const { onTasksChanged } = await renderSection();

    fireEvent(screen.getByLabelText("Reorder project Automated Stock Market"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });

    await waitFor(() =>
      expect(projectsApi.update).toHaveBeenCalledWith("p1", { priority: 1 }),
    );
    await waitFor(() => expect(onTasksChanged).toHaveBeenCalled());
  });

  it("keeps the error banner after a failed move (the reload must not clear it)", async () => {
    await renderSection();
    projectsApi.update.mockRejectedValueOnce(new Error("Server down"));
    const loads = projectsApi.getAll.mock.calls.length;

    fireEvent(screen.getByLabelText("Reorder project Automated Stock Market"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });

    expect(await screen.findByText("Action failed: Server down")).toBeTruthy();
    await waitFor(() => expect(projectsApi.getAll.mock.calls.length).toBe(loads + 1));
    expect(screen.getByText("Action failed: Server down")).toBeTruthy();
  });
});

describe("project task rows", () => {
  it("moves tasks by their grip — no Move up/down in a task's ⋯ menu", async () => {
    await renderSection();
    await openMenu("Get EODHD data");
    expect(screen.getByRole("button", { name: "Edit task" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move up" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
    closeMenu();
  });

  it("never offers a grip move across the dated/undated or done barrier", async () => {
    await renderSection();
    const actions = (name) =>
      screen.getByLabelText(`Reorder task ${name}`).props.accessibilityActions.map((a) => a.name);

    // Dated undone: they move only between themselves
    expect(actions("Get EODHD data")).toEqual(["moveDown"]);
    expect(actions("Build the backtester")).toEqual(["moveUp"]);
    // The only undated undone task: dated above, done below
    expect(actions("Pick a broker")).toEqual([]);
    // The only done task
    expect(actions("Sketch the idea")).toEqual([]);
  });

  it("moves within a group and mirrors the order into the todo", async () => {
    const { onTasksChanged } = await renderSection();
    headersApi.getAll.mockResolvedValue([
      { _id: "h1", name: "Automated Stock Market", projectId: "p1" },
    ]);
    tasksApi.getAll.mockResolvedValue([
      { _id: "t1", priority: 0 },
      { _id: "t2", priority: 1 },
    ]);

    fireEvent(screen.getByLabelText("Reorder task Get EODHD data"), "accessibilityAction", {
      nativeEvent: { actionName: "moveDown" },
    });

    await waitFor(() =>
      expect(tasksApi.update).toHaveBeenCalledWith("t1", { priority: 1 }),
    );
    const [first, second, ...rest] = stockProject().tasks;
    expect(projectsApi.update).toHaveBeenCalledWith("p1", {
      tasks: [second, first, ...rest],
    });
    expect(tasksApi.getAll).toHaveBeenCalledWith("h1");
    // Sequential: project write, header lookup, todo read, todo write
    expect(projectsApi.update.mock.invocationCallOrder[0]).toBeLessThan(
      headersApi.getAll.mock.invocationCallOrder[0],
    );
    expect(headersApi.getAll.mock.invocationCallOrder[0]).toBeLessThan(
      tasksApi.getAll.mock.invocationCallOrder[0],
    );
    expect(tasksApi.getAll.mock.invocationCallOrder[0]).toBeLessThan(
      tasksApi.update.mock.invocationCallOrder[0],
    );
    expect(onTasksChanged).toHaveBeenCalledTimes(1);
  });

  it("adds a dated task: header via POST /headers, then the todo task, then the project", async () => {
    const { onTasksChanged } = await renderSection();
    const tomorrow = dateShortcuts()[1].value;

    fireEvent.press(screen.getByLabelText("Add task to Automated Stock Market"));
    expect(screen.getByText("in Automated Stock Market")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Task name"), "  Paper trade  ");
    fireEvent.press(screen.getByRole("button", { name: "Date" }));
    fireEvent.press(screen.getByRole("button", { name: "Tomorrow" }));
    expect(screen.getByRole("button", { name: "Tomorrow" })).toBeSelected();
    expect(
      screen.getByText('Will appear in the todo under "Automated Stock Market"'),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));

    await waitFor(() => expect(projectsApi.update).toHaveBeenCalled());
    expect(headersApi.create).toHaveBeenCalledWith({
      name: "Automated Stock Market",
      projectId: "p1",
    });
    expect(tasksApi.create).toHaveBeenCalledWith({
      name: "Paper trade",
      headerId: "h1",
      notes: "",
      ecd: { type: "date", value: tomorrow },
    });
    expect(projectsApi.update).toHaveBeenCalledWith("p1", {
      tasks: [
        ...stockProject().tasks,
        {
          name: "Paper trade",
          notes: "",
          date: tomorrow,
          done: false,
          todoTaskId: "todo-new",
        },
      ],
    });
    expect(headersApi.create.mock.invocationCallOrder[0]).toBeLessThan(
      tasksApi.create.mock.invocationCallOrder[0],
    );
    expect(tasksApi.create.mock.invocationCallOrder[0]).toBeLessThan(
      projectsApi.update.mock.invocationCallOrder[0],
    );
    await waitFor(() => expect(onTasksChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByLabelText("Task name")).toBeNull());
  });

  it("opens the edit sheet prefilled when the row is tapped", async () => {
    await renderSection();

    fireEvent.press(screen.getByText(/^Build the backtester/));

    expect(screen.getByText("Edit task")).toBeTruthy();
    expect(screen.getByLabelText("Task name").props.value).toBe(
      "Build the backtester",
    );
    expect(screen.getByLabelText("Notes").props.value).toBe("use vectorbt");
    expect(screen.getByRole("button", { name: "Date" })).toBeSelected();
    expect(screen.getByText("Wed, 15 April 2099")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("toggles done through the linked todo task first", async () => {
    const { onTasksChanged } = await renderSection();

    fireEvent.press(
      screen.getByRole("checkbox", { name: 'Mark "Get EODHD data" as done' }),
    );

    await waitFor(() => expect(projectsApi.update).toHaveBeenCalled());
    expect(tasksApi.update).toHaveBeenCalledWith("t1", { done: true });
    expect(tasksApi.update.mock.invocationCallOrder[0]).toBeLessThan(
      projectsApi.update.mock.invocationCallOrder[0],
    );
    await waitFor(() => expect(onTasksChanged).toHaveBeenCalledTimes(1));
  });

  it("deletes a task from its menu, removing the todo entry with a reason", async () => {
    const { onTasksChanged } = await renderSection();

    await openMenu("Get EODHD data");
    fireEvent.press(screen.getByRole("button", { name: "Delete task" }));

    expect(
      await screen.findByText(
        'Delete task "Get EODHD data" from "Automated Stock Market"? Its todo entry is removed too.',
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(tasksApi.remove).toHaveBeenCalledWith(
        "t1",
        "Removed from long term project",
      ),
    );
    await waitFor(() =>
      expect(projectsApi.update).toHaveBeenCalledWith("p1", {
        tasks: stockProject().tasks.slice(1),
      }),
    );
    await waitFor(() => expect(onTasksChanged).toHaveBeenCalledTimes(1));
  });
});

describe("ProjectsSection — collapse", () => {
  it("starts open and collapses a project to a preview of its open tasks", async () => {
    await renderSection();
    expect(screen.getByText("Pick a broker")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("Collapse Automated Stock Market"));
    expect(
      screen.getByLabelText("Expand Automated Stock Market").props.accessibilityState,
    ).toEqual({ expanded: false });
    expect(screen.queryByText("Pick a broker")).toBeNull();
    expect(screen.queryByText("Sketch the idea")).toBeNull();
    expect(
      screen.getByText("Get EODHD data · Build the backtester · Pick a broker"),
    ).toBeTruthy();
    // Progress stays on the header; other projects stay open
    expect(screen.getByText("1/4 done")).toBeTruthy();
    expect(screen.getByLabelText("Collapse Learn Piano")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("Expand Automated Stock Market"));
    expect(screen.getByText("Pick a broker")).toBeTruthy();
  });
});

describe("project task copy", () => {
  it("opens Add task prefilled from the copied task and adds a new task", async () => {
    await renderSection();
    await openMenu("Build the backtester");
    fireEvent.press(screen.getByRole("button", { name: "Copy task" }));

    // The add sheet opens (after the menu closes) with the task's values
    const nameField = await screen.findByLabelText("Task name");
    expect(nameField.props.value).toBe("Build the backtester");
    expect(screen.getByLabelText("Notes").props.value).toBe("use vectorbt");
    expect(screen.getByRole("button", { name: "Add task" })).toBeTruthy();

    fireEvent.changeText(nameField, "Build the paper trader");
    fireEvent.press(screen.getByRole("button", { name: "Add task" }));

    await waitFor(() => expect(projectsApi.update).toHaveBeenCalled());
    expect(tasksApi.create).toHaveBeenCalledWith({
      name: "Build the paper trader",
      headerId: "h1",
      notes: "use vectorbt",
      ecd: { type: "date", value: FUTURE_LATER },
    });
    expect(projectsApi.update).toHaveBeenCalledWith("p1", {
      tasks: [
        ...stockProject().tasks,
        {
          name: "Build the paper trader",
          notes: "use vectorbt",
          date: FUTURE_LATER,
          done: false,
          todoTaskId: "todo-new",
        },
      ],
    });
  });
});
