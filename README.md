# Shleeji

Expo / React Native mobile app for TaskAtHand. It has the same pages as the web
app, in a tab bar at the bottom:

| Page | Its job | What is on it |
| --- | --- | --- |
| **Today** | Do | What is due today, what is done, and what is coming up |
| **Tasks** | Choose | **To do** (headers and tasks), **Projects**, **Lists** (reusable bundles, stored as events) |
| **Goals** | See why | **Goals** (habits, 108 beads, finished projects), **Dream Board** (pictures, affirmations, dreams to try), **Counter** |
| **Insights** | Learn | **Patterns**, **All time**, **Coach** |
| **Journal** | Close the day | One page per day, tomorrow's first task, and the month |
| **More → People** | | Birthdays and anniversaries, and people to call |
| **More → Time away** | | Trips and on-call on one calendar |
| **More → Reminders** | | When the phone reminds you, and how |

**One sunrise runs through every page.** Each thing due today is a bead on an
arc; doing it lights the bead and lifts the sun. Away from Today, a **Next** bar
under the sunrise ticks the next task without going back. The tab bar shows how
much is open, a check when the day is complete, and a dot on **More** while you
are on call or on vacation.

**Nothing you finished is ever lost.** Every day a habit was kept is a bead that
stays, finished projects move to a shelf in Goals, and **Start fresh** in
Insights only starts new streaks.

On Android the back button goes to Today first, then leaves the app.

## Design

The app shares one design system (`theme/` tokens + the `components/ui/`
kit), so every tab looks and behaves the same way:

- **Look** — a calm canvas with rounded cards, off-white by day and deep blue by
  night, one deep teal
  brand colour for everything you can tap, and saffron and gold kept for
  progress (the sun, beads, streaks). **More → Theme** picks
  System (the same as your phone), Light or Dark, in the web app's colours; the
  choice stays on this phone. Semantic colours mark
  meaning: red for overdue/destructive, green for done/called, blue for info
  (vacation).
- **Sunrise** — heads every page with its name and one line about the day; tall
  on Today, slim elsewhere. Handwritten words use the phone's own handwriting
  font.
- **Tab bar** — a floating pill bar; every tab shows its name.
- **Rows** — tap a row to open it (edit), tick its checkbox to complete it,
  and use its **"⋯" button (or a long press)** for everything else: move up /
  down, rename, set days, delete. Disabled moves stay visible but greyed out,
  so the started/pending and dated/undated barriers are still explained in
  place. **Everything that can be reordered moves by its grip instead** —
  tasks, headers, Today rows, By date rows, goal steps, project tasks, event
  tasks, calls, and the goal, project and event cards (⋮⋮, `drag-vertical`, left
  of the checkbox): press it and drag; the other tasks slide out of the way,
  the list stops scrolling while you drag, and the drop saves once. A drag
  stops at the done/undone line. Screen readers get **Move up** / **Move
  down** actions on the grip, offered only where the move is allowed.
- **Forms are bottom sheets** — they slide up from the bottom (thumb reach),
  can be dragged down to dismiss, and put Cancel and the main action in large
  buttons at the bottom. **Irreversible confirmations** (delete, reset) stay
  centred dialogs on purpose.
- **Dates read like words** — due chips say *Today*, *Tomorrow* or
  *Overdue · 11/07* (red); one-time date pickers offer *Today / Tomorrow /
  Next Mon* shortcuts.
- **Loading, empty and error states** — skeleton placeholders while loading,
  an empty state with a one-tap call to action, and a Retry on load failure.
  A load failure only blocks Today and To do — the tab bar, banners and every
  other page keep working. Failed actions show a dismissible
  "Action failed: …" banner; a form sheet whose save fails stays open with
  your draft and shows the error inside it, so you can retry — every form,
  Todo, Goals, Projects, Events and Life Events included. Delete
  confirmations do the same (the dialog stays open with the error inside), and
  add "This can't be undone." A failed reorder keeps its banner after the list
  reloads.
- **Journal paper** — the Journal page uses its own ink-on-paper tokens
  (`paper*`, `ink*` colours, `type.journal*`, `JOURNAL_LINE` 32pt ruling,
  `JOURNAL_MARGIN`) so lines sit on ruled lines with a red margin.
- Touch targets are at least 44pt and icon-only controls carry accessible
  labels.

Colours, pages and wording match the web app. Only on the phone: the tab bar
with **More**, bottom sheets, tapping a row to edit it, the date shortcuts, and
the Today / Tomorrow / Overdue chips.

Talks to the TaskAtHandBE API. **Which backend is decided by the bundle, never
by editing a file** (`api/config.js`):

| How the app is running | Backend | Data |
| --- | --- | --- |
| Expo dev server (`npm start`, `npm run android\|ios\|web`) | local test backend, `http://localhost:3012` (`http://10.0.2.2:3012` on the Android emulator) | `-Test` collections |
| Published (`npm run publish[:prod]`, `npm run build:*`, `expo export`) | `https://task-at-hand-be.vercel.app` | production |

The switch is React Native's `__DEV__` flag, so a published bundle cannot point
at a local backend and the dev server cannot point at production — there is
nothing to change before a commit or a publish.

## Features

