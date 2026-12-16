/**
 * Journal and task-notes text formatting (task notes use it through
 * components/NotesField and components/FormattedText; mirrors the pure part of TaskAtHandFE
 * src/utils/journalMarkup.ts — change both together).
 *
 * Journal lines and notes are stored as plain strings with inline markers —
 * `**bold**`, `__underline__`, `~~strike~~` — so the web app (contenteditable)
 * and this app (TextInput) read and write the same text and the backend never
 * stores HTML. A backslash escapes a marker character (`\*`, `\_`, `\~`) and
 * itself (`\\`).
 *
 * Markers are *toggles*: each `**` flips bold, wherever it sits, so styles can
 * nest or overlap in any order and an unclosed marker just runs to the end.
 *
 * `toggleMarker` is mobile-only: it edits the raw text in a TextInput.
 */

const MARKERS = [
  ["b", "**"],
  ["u", "__"],
  ["s", "~~"],
];
const MARKER_OF = { b: "**", u: "__", s: "~~" };
const MARKER_CHARS = new Set(["*", "_", "~"]);
const PLAIN = { b: false, u: false, s: false };

const sameStyle = (a, b) => a.b === b.b && a.u === b.u && a.s === b.s;

/** Split marked-up text into styled runs `{ text, b, u, s }`. */
export function parseMarkup(markup) {
  const runs = [];
  const style = { ...PLAIN };
  let text = "";
  const flush = () => {
    if (text) runs.push({ text, ...style });
    text = "";
  };
  let i = 0;
  while (i < markup.length) {
    const ch = markup[i];
    if (ch === "\\" && i + 1 < markup.length) {
      text += markup[i + 1];
      i += 2;
      continue;
    }
    const marker = MARKERS.find(([, m]) => markup.startsWith(m, i));
    if (marker) {
      flush();
      style[marker[0]] = !style[marker[0]];
      i += 2;
      continue;
    }
    text += ch;
    i += 1;
  }
  flush();
  return mergeRuns(runs);
}

/** Join neighbouring runs that share a style and drop empty ones. */
export function mergeRuns(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    if (last && sameStyle(last, r)) last.text += r.text;
    else out.push({ ...r });
  }
  return out;
}

/**
 * Escape a run's text. `\` is always escaped; a marker character only where it
 * could be misread — next to the same character, or at the run's edge.
 */
function escapeRunText(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\\") out += "\\\\";
    else if (
      MARKER_CHARS.has(ch) &&
      (i === 0 || i === text.length - 1 || text[i - 1] === ch || text[i + 1] === ch)
    )
      out += "\\" + ch;
    else out += ch;
  }
  return out;
}

/** Turn styled runs back into marked-up text (styles closed at the end). */
export function serializeRuns(runs) {
  let out = "";
  let cur = { ...PLAIN };
  for (const r of mergeRuns(runs)) {
    for (const [key, m] of MARKERS) {
      if (cur[key] !== r[key]) out += m;
    }
    cur = { b: r.b, u: r.u, s: r.s };
    out += escapeRunText(r.text);
  }
  // Close innermost-first, so "**b__bu__**" round-trips.
  for (const [key, m] of [...MARKERS].reverse()) if (cur[key]) out += m;
  return out;
}

/** The text a reader sees, with the markers stripped. */
export function plainText(markup) {
  return parseMarkup(markup)
    .map((r) => r.text)
    .join("");
}

/** True when a line or note has nothing but whitespace (and markers). */
export function isBlankMarkup(markup) {
  return plainText(markup).trim() === "";
}

/**
 * Toggle a style around the selection in a raw-markup TextInput.
 *
 * - Selection already wrapped by the marker (just outside or just inside it):
 *   the marker pair is removed.
 * - Otherwise the selected text is wrapped.
 * - An empty selection inserts a marker pair with the cursor between, so the
 *   next characters typed come out styled.
 *
 * @param {string} text  the raw markup in the input
 * @param {{start: number, end: number}} selection
 * @param {"b"|"u"|"s"} style
 * @returns {{ text: string, selection: {start: number, end: number} }}
 */
export function toggleMarker(text, selection, style) {
  const m = MARKER_OF[style];
  const len = m.length;
  const start = Math.max(0, Math.min(selection?.start ?? text.length, text.length));
  const end = Math.max(start, Math.min(selection?.end ?? start, text.length));

  // Wrapped just outside the selection: **[sel]**
  if (
    start >= len &&
    text.slice(start - len, start) === m &&
    text.slice(end, end + len) === m
  ) {
    return {
      text: text.slice(0, start - len) + text.slice(start, end) + text.slice(end + len),
      selection: { start: start - len, end: end - len },
    };
  }
  // Wrapped just inside the selection: [**sel**]
  const inner = text.slice(start, end);
  if (inner.length >= len * 2 && inner.startsWith(m) && inner.endsWith(m)) {
    const unwrapped = inner.slice(len, inner.length - len);
    return {
      text: text.slice(0, start) + unwrapped + text.slice(end),
      selection: { start, end: start + unwrapped.length },
    };
  }
  return {
    text: text.slice(0, start) + m + inner + m + text.slice(end),
    selection: { start: start + len, end: end + len },
  };
}
