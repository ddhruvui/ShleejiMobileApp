import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as photosApi from "../../api/photos";
import * as store from "../../state/dreamPhotos";

jest.mock("../../api/photos", () => ({
  getAll: jest.fn(),
  upload: jest.fn(),
  update: jest.fn(() => Promise.resolve({})),
  remove: jest.fn(() => Promise.resolve({})),
  sized: (url, width) => `${url}?w=${width}`,
}));

const DIR = "file:///docs/dream-photos/";
const SEA = { _id: "p1", url: "https://ik.io/sea.jpg", goalId: "g1" };
const HUT = { _id: "p2", url: "https://ik.io/hut.jpg", goalId: null };
const OFFLINE = new TypeError("Network request failed");
const withStatus = (message, status) => Object.assign(new Error(message), { status });
const pick = (id, uri = `file:///cache/${id}.png`) => ({ id, uri, width: 10, height: 20 });

let board; // what the server holds
const saved = async (key) => JSON.parse(await AsyncStorage.getItem(key));
const waiting = async () => (await saved("dreamPhotos")).map((p) => p.id);
const putOnBoard = (photo) => {
  const url = `https://ik.io/${photo.id}.png`;
  const record = { _id: `up${photo.id}`, url, goalId: null };
  board = [...board, record];
  return record;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  FileSystem.files.clear();
  store.restart();
  board = [SEA, HUT];
  photosApi.getAll.mockImplementation(async () => board);
  photosApi.upload.mockImplementation(async (photo) => putOnBoard(photo));
});

describe("the board on the phone", () => {
  it("keeps every picture, and shows them after a start without a network", async () => {
    await store.sync();
    expect(store.getState().files).toEqual({ p1: `${DIR}board-p1.jpg`, p2: `${DIR}board-p2.jpg` });
    expect(FileSystem.files.get(`${DIR}board-p1.jpg`)).toBe("https://ik.io/sea.jpg?w=1600");

    store.restart();
    photosApi.getAll.mockRejectedValue(OFFLINE);
    await store.sync();
    const { photos, files, offline, error, loading } = store.getState();
    expect(photos).toEqual([SEA, HUT]);
    expect(store.sourceOf(photos[0], files, 500)).toBe(`${DIR}board-p1.jpg`);
    expect({ offline, error, loading }).toEqual({ offline: true, error: null, loading: false });
  });

  it("shows them at once, before the server has answered", async () => {
    await store.sync();
    store.restart();
    let answer;
    photosApi.getAll.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const syncing = store.sync();
    await new Promise(setImmediate);
    expect(store.getState()).toMatchObject({ photos: [SEA, HUT], loading: false });
    answer([SEA]);
    await syncing;
    expect(store.getState().photos).toEqual([SEA]);
  });

  it("fetches only what is missing, and drops what left the board", async () => {
    await store.sync();
    FileSystem.downloadAsync.mockClear();
    board = [HUT, { _id: "p3", url: "https://ik.io/new.jpg" }];
    await store.sync();
    expect(FileSystem.downloadAsync).toHaveBeenCalledTimes(1);
    expect(Object.keys(store.getState().files).sort()).toEqual(["p2", "p3"]);
    expect(FileSystem.files.has(`${DIR}board-p1.jpg`)).toBe(false);
  });

  it("keeps the pictures when the board can't be read", async () => {
    await store.sync();
    photosApi.getAll.mockRejectedValue(withStatus("Server down", 500));
    await store.sync();
    expect(Object.keys(store.getState().files)).toHaveLength(2);
    expect(store.getState()).toMatchObject({ photos: [SEA, HUT], offline: false, error: "Server down" });
  });

  it("never keeps a failed download as a picture, and fetches it next time", async () => {
    FileSystem.downloadAsync
      .mockImplementationOnce(async (url, to) => {
        FileSystem.files.set(to, "an error page");
        return { status: 404 };
      })
      .mockRejectedValueOnce(OFFLINE);
    await store.sync();
    expect(store.getState().files).toEqual({});
    expect(FileSystem.files.size).toBe(0);
    expect(store.sourceOf(SEA, {}, 500)).toBe("https://ik.io/sea.jpg?w=500");
    await store.sync();
    expect(Object.keys(store.getState().files)).toEqual(["p1", "p2"]);
  });

  it("deletes a picture's file with the picture", async () => {
    await store.sync();
    board = [HUT];
    await store.remove(SEA);
    expect(photosApi.remove).toHaveBeenCalledWith("p1");
    expect(FileSystem.files.has(`${DIR}board-p1.jpg`)).toBe(false);
    expect(await saved("dreamBoard")).toEqual([HUT]);
  });
});

