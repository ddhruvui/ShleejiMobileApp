/**
 * API service for the Dream Board's pictures (mirrors TaskAtHandFE
 * `src/api/photos.ts`).
 *
 * The backend keeps each picture's address, caption, goal and place. The file
 * goes straight from the phone to ImageKit, which also serves it: `upload`
 * asks the backend for a short-lived signature, sends the file to ImageKit,
 * then puts the result on the board. The private key never leaves the backend.
 *
 *   GET    /photos              – the board, in order
 *   GET    /photos/upload-auth  – signature for one upload (503: not set up)
 *   POST   /photos              – put an uploaded picture on the board
 *   PUT    /photos/:id          – caption, goal, priority
 *   DELETE /photos/:id          – take it off the board and delete its file
 */
import { Platform } from "react-native";
import { apiFetch } from "./client";

const UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload";

export const getAll = () => apiFetch("/photos");

export const update = (id, body) =>
  apiFetch(`/photos/${id}`, { method: "PUT", body: JSON.stringify(body) });

export const remove = (id) => apiFetch(`/photos/${id}`, { method: "DELETE" });

/** "photo-1.heic" → "image/heic"; ImageKit reads the file itself anyway. */
function mimeOf(fileName) {
  const ext = /\.(\w+)$/.exec(fileName)?.[1]?.toLowerCase() ?? "jpg";
  return `image/${ext === "jpg" ? "jpeg" : ext}`;
}

/**
 * Send a picture from the phone's library to ImageKit and put it on the board.
 * `photo` is `{ uri, fileName?, mimeType?, width?, height? }` as expo-image-picker
 * returns it.
 */
export async function upload(photo, { caption = "", goalId = null } = {}) {
  const auth = await apiFetch("/photos/upload-auth");

  const fileName =
    photo.fileName || photo.uri.split(/[?#]/)[0].split("/").pop() || "photo.jpg";
  const form = new FormData();
  if (Platform.OS === "web") {
    form.append("file", await (await fetch(photo.uri)).blob(), fileName);
  } else {
    // React Native streams the file from its uri
    form.append("file", {
      uri: photo.uri,
      name: fileName,
      type: photo.mimeType || mimeOf(fileName),
    });
  }
  form.append("fileName", fileName);
  form.append("publicKey", auth.publicKey);
  form.append("signature", auth.signature);
  form.append("expire", String(auth.expire));
  form.append("token", auth.token);
  form.append("folder", auth.folder);
  form.append("useUniqueFileName", "true");

  const res = await fetch(UPLOAD_URL, { method: "POST", body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.url) {
    throw new Error(data?.message ?? "The picture couldn't be uploaded");
  }
  return apiFetch("/photos", {
    method: "POST",
    body: JSON.stringify({
      url: data.url,
      fileId: data.fileId,
      width: data.width ?? photo.width,
      height: data.height ?? photo.height,
      caption,
      goalId,
    }),
  });
}

/** The picture's address at the size it is shown, resized by ImageKit. */
export function sized(url, width) {
  return `${url}${url.includes("?") ? "&" : "?"}tr=w-${width},q-80`;
}
