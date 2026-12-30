import { apiFetch } from "../../api/client";
import * as counts from "../../api/counts";
import * as dreams from "../../api/dreams";
import * as insights from "../../api/insights";
import * as photos from "../../api/photos";
import * as reminders from "../../api/reminders";

jest.mock("../../api/client", () => ({ apiFetch: jest.fn(() => Promise.resolve({})) }));

const calls = () =>
  apiFetch.mock.calls.map(([path, o]) => [
    o?.method ?? "GET",
    path,
    ...(o?.body ? [JSON.parse(o.body)] : []),
  ]);

beforeEach(() => {
  jest.clearAllMocks();
  apiFetch.mockResolvedValue({});
});

describe("what the redesign added to the backend", () => {
  it("counts, dreams, reminders and kept insights", async () => {
    const count = { habitName: "Dhun", date: "2026-12-24", count: 785, minutes: 10 };
    await counts.getAll();
    await counts.create(count);
    await counts.update("c1", { count: 790 });
    await counts.remove("c1");
    await dreams.getAll();
    await dreams.create("Kitchen garden");
    await dreams.update("d1", { priority: 0 });
    await dreams.remove("d1");
    await reminders.get();
    await reminders.update({ evening: { on: false } });
    await insights.getAllTime();
    await insights.getHistory();
    expect(calls()).toEqual([
      ["GET", "/counts"],
      ["POST", "/counts", count],
      ["PUT", "/counts/c1", { count: 790 }],
      ["DELETE", "/counts/c1"],
      ["GET", "/dreams"],
      ["POST", "/dreams", { name: "Kitchen garden" }],
      ["PUT", "/dreams/d1", { priority: 0 }],
      ["DELETE", "/dreams/d1"],
      ["GET", "/reminders"],
      ["PUT", "/reminders", { evening: { on: false } }],
      ["GET", "/insights/alltime"],
      ["GET", "/insights/history?limit=60"],
    ]);
  });
});

describe("photos", () => {
  const AUTH = {
    publicKey: "public_x",
    signature: "sig",
    expire: 1766600000,
    token: "tok",
    folder: "/taskathand",
  };
  const sent = {};
  const realFetch = global.fetch;
  const realFormData = global.FormData;

  beforeEach(() => {
    for (const key of Object.keys(sent)) delete sent[key];
    global.FormData = class {
      append(name, value) {
        sent[name] = value;
      }
    };
    global.fetch = jest.fn();
  });
  afterEach(() => {
    global.fetch = realFetch;
    global.FormData = realFormData;
  });

  it("goes straight to ImageKit with a signature, then onto the board", async () => {
    apiFetch.mockResolvedValueOnce(AUTH).mockResolvedValueOnce({ _id: "p1" });
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ url: "https://ik.io/x/sea.jpg", fileId: "f1", width: 800, height: 600 }),
    });
    const saved = await photos.upload(
      { uri: "file:///data/cache/sea.jpg", width: 4000, height: 3000 },
      { caption: "The sea", goalId: "g1" },
    );
    expect(saved).toEqual({ _id: "p1" });
    expect(global.fetch).toHaveBeenCalledWith(
      "https://upload.imagekit.io/api/v1/files/upload",
      expect.objectContaining({ method: "POST" }),
    );
    expect(sent).toEqual({
      file: { uri: "file:///data/cache/sea.jpg", name: "sea.jpg", type: "image/jpeg" },
      fileName: "sea.jpg",
      publicKey: "public_x",
      signature: "sig",
      expire: "1766600000",
      token: "tok",
      folder: "/taskathand",
      useUniqueFileName: "true",
    });
    expect(calls()).toEqual([
      ["GET", "/photos/upload-auth"],
      [
        "POST",
        "/photos",
        {
          url: "https://ik.io/x/sea.jpg",
          fileId: "f1",
          width: 800,
          height: 600,
          caption: "The sea",
          goalId: "g1",
        },
      ],
    ]);
  });

  it("doesn't send the file again when only the board missed it", async () => {
    const sent = { url: "https://ik.io/x/sea.jpg", fileId: "f1", width: 800, height: 600 };
    apiFetch.mockResolvedValueOnce(AUTH).mockRejectedValueOnce(new Error("Network request failed"));
    global.fetch.mockResolvedValue({ ok: true, json: async () => sent });
    const onSent = jest.fn();
    await expect(photos.upload({ uri: "file:///sea.jpg" }, { onSent })).rejects.toThrow("Network");
    expect(onSent).toHaveBeenCalledWith(sent);

    apiFetch.mockClear();
    await photos.upload({ uri: "file:///sea.jpg", sent });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(calls()).toEqual([["POST", "/photos", { ...sent, caption: "", goalId: null }]]);
  });

  it("puts nothing on the board when the upload is refused", async () => {
    apiFetch.mockResolvedValueOnce(AUTH);
    global.fetch.mockResolvedValue({ ok: false, status: 400, json: async () => ({ message: "Too large" }) });
    await expect(photos.upload({ uri: "file:///a.jpg" })).rejects.toMatchObject({
      message: "Too large",
      status: 400,
    });
    expect(calls()).toEqual([["GET", "/photos/upload-auth"]]);
  });

  it("asks ImageKit for the size shown", () => {
    expect(photos.sized("https://ik.io/x/a.jpg", 800)).toBe(
      "https://ik.io/x/a.jpg?tr=w-800,q-80",
    );
    expect(photos.sized("https://ik.io/x/a.jpg?v=2", 800)).toBe(
      "https://ik.io/x/a.jpg?v=2&tr=w-800,q-80",
    );
  });
});
