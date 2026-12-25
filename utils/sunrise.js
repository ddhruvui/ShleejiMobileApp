/**
 * The sunrise over every page: one bead per thing due today, a sun that climbs
 * one bead per tick, and the line of words beside it. Mirrors TaskAtHandFE's
 * `src/utils/sunrise.ts` — change both together. A place in the sky ({x, y})
 * is a percentage from the left and from the bottom.
 */

/** Where the sun waits before the first tick, just behind the hills. */
export const DAWN = { x: 6, y: 26 };
/** Where it rests on a day with nothing due. */
export const FREE_DAY = { x: 55, y: 60 };

/** The i-th bead's place on the arc the sun climbs. */
export function beadPoint(i, total) {
  const along = total < 2 ? 1 : i / (total - 1);
  return {
    x: 14 + 82 * along,
    y: 44 + 34 * Math.sin((along * Math.PI) / 2),
  };
}

/** The sun sits on the last bead lit. */
export function sunPoint(done, total) {
  if (total === 0) return FREE_DAY;
  if (done === 0) return DAWN;
  return beadPoint(Math.min(done, total) - 1, total);
}

/** How warm the sky is, 0 (before dawn) to 1 (day complete). */
export function skyWarmth(done, total) {
  if (total === 0) return 0.6;
  return Math.min(1, done / total);
}

/** Today's line under the title. */
export function skyLine(done, total) {
  if (total === 0) return "Nothing is owed today.";
  const left = total - done;
  if (left <= 0) return "Everything you planned is done.";
  return done === 0
    ? `${left} to go. One tick starts the sunrise.`
    : `${left} to go. The sun moves with every tick.`;
}

export const plural = (n, word, many = `${word}s`) =>
  `${n} ${n === 1 ? word : many}`;

/** "3 habits and 2 other things" — what today adds up to. */
export function dayTally(habits, others) {
  const parts = [
    habits > 0 && plural(habits, "habit"),
    others > 0 && plural(others, "other thing"),
  ].filter(Boolean);
  if (parts.length === 0) return "";
  // A project day with few habits is still a big day
  return (
    parts.join(" and ") +
    (others >= 3 && habits < 3 ? ". A big work day counts too." : "")
  );
}

/** Streaks that stop the page for a moment; 3 is only marked in the row. */
export const MOMENT_STREAKS = [7, 14, 21, 30, 66, 108];

/** The moment a habit's streak earns by reaching `days`, or null. */
export function streakMoment(name, days) {
  const i = MOMENT_STREAKS.indexOf(days);
  const later = days > 108 && days % 108 === 0;
  if (i < 0 && !later) return null;
  const next = later ? days + 108 : (MOMENT_STREAKS[i + 1] ?? 216);
  return {
    title: `${days} days of ${name}`,
    text: `You kept it going. Next stop: ${next}.`,
    action: "beads",
  };
}

/** The moment a project earns when its last step is ticked. */
export function projectMoment(project, steps, early) {
  return {
    title: `${project.name} is finished`,
    text: `${steps === 1 ? "Its one step is" : `All ${steps} steps are`} done${early ? ", the last one early" : ""}. It stays with you.`,
    action: "shelf",
    projectId: project._id,
  };
}

/** One mala: a habit's beads out of 108, and how many malas came before. */
export function malaOf(beads) {
  if (beads <= 0) return { lit: 0, full: 0 };
  const full = Math.floor((beads - 1) / 108);
  return { lit: beads - full * 108, full };
}
