import * as restartApi from "../../api/restart";
import { apiFetch } from "../../api/client";

jest.mock("../../api/client", () => ({ apiFetch: jest.fn(() => Promise.resolve(null)) }));

beforeEach(() => jest.clearAllMocks());

// Mirrors TaskAtHandFE src/api/restart.test.ts.
describe("api/restart", () => {
  it("getLatest calls GET /restart", async () => {
    expect(await restartApi.getLatest()).toBeNull();
    expect(apiFetch).toHaveBeenCalledWith("/restart");
  });

  it("restart POSTs /restart with confirm: true", async () => {
    await restartApi.restart();
    expect(apiFetch).toHaveBeenCalledWith("/restart", {
      method: "POST",
      body: JSON.stringify({ confirm: true }),
    });
  });
});
