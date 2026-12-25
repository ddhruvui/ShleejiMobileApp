/**
 * The app's pages, and the views inside each (mirrors TaskAtHandFE
 * `src/pages.ts`). Every feature lives on exactly one page: related ones are a
 * tab apart instead of ten menu items away. `icon` is the Ionicons pair for the
 * tab bar: [selected, not selected].
 */
const single = (key, label) => [{ key, label }];

/** The five pages of every day, always in reach on a phone. */
export const MAIN_PAGES = [
  {
    key: "today",
    label: "Today",
    icon: ["sunny", "sunny-outline"],
    description: "",
    views: single("today", "Today"),
  },
  {
    key: "tasks",
    label: "Tasks",
    icon: ["checkbox", "checkbox-outline"],
    description: "Choose what comes next.",
    views: [
      { key: "todo", label: "To do" },
      { key: "projects", label: "Projects" },
      { key: "lists", label: "Lists" },
    ],
  },
  {
    key: "goals",
    label: "Goals",
    icon: ["footsteps", "footsteps-outline"],
    description: "Why you do it. Every kept day is a bead that stays.",
    views: [
      { key: "goals", label: "Goals" },
      { key: "dreams", label: "Dream Board" },
      { key: "counter", label: "Counter" },
    ],
  },
  {
    key: "insights",
    label: "Insights",
    icon: ["analytics", "analytics-outline"],
    description: "What your days are telling you.",
    views: [
      { key: "patterns", label: "Patterns" },
      { key: "alltime", label: "All time" },
      { key: "coach", label: "Coach" },
    ],
  },
  {
    key: "journal",
    label: "Journal",
    icon: ["book", "book-outline"],
    description: "Close the day, and set up tomorrow.",
    views: single("journal", "Journal"),
  },
];

/** The quieter ones, below the line (under "More" on a phone). */
export const MORE_PAGES = [
  {
    key: "people",
    label: "People",
    icon: ["people", "people-outline"],
    description: "Dates to remember and people to call, soonest first.",
    views: single("people", "People"),
  },
  {
    key: "away",
    label: "Time away",
    icon: ["airplane", "airplane-outline"],
    description: "Trips and on-call on one calendar.",
    views: single("away", "Time away"),
  },
  {
    key: "reminders",
    label: "Reminders",
    icon: ["notifications", "notifications-outline"],
    description: "What you would gain, at the right moment.",
    views: single("reminders", "Reminders"),
  },
];

export const PAGES = [...MAIN_PAGES, ...MORE_PAGES];

export const pageOf = (view) =>
  PAGES.find((p) => p.views.some((v) => v.key === view));
