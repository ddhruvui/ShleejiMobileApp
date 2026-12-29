import * as tasksApi from "../../api/tasks";
import { apiFetch } from "../../api/client";

jest.mock("../../api/client", () => ({ apiFetch: jest.fn(() => Promise.resolve({})) }));

beforeEach(() => jest.clearAllMocks());

// Mirrors TaskAtHandFE src/api/tasks.test.ts: a task ticked done carries the
// local day so the backend can capture it into that day's journal page.
describe("api/tasks update", () => {
  afterEach(() => jest.useRealTimers());

  it("adds the local journalDate when marking a task done", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 4, 23, 30)); // late evening, local time
    await tasksApi.update("t1", { done: true });
    expect(apiFetch).toHaveBeenCalledWith("/tasks/t1", {
      method: "PUT",
      body: JSON.stringify({ done: true, journalDate: "2026-12-04" }),
    });
  });

  it("leaves done:false alone", async () => {
    await tasksApi.update("t1", { done: false });
    expect(apiFetch).toHaveBeenCalledWith("/tasks/t1", {
      method: "PUT",
      body: JSON.stringify({ done: false }),
    });
  });

  it("keeps an explicit journalDate", async () => {
    await tasksApi.update("t1", { done: true, journalDate: "2026-12-01" });
    expect(apiFetch).toHaveBeenCalledWith("/tasks/t1", {
      method: "PUT",
      body: JSON.stringify({ done: true, journalDate: "2026-12-01" }),
    });
  });

  it("sends other partial updates unchanged", async () => {
    await tasksApi.update("t1", { name: "Updated" });
    expect(apiFetch).toHaveBeenCalledWith("/tasks/t1", {
      method: "PUT",
      body: JSON.stringify({ name: "Updated" }),
    });
  });
});

describe("api/tasks suggest", () => {
  it("posts the description and creates nothing", async () => {
    const body = { text: "buy milk", headerName: "Home", date: "2026-12-29" };
    await tasksApi.suggest(body);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith("/tasks/suggest", {
      method: "POST",
      body: JSON.stringify(body),
    });
  });
});

describe("api/tasks remove", () => {
  it("only names the task: no reason, no flag", async () => {
    await tasksApi.remove("t1");
    expect(apiFetch).toHaveBeenCalledWith("/tasks/t1", { method: "DELETE" });
  });
});