- **Headers & Tasks** — create, rename, reorder (drag the grip), delete headers; add tasks with
  notes and an optional ECD (one-time date, or recurring by day of week /
  month / year); toggle done, edit, reorder (drag the task's grip — one save
  per drop, never across the done/undone line; in By date a task moves only
  among its own header's tasks),
  delete. **Headers move like tasks**: drag a header by the grip left of its
  name (one save per drop; screen readers get Move up / Move down on the
  grip). **Headers fold like Events cards**: the chevron at the far right of
  the header (after "⋯") — or a tap on the header's name — collapses it to a
  one-line preview of its open tasks and expands it again. By date groups,
  goals, projects and events fold the same way, and everything starts open.
  Deleting a task or changing its date is ordinary planning: neither asks why,
  and neither ever counts in Insights or the AI coach's report. A task row is
  one line — the due badge
  left of the name (recurring tasks show only "Repeats", or "Today" when due,
  never the days), then the streak — with a second line only for notes, shown
  with their bold / underline. Names and notes are shown **in full** (wrapping,
  never cut off), on project task and goal step rows too, as on the web. **Notes can be styled** in the add/edit sheets
  (and a project task's sheet): select text and tap **B** or **U** to wrap it
  in `**bold**` / `__underline__` markers, or tap again on wrapped text to
  remove them; a **Preview** under the field shows the result. It's the same
  markup the web app's notes editor writes, so both clients show the same
  formatting. Tap a
  task to edit it; the edit sheet of a task owned by a goal or project says so
  at the top ("From a goal" / "From project <name>"). Its "⋯" menu
  has Edit, **Copy task** and Delete (moving is the grip's job). Copy task replicates
  the task: it opens the Add task sheet for the same header prefilled with
  its name, notes and due date/schedule — edit anything, then Add task
  creates a new task (the original is untouched). A goal's habit under "One
  Step At A Time" has no Copy task (its goal links to it by name). A header's "+" adds a task (so does
  tapping an empty header's "No tasks yet — add one!") and its
  "⋯" menu has Rename and Delete (moving is the grip's job). **Let AI word
  it**: the box at the top of Add task (also a project's) takes a rough description ("call plumber
  tmrw abt tap") and fills in the name and notes, with "tomorrow" written as a
  date. Both stay editable, **Undo** brings back what was there, and nothing is
  saved until Add task
- **To do** has a **View by** dropdown: **Headers** (the default) or **Date**
  (open tasks grouped by calendar date under *Today*, *Overdue* and *Upcoming*
  labels, recurring tasks surfacing under today when due, "No date" last; each
  card is tagged with its header's name, since the groups mix headers). Above
  the list, **alerts** speak up when four or more steps are due on one day
  (**Spread them out** gives them days up to it) or office work is due while
  you are on call.
- **Today** (the page the app opens on) — one flat list of the open tasks that
  need doing today or earlier: undone tasks dated today or in the past, plus
  recurring tasks due today. Each row is just a grip, a checkbox and the task
  name, in the todo's own order. Ticking one marks it done at once (put back if
  the save fails): the row stays checked for a moment, then moves to **Done
  today**, where only its **Undo** button undoes it. Work finished early shows there too. A done
  habit offers **a detail** ("apple", "chapter 4") that goes beside it in the
  Journal, and Dhun offers its **count**. A habit's row shows its streak, unlit
  until it is ticked, with the next target ("3 days to 7"). Ticking the last
  one turns the page into the day's summary, with every streak that grew and
  the way to Goals and the Journal. **+** adds a task for today under a header
  you pick. Below the list: an affirmation (tap for another), **Coming up**,
  the habits kept this week (a made-up day counts as kept; vacation days are
  left out), your quote, and the "Restarted from <date>" line after a fresh
  start. If last night's Journal picked a first task, Today starts with it.
- **Moments** — a streak reaching 7, 14, 21, 30, 66 or 108 days, or a finished
  project, shows one card at the top of the page with the way to its beads or
  the shelf. Smaller ticks stay quiet, so these keep their meaning.
- **Lists** (Events) — reusable task bundles (e.g. "Burger Night" with its shopping
  list), shown as an expandable list in your own order (same as the web app;
  drag a card's grip to move it): each card has the
  grip, a select-all checkbox for its tasks (a dash while only some are
  ticked), the event name, the same count pill as a Todo header, a
  calendar, a "+", a one-line preview when collapsed, and the
  expand/collapse chevron at its far right; its "⋯" menu has Edit (rename
  only) and Delete. An expanded card shows its tasks as checkbox rows (no
  numbering; each with a grip to reorder the event's list and a trash to
  delete it — the last task can't go, an event keeps one). The "+" adds a
  task to the end of the event's list. The calendar adds just the ticked
  tasks and is disabled until one is ticked.
  The first event starts open, and an event you add, rename or add to opens.
  The calendar opens a sheet that only asks for the date (Today / Tomorrow /
  Saturday shortcuts and a date picker, with the ticked tasks on one line);
  confirming adds them, dated for the chosen day, under a header named after the event (reused if it already exists, so
  later additions join it). The success notice has a "View in todo" link that
  opens To do, and the ticks clear once added. (The web app can
  also tick a run of rows by press-and-drag with a mouse; on the phone a drag
  would fight scrolling, so rows tick by tap.)
  Templates are never consumed, so an event can be scheduled again and again
- **People: dates to remember** (Life Events) — annually recurring dates (e.g.
  "Wife's birthday" on 7 Mar), **soonest first**, with how long is left. Each
  row shows its day, the name and an "in todo" badge while this year's task is
  linked; tapping a row edits it. The day becomes a checkbox only while that
  task is linked or on the date itself: last year's tick says nothing about the
  next one. Every year on the event's day, the
  **backend cron** adds a one-time date task named after the event to the
  todo under an "Events" header (reused if it already exists) and links it.
  The two views stay in sync both ways: toggling done on either side flips
  the other, renaming either side renames the other (only the name — the
  annual date is never moved by rescheduling this year's todo task), and
  deleting the todo task (or its header) unlinks the event without touching
  its done state. Add/edit uses a month + day picker (Feb 29 allowed; the
  cron fires it on Feb 28 in non-leap years) producing the "D/M" date.
  Deleting a life event keeps this year's todo task; when the nightly cron
  deletes the done todo task it marks the event done and clears the link —
  the event itself is never deleted and fires again next year
- **Goals** — each goal says **why** you do it: its pictures from the Dream
  Board in the same two columns, its habits with their **108 beads** (each kept day lights
  one; none is ever taken back), and once a month the question "is the goal
  itself closer?". Finished projects stand on a shelf below, where one can be
  opened again. Goals are long-term aims (e.g. "Improve Health") broken into small
  steps/habits ("Wake up at 6", "Have 1 fruit a day"), listed in the order you
  want to build them. Steps render as todo task rows and are added the same
  way: a `+` on the goal heading opens an add-step dialog that appends one
  step, just as `+` on a todo header adds a task. A step is either paused
  (unchecked, "Not started") or **under progress** (checked, "↻ Daily" /
  "↻ Mon, Wed, Fri"); the checkbox toggles between them. Checking it opens a
  day picker (whole week by default, with Every day/Weekdays/Weekends presets,
  at least one day required) and creates a recurring task on those weekdays
  under a todo header named "One Step At A Time" (reused if it already
  exists), kept for life; unchecking removes that task (the days are kept for
  the next start) and returns the step to the backlog. An under-progress
  step's "⋯" menu also has **Set days** to reschedule the habit later — the
  only way in, since the todo locks a goal-managed task's schedule — which
  rewrites the task's ECD to match, and the row carries a **streak badge**
  (a saffron flame with the count) read from
  `GET /insights/stats`. The nightly archive only records a result on days the
  habit is due, so the streak counts scheduled days only: an untouched Tuesday
  can't break a Mon/Wed/Fri habit. **The habit's task under Tasks shows
  the same badge** (in the header list and in By Date), so the streak is
  visible where the habit is actually ticked off, not only in the Goals view.
  A streak of zero shows no flame. The nightly run scores a day after it ends; until then the app adds today's
  tick itself, so the number grows the moment the habit is ticked. **Missed a day?** While the habit's latest day is a miss, its todo
  row shows a "Missed Mon · make up to keep 🔥 N" hint and its "⋯" menu
  starts with **Make up Mon**: do an extra session, confirm, and the streak
  keeps going (`POST /tasks/:id/makeup`, same rules as the web app — only the
  latest missed day, never a vacation day, never two misses in a row; the day
  then counts as kept). Ticking that habit done — on **Today**, the task list or By date — asks
  a plain question first: **Did you do yesterday's too?** — **Yes, I did
  both** keeps the streak, **No, just today** only ticks it (the miss can only
  be covered until midnight). On **Today** a habit's row also shows its 🔥
  streak and, while that day is open, **Do it twice today to save this streak**. A progress line and bar under the goal name (e.g. "1 of 4 under
  progress") track how many steps are running. Goals are ordered by dragging
  the grip in the goal's title row (a server-side contiguous priority, like
  headers and projects), each step has a grip to reorder it and its "⋯" menu
  has Delete — deleting an under-progress step
  removes its task too, so the todo never keeps an orphan habit.
  Under-progress steps always sort above the pending backlog (starting a
  step lifts it into the top group) and a grip move never crosses that
  boundary, mirroring the todo's undone-above-done barrier. The
  two views stay in sync both ways: deleting the daily task from the todo —
  or the whole "One Step At A Time" header — pauses the matching step(s)
  automatically. Because the goal links to its task by name, editing a task
  under "One Step At A Time" locks the name and schedule fields (notes and
  done stay editable) so the link can't drift. A goal's name and its initial
  step list are set when it is created; there is no goal-level edit, so
  steps are managed individually afterwards
- **Projects** — a card shows the **next step** first, with the rest one tap
  away; finishing the last one offers to put it on the shelf. Long term projects (e.g. "Automated Stock Market") broken
  into ordered tasks/steps ("get data from EODHD", "get data from Nasdaq",
  "deploy to cpu"). Projects are ordered by dragging the grip in the
  project's title row (header-style priority) and each project's tasks are added, edited,
  reordered (by their grip), completed, copied and deleted with the same interactions as the todo
  (**Copy task** in a task's "⋯" menu opens Add task prefilled with its name,
  notes and date, to tweak and add as a new task) —
  done tasks always drop to the bottom, **dated tasks always sit above the
  undated ones** (a step with a date is already committed to the todo, so it
  outranks the backlog), and moves never cross either barrier. Each task can carry free-text **notes** (shown under
  the task name), just like a todo task. Giving a task a **date** mirrors it
  into the todo as a one-time date task under the project's own header
  (created on demand and kept in the projects' order by the backend), and
  the task's notes are mirrored onto that todo task (no placeholder note: the
  todo task's edit sheet names the project instead); a progress line and bar (e.g. "1/3 done") track
  completion.
  The two views stay in sync both ways: toggling done on
  either side flips the other, editing the todo task's name, date or notes
  updates the project task (clearing the date sets it to none there, and the
  legacy "Step towards …" placeholder note older tasks carry mirrors back as
  empty), reordering on
  either side mirrors the relative order of linked tasks on the other,
  deleting the todo task (or its header) unlinks the project task (clearing
  its date), removing a task's date removes its todo entry, and renaming
  the project renames its todo header. The project-derived todo headers are
  kept in the projects' priority order — a project ranked above another has
  its todo header above the other's — placed as a contiguous block starting
  just below the topmost existing header (at priority 1), or at the very top
  (priority 0) when the todo has no other headers; moving a project up/down
  re-sorts its todo header to match.
  When the todo task is done and the backend's nightly cron deletes it, the
  project task is marked done and **retained in the project** as a
  completed step (its date is kept for the record)
- **Counter** — for numbers another program counted; nothing is tapped or timed
  here. A day takes two separate, optional numbers: one to **add to the count**,
  as often as you like, and your **10-minute average**. Every number is added to
  that day, never put in place of an earlier one. Only the second goes
  into the overall average, so a long day never changes it, and days without a
  count never pull it down. Totals add up per month and for all time, shown as
  malas of 108 and the count left over ("68 malas, 56 counts"); the average
  stays one whole number. Every count is listed and can be deleted. Saved in the backend, shared with the web,
  and untouched by a fresh start. If the old tap counter left a total on the
  phone, the page offers to save it.
- **Dream Board** — pictures of where your goals lead, the same board as on the
  web. A picture goes straight from the phone to ImageKit. The
  **pencil** beside "+" starts and stops edit mode: each picture gets a grip at
  its top left to drag it to another place, in either column, and a bin at its
  bottom right to delete it. Outside edit mode, tap one for the full screen:
  swipe or use the arrows at the sides to turn to another, choose the goal it
  belongs to, and tap the picture (or go back) to close it. **Every picture is also kept
  on the phone**, so the board and full screen work without a network. The phone
  and the board are synced when the app starts, when you pull to refresh and when
  the page opens. **Pictures that are not uploaded yet stay on the phone**, marked
  "Only on this phone", and are tried again at every sync (or at once with
  "Upload"); one leaves the phone's own list only after its upload worked.
  Choosing a goal for a shared picture, moving it or deleting it needs a
  connection. Under it, your **affirmations**
  and **dreams to try**, which can become a project. The screen stays awake here.
- **People: calls** — who to ring twice a month or monthly; check off who you've
  called and drag a grip to reorder within a section. The backend unchecks
  biweekly people on the 15th and everyone on the last day of the month.
- **Journal** — one page per day, written by hand: **Habits** and **Achieved
  Today** as "–" pointers, plus free-form **Notes**. Every page starts blank. Tap
  a line to edit it; Return adds the next pointer, backspace on an empty one
  removes it, and the **×** deletes a written line. While editing, the toolbar
  moves a line in under the one above ("1.", then "a.") or out again, and styles
  selected text with **B / U / S**. Arrows, **Today** or a swipe turn the page;
  tapping the date goes to the month below, where a longer bar means more habits
  kept, and any day opens its page. It saves by itself, one save at a time
  (**Saving… / Saved** beside the day); **a page that could not be saved is kept
  and sent again** when you next open its day. Habits you tick are added to that
  day's Habits, and overnight the backend adds a summary of everything else to
  Achieved Today. At the end: **what made today work**, and what **tomorrow
  starts with** and when, which tops Today in the morning.
- **Time away: the calendar** — trips, on-call days and due tasks on one month;
  tap a day to see what is on it.
- **Vacation** — periods you booked off. Each vacation is a start and an end
  date, **both inclusive** (the day you leave and the day you get back are both
  vacation days) and both required, which is what lets a trip be booked months
  ahead. Ranges can't overlap; a trip can be edited afterwards (forgot to book
  it, came home early) or deleted (tap a row to edit, "⋯" for Edit/Delete).
  Rows show the length, whether the trip is past/upcoming/on now, and a
  **Tasks** button expands a **re-date list**: the undone one-time
  dated tasks that fall inside the window, each with **Pick a new date**: a
  sheet ("Move "<task>"") that defaults to the first day back and lets you
  pick any other day. Repeating tasks aren't listed: they can't be moved without
  changing their schedule, so the backend excuses those days instead. **An
  active vacation shows a banner on every page** (except Time away, which has its own fuller one) (booking time off and
  forgetting is the failure mode this feature actually has), and **daily
  reminders are silenced** for booked days — straight away for a trip booked,
  moved or cancelled here, and pull-to-refresh picks up vacations and on-call shifts changed on the web
- **On-call** — your on-call shifts (date, start–end, primary or secondary),
  **kept separate: they never change a task**. While a shift is running the
  **More tab carries a red live dot** (a blue one while you're on vacation). One agenda of the upcoming
  shifts (tap to edit, "⋯" for Edit/Copy/Delete, **primary with a solid red edge,
  secondary a dashed one**, shifts that end on a later day marked "+1", "+3" …) with the **off-call gaps spelled out
  between them** — "Not on call from Mon 11/16 10 PM to Tue 11/24 9 AM ·
  7d 11h" — instead of paging week by week. Back-to-back or overlapping
  shifts count as one stretch of cover, and **shifts on consecutive dates get
  no "Not on call" row for the night between them** (a gap inside one day
  still shows); when you're free right now it opens
  with "Not on call now · until …", and it ends with "Nothing scheduled
  after …". **Times read on the 12-hour clock** ("9:30 PM – 6 AM +1"); shifts
  are still stored as `HH:mm`. **A shift can span days** — one continuous
  shift such as Fri 6 PM → Mon 9 AM: the sheet has **Starts** and **Ends** date rows (a new
  start moves the whole shift and keeps its length; a later end makes it
  multi-day), and the card reads "Fri, Dec 18 → Mon, Dec 21 · 2d 15h". The
  "+" opens a bottom sheet
  whose quick-add field (with a hint while empty) takes the shorthand `11/16 10am-10pm` or `11/16 10-22` (add `s` for
  secondary; `10pm-6am` runs past midnight; `24` is a legal 24-hour end;
  `12/18-12/21 6pm-9am` for several days) and fills the type, date and time
  fields — Start and End take "10 PM", "9:30 am" or "22:00". A new shift
  starts at **10 AM–10 PM**; Primary is the default. **Copy shift** in a
  shift's "⋯" menu opens the same sheet with its start/end, type and note
  filled in and the date set to the day after it (a multi-day shift keeps its
  length) — pick the new date and Add to replicate it. Ended shifts disappear
  the minute they end and the backend deletes them overnight — there is no
  past list (a multi-day shift is kept while it runs). **A running shift shows an "on call now · until … · Xh left" banner above every
  page.** Same behaviour as on the web
- **What vacation changes** — it's a lens on the history, not a pause button:
  the backend cron runs unchanged, and anything ticked off while away still
  counts. What changes is how the archive is read — a missed day on vacation is
  *paused*, not missed (out of completion rates and per-weekday miss counts),
  slippage has the days away subtracted from it, and a call period is only excused when a trip
  swallowed ≥80% of it. **Streaks restart on return rather than spanning the
  break.** While away, the Insights numbers freeze at the day before departure
  and coach reports are skipped entirely; the first report back opens with a
  restart plan
- **Insights** — habit stats and AI coaching from the backend archive, in three
  views. **Patterns**: which weekdays slip, one small change to try (a smaller
  version of a habit on its hard day), the habit cards and today in words.
  **All time**: everything ever kept, by month and by habit. **Coach**: the
  latest report and every earlier one. In detail:
  - Habits heading: how many habits, and the window the rates cover
    ("Last 28 days")
  - Habit cards: completion %, current/best streak, the **all-time** number of
    times the habit has been done, and a dot row of recent scheduled days
    (habits = tasks scheduled by day of week). The dots have three states — hit,
    miss, and a hollow **paused** pip for a vacation day, which is neither.
    **Tap the dot row** to list each day with what happened ("Sun 1 Nov — done",
    "made up the next day", "on vacation — not counted", "missed"); screen
    readers hear the same list on the row. A card also names how many vacation
    days were excluded
  - Task stats: one-time completions, how many landed on or before their
    planned date (finishing early or on the day counts as on time), the average
    slip past the planned date when some ran late
  - Coach: the latest AI report (summary, on track / slipping, task insights,
    procrastination flags, calls to make, suggestions) with a "Generate now"
    button — "Calls to make" appears only for reports generated after the
    Calls feature. The backend generates a report on its own **once per day**;
    "Generate now" is not limited by that, except while on vacation, when
    reports are paused and the button is disabled ("Paused while you're on
    vacation")
  - Journal: what you got done **today**, grouped by project/header — each
    group an underlined "Name:" heading with its lines below, like a page of
    the journal. It lists the one-time tasks ticked done today (habits left
    out), and AI writes them up **on its own** as a few short plain-language
    past-tense lines per project from each task's name and notes ("Reached out
    to Olena and BAL about premium processing"). The write-up is stored, so it
    shows at once next time; it is rewritten when you have ticked off more
    since, and **Refresh** rewrites it on demand. The copy button puts what is
    shown on the clipboard as plain text ("Name:" with "- " lines). Once the day is over the nightly run
    adds it to that day's Journal page, under Achieved Today
  - **Start fresh** (Patterns): starts new current streaks from today and
    **deletes nothing** — beads, counts, history, reports and the Journal all
    stay (`POST /restart`). It asks first, and Today then shows the "Restarted
    from <date>" line
  - A vacation notice when relevant: that the numbers are frozen and as of which
    day, a welcome-back line after a trip, or how many vacation days in the
    period were excluded from the rates
- **Reminders** — up to three local notifications a day, worded by what you would
  gain: **morning** ("5 small wins today", starting with what last night's
  Journal picked), **afternoon** ("2 left, and the sun is up") and **evening**
  ("One more keeps your 12-day streak"), the last only while a streak is still
  open. Each has a switch and a time on the Reminders page, shared with the web
  app (8:30 AM, 4 PM and 8 PM to start with, the phone's local time). Nothing is
  sent when nothing is left, or on a booked vacation day.

### How reminders work (`utils/reminders.js`, `utils/notifications.js`)

- Notification content is fixed at scheduling time, so the schedule is
  refreshed (next 3 days) every time tasks, streaks, vacations or the settings
  change. If the app isn't opened for 3+ days, reminders pause until the next
  open. The evening one is planned for today and tomorrow only: later streaks
  can't be known yet.
- The last settings read are kept on the phone, so a start without a connection
  still reminds you at your times.
- A booked day is skipped by the device's **local** day, while the backend
  measures the same range in UTC; they can disagree by a few hours at a
  boundary, which is the right trade for a reminder (better to fall silent an
  hour early than to nag on holiday).
- **Expo Go on Android does not support notifications (SDK 53+)** — the app
  detects this and silently skips scheduling there. Use a development or EAS
  build to test reminders on Android; iOS Expo Go shows local notifications.
- First launch asks for notification permission.

## Project Structure

```
Shleeji/
├── App.js                     # Safe area + Shell
├── pages.js                   # The pages and the views inside each (mirrors web src/pages.ts)
├── state/useAppData.js        # Shared data and every change to a todo task, with its syncs
├── state/dreamPhotos.js       # Dream Board pictures: kept on the phone, synced with the board
├── theme/useTheme.js          # System, light or dark: the choice and where it is kept
├── theme/index.js             # Design tokens: light and dark colours, type ramp, spacing, radii, shadows, tab-bar clearance
├── screens/
│   ├── Shell.js               # Sky, tab bar, banners, moments, pages and dialogs
│   └── JournalScreen.js       # One journal page per day: pointers + notes, B/U/S, page turns
├── components/
│   ├── ui/                    # UI kit: Sheet, ActionSheet, Button, IconButton, Checkbox, Chip,
│   │                          #   SegmentedControl, Dropdown, Badge, Card, Block, Choices, TextField, Banner,
│   │                          #   Skeleton, Empty/Loading/Error states, ProgressBar, Avatar,
│   │                          #   useKeyboardOverlap (Android keyboard padding, see Notes)
│   ├── TabBar.js              # Floating tab bar: five pages and More
│   ├── PageBoundary.js        # An error while drawing a page stays on that page
│   ├── PageScroll.js          # The scrolling body of every page (pull to refresh, keyboard)
│   ├── Sky.js  Pop.js         # The sunrise with its beads and the Next bar
│   ├── Moment.js              # A milestone or a finished project, shown once
│   ├── Mala.js                # A habit's 108 beads
│   ├── MonthCalendar.js       # The month grid of the Journal and Time away
│   ├── TaskSuggestBox.js      # The AI box of Add task, todo and project: a description in, a name and notes out (mirrors web TaskSuggestBox)
│   ├── NotesField.js          # Task notes field: B / U toolbar (toggleMarker) + formatted preview
│   ├── FormattedText.js       # **bold** / __underline__ / ~~strike~~ markup as nested <Text> (notes, journal)
│   ├── JournalMonth.js        # The month under the page: a bar per day, longer the more was kept
│   ├── JournalEvening.js      # What made today work, and tomorrow's first task
│   ├── TaskCard.js  AddTaskModal.js  EditTaskModal.js
│   ├── ReorderableList.js     # Any list that reorders by row grips, rows kept within their group (PanResponder + Animated; mirrors web ReorderableList)
│   ├── CollapseToggle.js      # Expand/collapse chevron at the far right of a section (Tasks, By date, Goals, Projects, Events) + useCollapsedSections; mirrors web SectionToggle
│   ├── DragGrip.js            # The drag-vertical grip every reorderable row starts with
│   ├── TodayList.js           # Today view: task rows of what is due today/overdue, then Done today
│   ├── TodayAside.js          # Affirmation, coming up, habit week, fresh-start line
│   ├── TaskList.js            # To do: headers or dates, and the plan alerts
│   ├── HabitSheets.js         # A detail or a count beside a habit done today
│   ├── CountForm.js  CounterPanel.js  # The two numbers of a day; average, totals, history
│   ├── DateField.js           # Date and time rows with a picker
│   ├── NameSheet.js  PhotoSheet.js  # Small sheets: one name; the goal of a picture
│   ├── AwayCalendar.js        # Trips, on-call and due tasks on one month
│   ├── RemindersPanel.js      # Reminder switches and times
│   ├── MakeUpTickModal.js     # "Did you do yesterday's too?"
│   ├── CallsSection.js        # Biweekly/Monthly call list
│   ├── AddButton.js           # Shared icon-only "+" (right of the part it adds to)
│   ├── HeaderModal.js  ConfirmModal.js  EcdPicker.js
│   ├── PhotoTile.js           # One picture of the two-column grid (Dream Board, Goals)
│   ├── DreamBoard.js          # Pictures (shared, or still on the phone), affirmations, dreams to try
│   ├── AffirmationsList.js    # Daily affirmations list (backend-synced)
│   ├── AffirmationModal.js    # Add/edit (+ delete) affirmation sheet
│   ├── CallModal.js           # Add/edit call modal (name + biweekly/monthly)
│   ├── InsightsSection.js     # Patterns, All time and Coach
│   ├── VacationSection.js     # Vacation view (ranges + the re-date list)
│   ├── VacationModal.js       # Book/edit a vacation (two inclusive dates)
│   ├── RedateModal.js         # Move one task out of a vacation to a picked day
│   ├── OnCallSection.js       # On-call view (agenda of shifts + off-call gaps)
│   ├── OnCallModal.js         # Add/edit shift bottom sheet (quick add, type, times)
│   ├── EventsSection.js  EventModal.js  ScheduleEventModal.js   # Lists view
│   ├── LifeEventsSection.js  LifeEventModal.js                   # Dates to remember
│   ├── GoalsSection.js  GoalModal.js  AddStepModal.js            # Goals view
│   ├── StepDaysModal.js                                         # habit weekday picker
│   └── ProjectsSection.js  ProjectModal.js  ProjectTaskModal.js # Projects view
├── api/
│   ├── config.js              # which backend: dev server → local test, published → production
│   ├── client.js              # fetch wrapper
│   ├── headers.js  tasks.js
│   ├── affirmations.js        # /affirmations CRUD (daily affirmations)
│   ├── calls.js               # /calls CRUD (biweekly/monthly call list)
│   ├── events.js              # /events CRUD (reusable task bundles)
│   ├── lifeevents.js          # /lifeevents CRUD (annually recurring dates)
│   ├── goals.js               # /goals CRUD (habit backlogs)
│   ├── projects.js            # /projects CRUD (long term projects)
│   ├── vacations.js           # /vacations CRUD + /status + the re-date task list
│   ├── oncall.js              # /oncall CRUD (on-call shifts; never affects tasks)
│   ├── restart.js             # GET /restart (latest fresh start) + POST /restart
│   ├── counts.js              # /counts CRUD (day totals and 10-minute averages)
│   ├── photos.js              # /photos, and the direct upload to ImageKit
│   ├── dreams.js              # /dreams CRUD (dreams to try)
│   ├── reminders.js           # /reminders (switches and times)
│   ├── journal.js             # /journal/:date get/save/delete, range list
│   └── insights.js            # /insights/stats, /latest, /generate, /alltime, /history
└── utils/
    ├── ecd.js                 # ECD due-today/date-key helpers
    ├── today.js               # todayTasks / doneTodayTasks — which tasks Today lists (mirrors web utils/today.ts)
    ├── progress.js            # live streaks and beads, milestones, habit week (mirrors web utils/progress.ts)
    ├── sunrise.js             # where the sun and beads stand, the day's line, moments (mirrors web)
    ├── counts.js              # averages, totals, the words beside a habit (mirrors web)
    ├── patterns.js            # misses by weekday, the small change, smaller days (mirrors web)
    ├── photoFiles.js          # the picture files in the app's documents
    ├── planner.js             # calendar, coming up, plan alerts, spreading (mirrors web)
    ├── lists.js               # put a list's items in the todo under its header
    ├── reorder.js             # drag-to-reorder arithmetic: done/undone bounds, drop index, row shifts (mirrors web utils/reorder.ts)
    ├── restart.js             # Today's quote + "Restarted from …" line: date label, day count, encouragement (mirrors web utils/restart.ts)
    ├── daySummary.js          # Insights Journal groups and their plain text for Copy (mirrors web utils/daySummary.ts)
    ├── clipboard.js           # copyText — RN's built-in Clipboard, so no new native module (an EAS update stays safe on older APKs)
    ├── goalSync.js            # goal step ↔ todo sync + habit-day helpers
    ├── projectSync.js         # project task ↔ todo sync helpers
    ├── lifeEventSync.js       # life event ↔ todo sync helpers
    ├── journal.js             # journal date keys, day/week numbers, save body (mirrors web utils/journal.ts)
    ├── journalMarkup.js       # **bold** / __underline__ / ~~strike~~ markers + toggleMarker, for journal + task notes (mirrors web utils/journalMarkup.ts)
    ├── oncall.js              # on-call shift maths, quick-add parser, agenda + gap wording (mirrors web utils/oncall.ts)
    ├── reminders.js           # what each reminder says and when; cached settings
    └── notifications.js       # schedules them as local notifications
├── __tests__/                 # Jest + React Native Testing Library suites
└── jest.setup.js              # Global test mocks (AsyncStorage, safe area, icons, keep-awake…)
```

## Running

```bash
npm install
npm start          # Expo dev server (Expo Go)
npm run android    # or ios
```

The dev server only talks to the **local test backend on port 3012**, so start
that first (from TaskAtHandBE; `USE_TEST_DB=true` puts it on the `-Test`
collections):

```bash
PORT=3012 USE_TEST_DB=true node src/server.js
```

Without it every backed tab shows its load error — the dev server never falls
back to production. On a physical phone `localhost` is the phone itself: put the
Mac's LAN address in `.env.local` (git-ignored) as
`EXPO_PUBLIC_API_URL=http://<mac-ip>:3012` and restart `npm start`. That
variable is read by the dev server only; published bundles ignore it.

## Testing

```bash
npm test             # run every suite once
npm run test:watch   # re-run on save
```

Tests use `jest-expo` and React Native Testing Library and live in
`__tests__/`: the UI kit, the ECD/date helpers, the drag-to-reorder arithmetic (`reorder`) and list (`ReorderableList`, incl. drops after a reorder), the Today task filter (`today`), its progress and streak helpers (`progress`, `sunrise`), counts, patterns, the planner, reminders and their scheduling (`reminders`, `notifications`), the newer API modules (`api/board`, incl. the ImageKit upload), the restart line helpers and API (`restart`, `api/restart`), the habit-streak lookup (`goalSync`), the journal markers, date helpers and API modules (`journalMarkup`, `journal`, `api/journal`, and `api/tasks`' journal date on done), TaskCard, TodayList and the task forms (incl. Add task's AI box, `TaskSuggestBox`),
the Dream Board, its pictures on the phone and their sync (`state/dreamPhotos`), Counter, Reminders, Calls, the sunrise, beads, calendars and
tab bar (`SkyAndBeads`), every other panel, the Journal, and the shell with its
pages, Next bar, moments and dialogs (`screens/Shell`). All API modules are mocked per test file, so **tests never
touch a backend**. They query by role and accessible label, the way a
screen reader would, so a control without a label fails its test.

## Builds & Updates (EAS)

```bash
npm run build:android        # preview build
npm run build:android:prod   # production build
npm run publish -- "message" # OTA update to preview branch
```

Builds and OTA updates always use the production backend and data
(`api/config.js`) — nothing to switch before publishing.

## Notes

- The Journal requires the backend to be deployed with the `/journal`
  endpoints (pages with `habits` / `achieved` / `notes`, and `journalDate` on
  `PUT /tasks/:id`); until then it shows "Failed to load" with Retry. A
  backend still on the old `shortTasks` / `longTasks` shape would show those
  pages' task lines as missing — deploy the backend change first.
- Ticking a task done sends the phone's local date as `journalDate`, so the
  task lands on the page for the day you ticked it.

- Insights requires the backend to be deployed with the `/archive` and
  `/insights` endpoints; "Generate now" additionally needs `GEMINI_API_KEY`
  configured on the server.
- The Counter, dreams, pictures, reminders, All time and earlier coach reports
  need the backend version that serves `/counts`, `/dreams`, `/photos`,
  `/reminders`, `/insights/alltime` and `/insights/history`. Pictures also need
  the ImageKit keys on the backend; without them new ones stay on the phone.
- The Goals view requires the backend to be deployed with the `/goals`
  endpoints (it shows an error banner until then).
- The Projects view requires the backend to be deployed with the `/projects`
  endpoints (it shows an error banner until then). Completed project steps
  are marked done by the backend's nightly cron when it deletes the finished
  todo task.
- The Life Events view requires the backend to be deployed with the
  `/lifeevents` endpoints (it shows an error banner until then). The yearly
  todo task is created by the backend's cron on the event's day, and the
  cron marks the event done when it deletes the finished todo task.
- Affirmations and Calls need the `/affirmations` and `/calls` endpoints; each
  shows its own inline error until then, and the rest of the page keeps working.
- Dream Board pictures are kept as files in the app's documents
  (`dream-photos/`, about 1600 px wide), which the system never clears;
  uninstalling the app or clearing its data does. A picture taken off the board
  is deleted from the phone at the next sync.
- Kept in AsyncStorage: the Dream Board as last seen (`dreamBoard`), pictures
  not uploaded yet (`dreamPhotos`), the last reminder settings, the theme choice (`tah-theme`), and the old tap counter's
  total until you save or drop it.
  Everything else lives in the backend and syncs with the web app.
- **Keyboard on Android (edge-to-edge)**: the window isn't resized for the
  keyboard, and RN's `KeyboardAvoidingView` misbehaves there (after the
  keyboard hid it kept the navigation bar's height as padding, so a sheet
  floated ~26dp above the bottom with the tab bar showing under it). Sheets
  and the Journal therefore use `KeyboardAvoidingView` on iOS only and, on
  Android, pad by `useKeyboardOverlap()` (measured from the keyboard's top
  edge) inside a plain View. The screens' scroll views use
  `keyboardShouldPersistTaps="handled"`: sheets opened from rows sit under them
  in the responder tree, and without it the first tap on a sheet's Save only
  closed the keyboard.
- Testing on the Android emulator: the dev server already reaches the local
  test backend at `10.0.2.2:3012`; set `hw.keyboard=no` in the AVD's `config.ini` so the
  on-screen keyboard appears (with `yes` the Mac keyboard counts as a physical
  one and Gboard hides). Typing through `adb shell input` can also flip Gboard
  into its physical-keyboard toolbar until it restarts.
- The Dream Board keeps the phone from auto-locking while it is open
  (`expo-keep-awake`); normal auto-lock resumes as soon as you leave it.
- The redesign added no native modules, and `expo-file-system` (the kept
  pictures) already comes with `expo` itself, so both can ship as an OTA update
  (`npm run publish`) — no new native build is needed.
  `@react-navigation/*` is no longer used and can go with the next native build.