describe("pictures waiting to be uploaded", () => {
  it("copies a pick out of the cache and keeps it until a later sync gets through", async () => {
    photosApi.getAll.mockRejectedValue(OFFLINE);
    await store.add([pick(1), pick(2)]);
    expect(await waiting()).toEqual([1, 2]);
    expect(store.getState().local[0].uri).toBe(`${DIR}pick-1.png`);

    // Still there after a restart, still offline
    store.restart();
    await store.sync();
    expect(store.getState().local.map((p) => p.uri)).toEqual([`${DIR}pick-1.png`, `${DIR}pick-2.png`]);
    expect(photosApi.upload).not.toHaveBeenCalled();

    photosApi.getAll.mockImplementation(async () => board);
    await store.sync();
    expect(await waiting()).toEqual([]);
    expect(store.getState().photos.map((p) => p._id)).toEqual(["p1", "p2", "up1", "up2"]);
    // The file stays, now as the board's, so it needs no download
    expect(store.getState().files.up1).toBe(`${DIR}board-up1.png`);
    expect(FileSystem.files.get(`${DIR}board-up1.png`)).toBe("file:///cache/1.png");
  });

  it("moves ones picked by an older version out of the cache", async () => {
    await AsyncStorage.setItem("dreamPhotos", JSON.stringify([pick(1), pick(2, "file:///gone.jpg")]));
    photosApi.getAll.mockRejectedValue(OFFLINE);
    await store.sync();
    expect(await saved("dreamPhotos")).toEqual([
      { ...pick(1), file: "pick-1.png", uri: `${DIR}pick-1.png` },
      pick(2, "file:///gone.jpg"),
    ]);
  });

  it("passes over one whose file is gone, or that is refused, and sends the rest", async () => {
    await AsyncStorage.setItem(
      "dreamPhotos",
      JSON.stringify([pick(1, "file:///gone.jpg"), pick(2), pick(3)]),
    );
    photosApi.upload.mockRejectedValueOnce(withStatus("Too large", 400));
    await store.sync();
    expect(photosApi.upload.mock.calls.map(([p]) => p.id)).toEqual([2, 3]);
    expect(await waiting()).toEqual([1, 2]);
    expect(store.getState().notice).toMatch(/Couldn't upload: Too large/);
  });

  it("stops at the first one without a connection", async () => {
    photosApi.upload.mockRejectedValue(OFFLINE);
    await store.add([pick(1), pick(2)]);
    expect(photosApi.upload).toHaveBeenCalledTimes(1);
    expect(await waiting()).toEqual([1, 2]);
    expect(store.getState().uploading).toBe(0);
  });

  it("never puts one on the board twice when only the answer was lost", async () => {
    photosApi.upload.mockImplementationOnce(async (photo, { onSent }) => {
      await onSent({ url: `https://ik.io/${photo.id}.png`, fileId: "f" });
      putOnBoard(photo);
      throw OFFLINE;
    });
    await store.add([pick(1)]);
    expect((await saved("dreamPhotos"))[0].sent.fileId).toBe("f");
    store.restart();
    await store.sync();
    expect(photosApi.upload).toHaveBeenCalledTimes(1);
    expect(await waiting()).toEqual([]);
    expect(store.getState().photos.map((p) => p._id)).toEqual(["p1", "p2", "up1"]);
  });

  it("takes one back off the board when it was deleted during its upload", async () => {
    photosApi.upload.mockImplementationOnce(async (photo) => {
      await store.removeLocal(photo);
      return putOnBoard(photo);
    });
    await store.add([pick(1)]);
    expect(photosApi.remove).toHaveBeenCalledWith("up1");
    expect(store.getState().photos).toEqual([SEA, HUT]);
  });

  it("uploads one picked while a sync is under way", async () => {
    const syncing = store.sync();
    await Promise.all([syncing, store.add([pick(1)])]);
    expect(await waiting()).toEqual([]);
    expect(photosApi.upload).toHaveBeenCalledTimes(1);
  });

  it("keeps the pick where it was when it can't be copied", async () => {
    FileSystem.copyAsync.mockRejectedValueOnce(new Error("Disk full"));
    photosApi.getAll.mockRejectedValue(OFFLINE);
    await store.add([pick(1)]);
    expect(await saved("dreamPhotos")).toEqual([pick(1)]);
  });

  it("gives up on a dead connection, so the next sync can run", async () => {
    jest.useFakeTimers();
    try {
      photosApi.getAll.mockImplementationOnce(
        ({ signal }) =>
          new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("Aborted")))),
      );
      const syncing = store.sync();
      await jest.advanceTimersByTimeAsync(20_000);
      await syncing;
      expect(store.getState().offline).toBe(true);
    } finally {
      jest.useRealTimers();
    }
    await store.sync();
    expect(store.getState()).toMatchObject({ offline: false, photos: [SEA, HUT] });
  });
});

it("one sync at a time: a call during one joins it", async () => {
  await Promise.all([store.sync(), store.sync(), store.sync()]);
  expect(photosApi.getAll).toHaveBeenCalledTimes(1);
});
