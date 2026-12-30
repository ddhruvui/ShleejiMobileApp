/**
 * The Dream Board's picture files on this phone, so the board shows without a
 * network. They live in the app's documents, which the system never clears
 * (the picker's own copies are in its cache, which it does).
 *
 *   board-<_id>.<ext>  a picture on the shared board
 *   pick-<id>.<ext>    a picture picked here and not uploaded yet
 *
 * Only names are ever stored, never full addresses: iOS moves an app's folder
 * when the app is updated. In a browser there is nowhere to keep files;
 * `canKeep` is false there and pictures load from the network as before.
 */
import * as FileSystem from "expo-file-system/legacy";

const FOLDER = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}dream-photos/`
  : null;
const PARTIAL = "partial-";

export const canKeep = !!FOLDER;

/** "file:///x/Sea.PNG?1" → "png" */
const extensionOf = (uri) =>
  /\.(\w{1,5})$/.exec(uri.split(/[?#]/)[0])?.[1].toLowerCase() ?? "jpg";

export const uriOf = (name) => `${FOLDER}${name}`;

/** Every board picture kept here: { [_id]: uri }. */
export async function boardFiles() {
  if (!canKeep) return {};
  await FileSystem.makeDirectoryAsync(FOLDER, { intermediates: true });
  const names = await FileSystem.readDirectoryAsync(FOLDER);
  return Object.fromEntries(
    names
      .map((name) => [/^board-(\w+)\./.exec(name)?.[1], uriOf(name)])
      .filter(([id]) => id),
  );
}

/** Copy a picked picture in; resolves to its name here. */
export async function keepPick(id, uri) {
  const name = `pick-${String(id).replace(/\W/g, "-")}.${extensionOf(uri)}`;
  await FileSystem.copyAsync({ from: uri, to: uriOf(name) });
  return name;
}

/** An uploaded pick becomes the board picture's file; resolves to its uri. */
export async function pickToBoard(name, photoId) {
  const uri = uriOf(`board-${photoId}.${extensionOf(name)}`);
  await FileSystem.moveAsync({ from: uriOf(name), to: uri });
  return uri;
}

/** Fetch a board picture; resolves to its uri. It gets its real name only when
    whole, so a download cut short is never shown. */
export async function download(photoId, url) {
  const partial = uriOf(`${PARTIAL}${photoId}`);
  const { status } = await FileSystem.downloadAsync(url, partial);
  if (status !== 200) {
    await remove(partial);
    throw new Error(`The picture couldn't be fetched (${status})`);
  }
  const uri = uriOf(`board-${photoId}.jpg`);
  await FileSystem.moveAsync({ from: partial, to: uri });
  return uri;
}

export const remove = (uri) => FileSystem.deleteAsync(uri, { idempotent: true });

/** False only when a file of this phone is known to be gone. */
export async function stillThere(uri) {
  if (!canKeep || !uri.startsWith("file:")) return true;
  return (await FileSystem.getInfoAsync(uri)).exists;
}
