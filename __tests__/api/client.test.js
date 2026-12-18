import { apiFetch } from "../../api/client";
import { BASE_URL } from "../../api/config";

describe("api/client apiFetch", () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
  });

  function respond(body, { ok = true, status = 200, statusText = "OK" } = {}) {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok, status, statusText, json: () => Promise.resolve(body) }),
    );
  }

  it("sends every request to the backend the bundle resolved", async () => {
    respond([{ id: "h1" }]);
    await expect(apiFetch("/headers")).resolves.toEqual([{ id: "h1" }]);
    expect(global.fetch).toHaveBeenCalledWith(
      `${BASE_URL}/headers`,
      expect.objectContaining({
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      }),
    );
  });

  it("throws the backend's error message", async () => {
    respond({ error: "Header not found" }, { ok: false, status: 404 });
    await expect(apiFetch("/headers/x")).rejects.toThrow("Header not found");
  });

  it("throws on a failed response without an error body", async () => {
    respond([], { ok: false, status: 500, statusText: "Server Error" });
    await expect(apiFetch("/headers")).rejects.toThrow(
      "API error 500: Server Error",
    );
  });
});
