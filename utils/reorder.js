/* Drag-to-reorder arithmetic for a header's task list — the pure part of
   `components/ReorderableList`, kept apart so it can be unit-tested. Mirrors
   the web FE's `src/utils/reorder.ts`.

   The one rule: undone tasks sit above done ones, and a move never crosses
   that line (the backend keeps the order, the UI must not offer the move). */

/** Inclusive index range row `index` may move within — its own done group. */
export function moveBounds(done, index) {
  const firstDone = done.indexOf(true);
  const undoneCount = firstDone === -1 ? done.length : firstDone;
  return done[index] ? [undoneCount, done.length - 1] : [0, undoneCount - 1];
}

/** Clamp a target index into the row's own group. */
export function clampMove(done, from, to) {
  const [lo, hi] = moveBounds(done, from);
  return Math.max(lo, Math.min(hi, to));
}

/**
 * Where a dragged row lands, `dy` px from home: the furthest row in its group
 * whose midpoint the dragged row's leading edge has reached — its bottom edge
 * going down, its top edge going up. Edges, not the centre, so rows of
 * different heights still swap at the clamp. `rows` are `{ top, height }`
 * boxes measured before the drag began.
 */
export function dropIndex(rows, done, from, dy) {
  const [lo, hi] = moveBounds(done, from);
  const top = rows[from].top + dy;
  const bottom = top + rows[from].height;
  const mid = (i) => rows[i].top + rows[i].height / 2;
  let to = from;
  for (let i = from + 1; i <= hi; i++) if (bottom >= mid(i)) to = i;
  for (let i = from - 1; i >= lo; i--) if (top <= mid(i)) to = i;
  return to;
}

/** How far (px) the dragged row travels to sit at `to`, rows touching. */
export function travel(rows, from, to) {
  if (to > from) {
    return rows[to].top + rows[to].height - (rows[from].top + rows[from].height);
  }
  return rows[to].top - rows[from].top;
}

/**
 * How far the rows passed by a drag slide: the dragged row's height plus the
 * gap between rows (0 here — each row's wrapper holds its card's margin; the
 * web FE's header cards are spaced).
 */
export function rowPitch(rows, from) {
  const gap = rows.length > 1 ? rows[1].top - (rows[0].top + rows[0].height) : 0;
  return rows[from].height + Math.max(0, gap);
}

/**
 * How far (px) row `i` slides to make room while row `from` sits at `to`:
 * the rows it passed shift one dragged-row height the other way.
 */
export function rowShift(i, from, to, draggedHeight) {
  if (from < to && i > from && i <= to) return -draggedHeight;
  if (from > to && i >= to && i < from) return draggedHeight;
  return 0;
}

/**
 * The priority to send for "row `from` now sits at index `to`": the priority
 * of the task currently at `to`. The server shifts the neighbours, so moving
 * up lands just above that task and moving down just below it.
 */
export function targetPriority(priorities, to) {
  return priorities[to];
}
