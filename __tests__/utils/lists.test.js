import * as headersApi from "../../api/headers";
import * as tasksApi from "../../api/tasks";
import { addListToTodo } from "../../utils/lists";

jest.mock("../../api/headers", () => ({ getAll: jest.fn(), create: jest.fn() }));
jest.mock("../../api/tasks", () => ({ create: jest.fn(() => Promise.resolve({})) }));

beforeEach(() => jest.clearAllMocks());

describe("addListToTodo", () => {
  it("makes a header named after the list and adds its items in order", async () => {
    headersApi.getAll.mockResolvedValue([{ _id: "w", name: "Work" }]);
    headersApi.create.mockResolvedValue({ _id: "p" });
    await addListToTodo("Packing", ["Socks", "Passport"], "2027-01-08");
    expect(headersApi.create).toHaveBeenCalledWith({ name: "Packing" });
    expect(tasksApi.create.mock.calls.map(([t]) => t)).toEqual([
      { name: "Socks", headerId: "p", notes: "", ecd: { type: "date", value: "2027-01-08" } },
      { name: "Passport", headerId: "p", notes: "", ecd: { type: "date", value: "2027-01-08" } },
    ]);
  });

  it("joins the header when there is one already", async () => {
    headersApi.getAll.mockResolvedValue([{ _id: "p", name: "packing " }]);
    await addListToTodo("Packing", ["Socks"], "2027-01-08");
    expect(headersApi.create).not.toHaveBeenCalled();
    expect(tasksApi.create).toHaveBeenCalledWith(expect.objectContaining({ headerId: "p" }));
  });
});
