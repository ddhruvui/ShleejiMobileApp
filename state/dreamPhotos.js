/**
 * The Dream Board's pictures, kept on the phone so they show without a network
 * and synced with the shared board whenever it can be reached.
 *
 * On the phone:
 *  - AsyncStorage `dreamBoard`   the shared board as last seen
 *  - AsyncStorage `dreamPhotos`  pictures picked here and not uploaded yet:
 *                                [{ id, uri, file?, sent?, width, height, … }]
 *  - utils/photoFiles.js         the picture files of both
 *
 * `sync()` reads the board, uploads what is waiting, then fetches the files
 * that are missing. It runs when the app starts, on a pull to refresh and when
 * a page with pictures opens; whatever fails is simply left for the next one.
 *
 * A waiting picture must never be lost: it is written here before anything is
 * sent, leaves the list only once it is on the board, and a list that could not
 * be read is never written over. `sent` (its ImageKit address) is kept from the
 * moment the file is up, so an answer lost on the way back never puts the
 * picture on the board twice.
 *
 * One copy for the whole app, outside React: an upload goes on when its page
 * closes.
 */
import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as photosApi from "../api/photos";
import * as files from "../utils/photoFiles";

/** Pictures not uploaded yet */
const LOCAL_KEY = "dreamPhotos";
/** The shared board as last seen */
const BOARD_KEY = "dreamBoard";
/** Wide enough for full screen; the grid shows the same file */
const KEPT_WIDTH = 1600;
/** A dead connection can hang for minutes, and would hold up every later sync */
const READ_TIMEOUT = 20_000;
const UPLOAD_TIMEOUT = 120_000;

const EMPTY = {
  photos: [], // the shared board
  local: [], // waiting to be uploaded
  files: {}, // { [photo _id]: uri on this phone }
  loading: true, // nothing to show yet, not even from the phone
  known: false, // the board was read at least once, now or on an earlier day
  offline: false, // the last sync could not reach the board
  uploading: 0,
  notice: null, // why pictures are still waiting, in plain words
  error: null,
};

let state = EMPTY;
const listeners = new Set();

