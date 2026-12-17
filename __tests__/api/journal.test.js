import * as journalApi from "../../api/journal";
import { apiFetch } from "../../api/client";

jest.mock("../../api/client", () => ({ apiFetch: jest.fn(() => Promise.resolve({})) }));

beforeEach(() => jest.clearAllMocks());

describe("api/journal", () => {
  it("getRange passes optional inclusive bounds", () => {
    journalApi.getRange("2026-12-01", "2026-12-31");
    expect(apiFetch).toHaveBeenCalledWith("/journal?from=2026-12-01&to=2026-12-31");
    journalApi.getRange();
    expect(apiFetch).toHaveBeenLastCalledWith("/journal");
    journalApi.getRange(undefined, "2026-12-31");
    expect(apiFetch).toHaveBeenLastCalledWith("/journal?to=2026-12-31");
  });

  it("get reads the day's page", () => {
    journalApi.get("2026-12-04");
    expect(apiFetch).toHaveBeenCalledWith("/journal/2026-12-04");
  });

  it("save PUTs the body", () => {
    const body = { habits: ["**Dhun** - 100ct"], shortTasks: [], longTasks: [], notes: "" };
    journalApi.save("2026-12-04", body);
    expect(apiFetch).toHaveBeenCalledWith("/journal/2026-12-04", {
      method: "PUT",
      body: JSON.stringify(body),
    });
  });

  it("sort POSTs the task and its destination", () => {
    journalApi.sort("2026-12-04", "t1", "longTasks");
    expect(apiFetch).toHaveBeenCalledWith("/journal/2026-12-04/sort", {
      method: "POST",
      body: JSON.stringify({ taskId: "t1", to: "longTasks" }),
    });
  });

  it("summarise POSTs to the day's summary", () => {
    journalApi.summarise("2026-12-04");
    expect(apiFetch).toHaveBeenCalledWith("/journal/2026-12-04/summary", { method: "POST" });
  });

  it("remove DELETEs the day's page", () => {
    journalApi.remove("2026-12-04");
    expect(apiFetch).toHaveBeenCalledWith("/journal/2026-12-04", { method: "DELETE" });
  });
});
