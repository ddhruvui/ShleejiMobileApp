/* Drag-to-reorder arithmetic for every reorderable list — the pure part of
   `components/ReorderableList`, kept apart so it can be unit-tested. Mirrors
   the web FE's `src/utils/reorder.ts`.

   The one rule: a row moves only within its **group** — the run of
   neighbouring rows that share its group key. A header's tasks group by
   `done` (undone above done, the line the backend keeps); Today and By Date
   group by header; goal steps by started/pending; project tasks by dated /
   undated / done. A list with one key everywhere has no barrier at all. */

/** Inclusive index range row `index` may move within — its own group. */
export function moveBounds(groups, index) {
  let lo = index;
  let hi = index;
  while (lo > 0 && Object.is(groups[lo - 1], groups[index])) lo--;
  while (hi < groups.length - 1 && Object.is(groups[hi + 1], groups[index])) hi++;
  return [lo, hi];
}

/** Clamp a target index into the row's own group. */
export function clampMove(groups, from, to) {
  const [lo, hi] = moveBounds(groups, from);
  return Math.max(lo, Math.min(hi, to));
}

/**
 * Where a dragged row lands, `dy` px from home: the furthest row in its group
 * whose midpoint the dragged row's leading edge has reached — its bottom edge
 * going down, its top edge going up. Edges, not the centre, so rows of
 * different heights still swap at the clamp. `rows` are `{ top, height }`
 * boxes measured before the drag began.
 */
export function dropIndex(rows, groups, from, dy) {
  const [lo, hi] = moveBounds(groups, from);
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

/* ── Two columns of pictures ──
   Each item goes under the shorter column, so moving one can send others
   across. A drag therefore lays the whole grid out again for every place the
   item could land, and picks the one nearest the finger. */

/**
 * Where each item sits: its column (0 or 1) and its top. The column is chosen
 * by `sizes` (known before anything is drawn), the top adds up the `heights`
 * measured on screen.
 */
export function masonry(sizes, heights = sizes) {
  const filled = [0, 0];
  const tops = [0, 0];
  return sizes.map((size, i) => {
    const column = filled[0] <= filled[1] ? 0 : 1;
    const top = tops[column];
    filled[column] += size;
    tops[column] += heights[i];
    return { column, top };
  });
}

/** `masonry` once item `from` has moved to `to`; slots stay in the old order. */
export function masonryAfterMove(sizes, heights, from, to) {
  const order = sizes.map((_, i) => i);
  order.splice(to, 0, order.splice(from, 1)[0]);
  const laid = masonry(order.map((i) => sizes[i]), order.map((i) => heights[i]));
  const slots = [];
  order.forEach((i, at) => {
    slots[i] = laid[at];
  });
  return slots;
}