const set = (changes) => {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getState = () => state;
export const useDreamPhotos = () => useSyncExternalStore(subscribe, getState, getState);
export const dismiss = () => set({ notice: null, error: null });

/** Run `work` with a signal that aborts it after `ms`. */
async function within(ms, work) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await work(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/* ── What the phone holds ── */

// Null until read, so a failed read can't be followed by a write
let localRead = null;
let boardRead = null;
let writes = Promise.resolve();

/** Change the waiting list, one write at a time, each from the latest list.
    `along` gives what else changes with it, so both show at once. */
function writeLocal(change, along = () => null) {
  const write = writes.then(async () => {
    const next = change(state.local);
    await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    set({ local: next, ...along() });
  });
  writes = write.catch(() => {});
  return write;
}

/** Copy a picture out of the picker's cache; as it was if that fails. */
async function settle(photo) {
  if (photo.file || !files.canKeep) return photo;
  try {
    const file = await files.keepPick(photo.id, photo.uri);
    return { ...photo, file, uri: files.uriOf(file) };
  } catch {
    return photo;
  }
}

async function readBoard() {
  const [kept, stored] = await Promise.all([
    files.boardFiles().catch(() => ({})),
    AsyncStorage.getItem(BOARD_KEY)
      .then((text) => (text ? JSON.parse(text) : null))
      .catch(() => null),
  ]);
  set({
    files: { ...kept, ...state.files },
    ...(stored && !state.known ? { photos: stored, known: true } : null),
  });
}

async function readLocal() {
  const stored = JSON.parse((await AsyncStorage.getItem(LOCAL_KEY)) ?? "[]");
  set({
    local: stored.map((p) => (p.file && files.canKeep ? { ...p, uri: files.uriOf(p.file) } : p)),
  });
  // Ones picked by an older version are still in the picker's cache
  if (files.canKeep && stored.some((p) => !p.file)) {
    const settled = new Map(
      (await Promise.all(state.local.map(settle))).map((p) => [p.id, p]),
    );
    await writeLocal((list) => list.map((p) => settled.get(p.id) ?? p));
  }
}

/** Read what the phone holds, once. Rejects while the waiting list can't be. */
async function open() {
  boardRead ??= readBoard();
  await boardRead;
  if (state.known) set({ loading: false });
  localRead ??= readLocal().catch((err) => {
    localRead = null;
    throw err;
  });
  await localRead;
  if (state.local.length > 0) set({ loading: false });
}

/* ── The shared board ── */

let reads = 0;
let applied = 0;
// Uploaded while a read of the board was under way, which may not have them
let fresh = [];

const saveBoard = () =>
  AsyncStorage.setItem(BOARD_KEY, JSON.stringify(state.photos)).catch(() => {});

/** Read the board, and keep it. An answer older than one shown is dropped. */
export async function refreshBoard() {
  const read = ++reads;
  const board = await within(READ_TIMEOUT, (signal) => photosApi.getAll({ signal }));
  if (read < applied) return;
  applied = read;
  const missed = fresh.filter(
    (f) => f.during >= read && !board.some((p) => p._id === f.photo._id),
  );
  set({ photos: [...board, ...missed.map((f) => f.photo)], known: true, offline: false });
  await saveBoard();
}

/** Upload one waiting picture and make it a board picture. */
async function uploadOne(photo) {
  const saved =
    // On the board already: only the answer was lost last time
    (photo.sent && state.photos.find((p) => p.url === photo.sent.url)) ||
    (await within(UPLOAD_TIMEOUT, (signal) =>
      photosApi.upload(photo, {
        signal,
        onSent: (sent) =>
          writeLocal((list) => list.map((p) => (p.id === photo.id ? { ...p, sent } : p))),
      }),
    ));
  // Deleted here while it was on its way
  if (!state.local.some((p) => p.id === photo.id)) {
    await photosApi.remove(saved._id);
    return;
  }
  fresh.push({ photo: saved, during: reads });
  const file = photo.file
    ? await files.pickToBoard(photo.file, saved._id).catch(() => null)
    : null;
  await writeLocal(
    (list) => list.filter((p) => p.id !== photo.id),
    () => ({
      photos: [...state.photos.filter((p) => p._id !== saved._id), saved],
      files: file ? { ...state.files, [saved._id]: file } : state.files,
    }),
  );
  await saveBoard();
}

/** Upload what is waiting, one at a time to keep the order. */
async function uploadWaiting() {
  const tried = new Set();
  let gone = 0;
  let refused = null;
  const next = () => state.local.find((p) => !tried.has(p.id));
  for (let photo = next(); photo; photo = next()) {
    tried.add(photo.id);
    set({ uploading: state.local.filter((p) => p.id === photo.id || !tried.has(p.id)).length });
    if (!photo.sent && !(await files.stillThere(photo.uri).catch(() => true))) {
      gone += 1;
      continue;
    }
    try {
      await uploadOne(photo);
    } catch (err) {
      refused = err;
      // Only this picture was turned down: the others may still go
      if (err.status >= 400 && err.status < 500) continue;
      break;
    }
  }
  set({ uploading: 0, notice: waitingNotice(refused, gone) });
}

function waitingNotice(err, gone) {
  if (err?.status === 503) {
    return "Picture storage isn't set up yet, so new pictures stay on this phone. They still show here.";
  }
  if (err) {
    const why = err.name === "AbortError" ? "it took too long" : err.message;
    return `Couldn't upload: ${why}. Your pictures are safe on this phone and will be tried again.`;
  }
  return gone > 0
    ? "The file of a waiting picture is no longer on this phone. Delete it and add it again."
    : null;
}

/** Fetch the files that are missing, and drop those off the board. */
async function keepFiles() {
  if (!files.canKeep) return;
  const onBoard = new Set(state.photos.map((p) => p._id));
  for (const [id, uri] of Object.entries(state.files)) {
    if (onBoard.has(id)) continue;
    const { [id]: _dropped, ...rest } = state.files;
    set({ files: rest });
    await files.remove(uri).catch(() => {});
  }
  for (const photo of state.photos) {
    if (state.files[photo._id]) continue;
    try {
      const uri = await files.download(photo._id, photosApi.sized(photo.url, KEPT_WIDTH));
      set({ files: { ...state.files, [photo._id]: uri } });
    } catch {
      /* shown from the network meanwhile; fetched by a later sync */
    }
  }
}

/* ── Sync ── */

let running = null;
let again = false;

async function run() {
  let readError = null;
  try {
    await open();
  } catch (err) {
    readError = err.message;
  }
  try {
    await refreshBoard();
  } catch (err) {
    // An answer from the server carries a status; anything else is no answer
    set({ loading: false, offline: !err.status, error: readError ?? (err.status ? err.message : null) });
    return;
  }
  set({ loading: false, error: readError });
  if (!readError) await uploadWaiting();
  await keepFiles();
}

/** Bring the phone and the shared board together. Never rejects; a call while
    one is under way joins it. */
export function sync() {
  running ??= (async () => {
    try {
      do {
        again = false;
        await run();
      } while (again);
    } catch (err) {
      set({ loading: false, uploading: 0, error: err.message });
    } finally {
      running = null;
    }
  })();
  return running;
}

/* ── Changes ── */

/** Keep picked pictures on the phone, then upload them if possible. */
export async function add(picked) {
  await open();
  const settled = await Promise.all(picked.map(settle));
  await writeLocal((list) => [...list, ...settled]);
  // One under way may be past its uploads
  again = !!running;
  await sync();
}

/** Show the board as it is now, after a change that did go through. */
const reread = () => refreshBoard().catch((err) => set({ error: err.message }));

/** Change a picture of the shared board: its goal, or its place. */
export async function update(photo, body) {
  await photosApi.update(photo._id, body);
  await reread();
}

export async function remove(photo) {
  await photosApi.remove(photo._id);
  fresh = fresh.filter((f) => f.photo._id !== photo._id);
  const uri = state.files[photo._id];
  const { [photo._id]: _dropped, ...rest } = state.files;
  set({ photos: state.photos.filter((p) => p._id !== photo._id), files: rest });
  await saveBoard();
  if (uri) await files.remove(uri).catch(() => {});
  await reread();
}

export function moveLocal(photo, to) {
  return writeLocal((list) => {
    const next = [...list];
    const [moved] = next.splice(list.findIndex((p) => p.id === photo.id), 1);
    next.splice(to, 0, moved);
    return next;
  });
}

export async function removeLocal(photo) {
  await writeLocal((list) => list.filter((p) => p.id !== photo.id));
  if (photo.file) await files.remove(files.uriOf(photo.file)).catch(() => {});
}

/** Where to show a picture from: its file here, else ImageKit at `width`. */
export const sourceOf = (photo, kept, width) =>
  kept[photo._id] ?? photosApi.sized(photo.url, width);

/** Tests only: as if the app had just been started. */
export function restart() {
  state = EMPTY;
  localRead = null;
  boardRead = null;
  writes = Promise.resolve();
  reads = 0;
  applied = 0;
  fresh = [];
  running = null;
  again = false;
}
