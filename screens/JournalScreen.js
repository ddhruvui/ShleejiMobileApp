import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Animated,
  Easing,
  PanResponder,
  AccessibilityInfo,
  AppState,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as journalApi from "../api/journal";
import {
  Banner,
  Button,
  ErrorState,
  IconButton,
  LoadingState,
  ScreenHeader,
  useKeyboardOverlap,
} from "../components/ui";
import { isBlankMarkup, parseMarkup, plainText, toggleMarker } from "../utils/journalMarkup";
import JournalCalendar from "../components/JournalCalendar";
import FormattedText from "../components/FormattedText";
import {
  JOURNAL_SECTIONS,
  journalDateKey,
  dateFromKey,
  shiftDay,
  dayOfYear,
  isoWeek,
  pageStamp,
  pageBody,
  splitIndent,
  joinIndent,
  lineMarkers,
  shiftIndent,
} from "../utils/journal";
import {
  colors,
  radii,
  spacing,
  type,
  shadows,
  useBottomClearance,
  JOURNAL_LINE,
  JOURNAL_MARGIN,
  HIT_TARGET,
} from "../theme";

/**
 * Journal tab — one handwritten-style page per local day (mirrors the web
 * FE's Journal view). Habits, Short tasks and Long tasks are lists of "–"
 * pointers — a line can be moved in under the one above and is then
 * numbered "1." (or lettered "a." one level deeper), with the toolbar's
 * move in / move out buttons; Notes is free text. Every page starts blank; nothing carries
 * over. Lines are stored with **bold** / __underline__ / ~~strike~~ markers:
 * a line shows formatted until tapped, then the raw markup is edited in a
 * TextInput and the B / U / S toolbar toggles markers around the selection.
 *
 * Tasks ticked done (on the Todo tab or the web app) are captured by the
 * backend: habits land in Habits, everything else waits in `unsorted`, shown
 * as a tray at the top of the page to file as Short / Long or leave out
 * (POST /journal/:date/sort). The tab stays mounted, so the page is reloaded
 * (after flushing unsaved edits) whenever the tab gains focus.
 */

const SAVE_DELAY_MS = 700;
// A plain View on Android: see useKeyboardOverlap
const KeyboardShell = Platform.OS === "ios" ? KeyboardAvoidingView : View;
// Save status in the header subtitle (the web FE shows it in the page footer)
const SAVE_LABELS = { idle: "", saving: "Saving…", saved: "Saved" };
const TURN_MS = 260;
const STYLE_BUTTONS = [
  { style: "b", label: "B", name: "Bold" },
  { style: "u", label: "U", name: "Underline" },
  { style: "s", label: "S", name: "Strikethrough" },
];

// The toolbar's nesting buttons, shown while a line (not Notes) is edited.
const INDENT_BUTTONS = [
  { delta: -1, icon: "return-up-back", name: "Move line out" },
  { delta: 1, icon: "return-down-forward", name: "Move line in" },
];
// How much further in each nesting level past the first starts
const NEST_STEP = 26;

let lineSeq = 0;
// `level` is the line's nesting (0 "–", 1 "1.", 2 "a."), stored as leading
// tabs on the server (see utils/journal splitIndent / joinIndent).
const newLine = (text = "", level = 0) => ({ id: `l${++lineSeq}`, text, level });
const toLines = (list) =>
  list && list.length
    ? list.map((stored) => {
        const { level, text } = splitIndent(stored);
        return newLine(text, level);
      })
    : [newLine()];
const toModel = (page) => ({
  habits: toLines(page?.habits),
  shortTasks: toLines(page?.shortTasks),
  longTasks: toLines(page?.longTasks),
  notes: page?.notes || "",
  unsorted: page?.unsorted || [],
});
const modelBody = (m) =>
  pageBody({
    habits: m.habits.map((l) => joinIndent(l.level, l.text)),
    shortTasks: m.shortTasks.map((l) => joinIndent(l.level, l.text)),
    longTasks: m.longTasks.map((l) => joinIndent(l.level, l.text)),
    notes: m.notes,
  });

export default function JournalScreen() {
  const todayKey = journalDateKey(new Date());
  const [dateKey, setDateKey] = useState(todayKey);
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  // { kind: "line", section, id } | { kind: "notes" } | null
  const [focus, setFocus] = useState(null);
  const [forcedSelection, setForcedSelection] = useState(null);
  // taskIds of tray items whose sort request is in flight
  const [sorting, setSorting] = useState([]);
  const bottomClearance = useBottomClearance();
  const keyboardOverlap = useKeyboardOverlap();

  const modelRef = useRef(null);
  const dateRef = useRef(dateKey);
  const selectionRef = useRef({ start: 0, end: 0 });
  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  // The save on its way to the server (null when none is), so the next one
  // waits for it and PUTs always land in the order they were written.
  const savingRef = useRef(null);
  const loadSeq = useRef(0);
  const turn = useRef(new Animated.Value(0)).current;
  const reduceMotion = useRef(false);
  const turning = useRef(false);
  const seenFocus = useRef(false);
  // "idle" | "saving" | "saved" — shown in the header (web FE's page footer)
  const [saveState, setSaveState] = useState("idle");
  const [calendarOpen, setCalendarOpen] = useState(false);

  /* ── Saving (debounced; flushed on page change, background and unmount) ── */

  // Resolves once every save sent so far has finished; never rejects (a
  // failure lands in the banner).
  const flush = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (!pending) return savingRef.current || Promise.resolve();
    const send = () =>
      journalApi.save(pending.date, pending.body).then(
        () => {
          setActionError(null);
          if (!pendingRef.current && savingRef.current === job) setSaveState("saved");
        },
        (err) => {
          setSaveState("idle");
          setActionError(err.message);
        },
      );
    // Send straight away when nothing is in flight; otherwise queue behind it
    // (mirrors the web FE's saveChain).
    const job = (savingRef.current ? savingRef.current.then(send) : send()).then(() => {
      if (savingRef.current === job) savingRef.current = null;
    });
    savingRef.current = job;
    return job;
  }, []);

  const scheduleSave = useCallback(
    (next) => {
      // A save still waiting for another day goes out first, not overwritten.
      if (pendingRef.current && pendingRef.current.date !== dateRef.current) flush();
      pendingRef.current = { date: dateRef.current, body: modelBody(next) };
      setSaveState("saving");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  const updateModel = useCallback(
    (fn) => {
      if (!modelRef.current) return;
      const next = fn(modelRef.current);
      modelRef.current = next;
      setModel(next);
      scheduleSave(next);
    },
    [scheduleSave],
  );

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(
      (v) => {
        reduceMotion.current = !!v;
      },
      () => {},
    );
    const sub = AppState.addEventListener?.("change", (s) => {
      if (s !== "active") flush();
    });
    return () => {
      sub?.remove?.();
      flush();
    };
  }, [flush]);

  /* ── Loading a page ── */

  const loadPage = useCallback(async (key) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const page = await journalApi.get(key);
      if (seq !== loadSeq.current) return;
      const m = toModel(page);
      modelRef.current = m;
      setModel(m);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      modelRef.current = null;
      setModel(null);
      setLoadError(err.message);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  // The first page; later pages are fetched by goTo before the date changes.
  useEffect(() => {
    loadPage(dateRef.current);
  }, [loadPage]);

  // Tabs stay mounted once visited: on every later focus, save what's pending
  // and re-read the page so tasks ticked on the Todo tab show up. (The first
  // focus is the mount, which the effect above already loads.)
  useFocusEffect(
    useCallback(() => {
      if (!seenFocus.current) {
        seenFocus.current = true;
        return undefined;
      }
      setFocus(null);
      flush().then(() => loadPage(dateRef.current));
      return undefined;
    }, [flush, loadPage]),
  );

  /* ── Filing captured done tasks ── */

  const sortItem = async (item, to) => {
    const date = dateRef.current;
    setSorting((ids) => [...ids, item.taskId]);
    try {
      await flush();
      const page = await journalApi.sort(date, item.taskId, to);
      if (date !== dateRef.current) return;
      if (pendingRef.current && modelRef.current) {
        // Edits typed while the request was out: keep them, add the filed line
        // and re-save so the pending body includes it.
        const cur = modelRef.current;
        const next = { ...cur, unsorted: page.unsorted || [] };
        if (to !== "skip") {
          const kept = cur[to].filter((l) => l.text.trim());
          next[to] = [...kept, newLine(item.text)];
        }
        modelRef.current = next;
        setModel(next);
        scheduleSave(next);
      } else {
        const m = toModel(page);
        modelRef.current = m;
        setModel(m);
        setFocus(null);
      }
      setActionError(null);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setSorting((ids) => ids.filter((id) => id !== item.taskId));
    }
  };

  /* ── Turning pages ── */

  // Fetch the target page first, then turn (mirrors the web FE): the old
  // day's lines are never shown — or edited and saved — under the new date,
  // and a failed fetch leaves you on the page you were on.
  const goTo = useCallback(
    async (key) => {
      const from = dateRef.current;
      if (key === from || turning.current) return;
      turning.current = true;
      setFocus(null);
      const seq = ++loadSeq.current;
      let next;
      try {
        // Let this page's writing reach the server first, so turning straight
        // back reads it rather than racing it.
        await flush();
        next = toModel(await journalApi.get(key));
      } catch (err) {
        if (seq === loadSeq.current) setActionError(err.message);
        turning.current = false;
        return;
      }
      if (seq !== loadSeq.current) {
        turning.current = false;
        return;
      }
      // Anything typed while the page was being fetched belongs to the old date.
      flush();
      const hadPage = !!modelRef.current;
      const show = () => {
        dateRef.current = key;
        modelRef.current = next;
        setDateKey(key);
        setModel(next);
        setLoadError(null);
        setLoading(false);
        setSaveState("idle");
        setFocus(null);
      };
      const finish = () => {
        turning.current = false;
      };
      if (reduceMotion.current || !hadPage) {
        show();
        finish();
        return;
      }
      // Forward: the page lifts off around its left edge, the next one is
      // underneath. Back: the previous page swings in over the current one.
      if (key > from) {
        Animated.timing(turn, {
          toValue: -1,
          duration: TURN_MS,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }).start(() => {
          show();
          turn.setValue(0);
          finish();
        });
      } else {
        show();
        turn.setValue(-1);
        Animated.timing(turn, {
          toValue: 0,
          duration: TURN_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start(finish);
      }
    },
    [flush, turn],
  );

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 60) goToRef.current(shiftDay(dateRef.current, g.dx < 0 ? 1 : -1));
      },
    }),
  ).current;
  const goToRef = useRef(goTo);
  goToRef.current = goTo;

  /* ── Editing ── */

  const setLineText = (section, id, text) =>
    updateModel((m) => ({
      ...m,
      [section]: m[section].map((l) => (l.id === id ? { ...l, text } : l)),
    }));

  const focusLine = (section, id) => {
    setForcedSelection(null);
    setFocus({ kind: "line", section, id });
  };

  const addLineAfter = (section, id) => {
    // A new line sits at the same level as the one it follows.
    const after = id ? modelRef.current[section].find((l) => l.id === id) : null;
    const line = newLine("", after ? after.level : 0);
    updateModel((m) => {
      const list = [...m[section]];
      const idx = id ? list.findIndex((l) => l.id === id) : list.length - 1;
      list.splice(idx + 1, 0, line);
      return { ...m, [section]: list };
    });
    focusLine(section, line.id);
  };

  const addFromRow = (section) => {
    const list = modelRef.current[section];
    const last = list[list.length - 1];
    if (last && !last.text.trim()) focusLine(section, last.id);
    else addLineAfter(section, last?.id);
  };

  // Move a line one level in (1) or out (-1); see shiftIndent for the limits.
  const indentLine = (section, id, delta) =>
    updateModel((m) => {
      const list = m[section];
      const idx = list.findIndex((l) => l.id === id);
      if (idx < 0) return m;
      const level = shiftIndent(
        list.map((l) => l.level),
        idx,
        delta,
      );
      if (level === list[idx].level) return m;
      return { ...m, [section]: list.map((l) => (l.id === id ? { ...l, level } : l)) };
    });

  const removeLine = (section, id) => {
    const list = modelRef.current[section];
    if (list.length <= 1) return;
    const idx = list.findIndex((l) => l.id === id);
    const prev = list[Math.max(0, idx - 1)];
    updateModel((m) => ({ ...m, [section]: m[section].filter((l) => l.id !== id) }));
    if (prev && prev.id !== id) focusLine(section, prev.id);
    else setFocus(null);
  };

  // The "×" on a written line (web FE parity): drops it in one tap; the last
  // line of a section becomes a blank pointer, so a page can be cleared.
  const deleteLine = (section, id) => {
    updateModel((m) => {
      const list = m[section].filter((l) => l.id !== id);
      return { ...m, [section]: list.length ? list : [newLine()] };
    });
    blurIfFocused((f) => f.kind === "line" && f.id === id);
  };

  const focusedText = () => {
    const m = modelRef.current;
    if (!m || !focus) return null;
    if (focus.kind === "notes") return m.notes;
    return m[focus.section].find((l) => l.id === focus.id)?.text ?? null;
  };

  const applyStyle = (style) => {
    const text = focusedText();
    if (text === null) return;
    const res = toggleMarker(text, selectionRef.current, style);
    if (focus.kind === "notes") updateModel((m) => ({ ...m, notes: res.text }));
    else setLineText(focus.section, focus.id, res.text);
    selectionRef.current = res.selection;
    setForcedSelection(res.selection);
  };

  const blurIfFocused = (match) =>
    setFocus((f) => (f && match(f) ? null : f));

  /* ── Render ── */

  const stamp = pageStamp(dateKey, todayKey);
  const dateObj = dateFromKey(dateKey);
  const weekday = dateObj.toLocaleDateString("en-GB", { weekday: "long" });
  const longDate = dateObj.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const renderLine = (section, sectionMeta, line, index, marker) => {
    const isFocused = focus?.kind === "line" && focus.section === section && focus.id === line.id;
    const placeholder = index === 0 ? sectionMeta.placeholder : "";
    const point = line.level > 0 ? `, point ${marker}` : "";
    return (
      <View key={line.id} style={styles.lineRow} testID={`journal-line-${section}-${index}`}>
        <Text style={styles.dash} accessible={false} importantForAccessibility="no">
          {line.level === 0 ? "–" : ""}
        </Text>
        {line.level > 0 ? (
          <Text
            style={[styles.marker, { marginLeft: (line.level - 1) * NEST_STEP }]}
            accessible={false}
            importantForAccessibility="no"
          >
            {marker}
          </Text>
        ) : null}
        {isFocused ? (
          <TextInput
            autoFocus
            value={line.text}
            onChangeText={(t) => setLineText(section, line.id, t)}
            onSelectionChange={(e) => {
              selectionRef.current = e.nativeEvent.selection;
              if (forcedSelection) setForcedSelection(null);
            }}
            selection={forcedSelection || undefined}
            onSubmitEditing={() => addLineAfter(section, line.id)}
            blurOnSubmit={false}
            returnKeyType="next"
            onKeyPress={(e) => {
              if (e.nativeEvent.key !== "Backspace" || line.text !== "") return;
              // An empty nested line moves out first, then goes.
              if (line.level > 0) indentLine(section, line.id, -1);
              else removeLine(section, line.id);
            }}
            onBlur={() =>
              blurIfFocused((f) => f.kind === "line" && f.id === line.id)
            }
            placeholder={placeholder}
            placeholderTextColor={colors.inkSubtle}
            accessibilityLabel={`${sectionMeta.title} line ${index + 1}${point}`}
            style={[type.journalLine, styles.input, line.level > 0 && styles.nestedText]}
          />
        ) : (
          <Pressable
            onPress={() => focusLine(section, line.id)}
            accessibilityRole="button"
            accessibilityLabel={
              line.text.trim()
                ? `${sectionMeta.title}${point}: ${parseMarkup(line.text).map((r) => r.text).join("")}`
                : `${sectionMeta.title} line ${index + 1}${point}, empty`
            }
            accessibilityHint="Edit this line"
            style={[styles.lineBody, line.level > 0 && styles.nestedText]}
          >
            {line.text ? (
              <FormattedText markup={line.text} style={type.journalLine} />
            ) : (
              <Text style={[type.journalLine, styles.placeholder]}>{placeholder || " "}</Text>
            )}
          </Pressable>
        )}
        {!isBlankMarkup(line.text) ? (
          <IconButton
            icon="close"
            size="sm"
            label={`Delete ${sectionMeta.title.toLowerCase()} line ${index + 1}`}
            onPress={() => deleteLine(section, line.id)}
            style={styles.lineDelete}
          />
        ) : null}
      </View>
    );
  };

  const renderTray = () => {
    if (!model.unsorted.length) return null;
    return (
      <View style={styles.tray} accessibilityLabel="Done tasks to file">
        <View style={styles.sectionTitleRow}>
          <View style={styles.marginCol} />
          <Text style={[type.journalSection, styles.trayTitle]} accessibilityRole="header">
            {`Done ${dateKey === todayKey ? "today" : "this day"} — short or long?`}
          </Text>
        </View>
        {model.unsorted.map((item) => {
          const plain = plainText(item.text);
          const busy = sorting.includes(item.taskId);
          return (
            <View key={item.taskId} style={styles.lineRow}>
              <Text style={[styles.dash, styles.check]} accessible={false} importantForAccessibility="no">
                ✓
              </Text>
              <View style={styles.trayText}>
                <FormattedText markup={item.text} style={type.journalLine} />
              </View>
              <View style={styles.trayActions}>
                <Button
                  title="Short"
                  variant="tonal"
                  size="sm"
                  disabled={busy}
                  accessibilityLabel={`File "${plain}" as a short task`}
                  onPress={() => sortItem(item, "shortTasks")}
                />
                <Button
                  title="Long"
                  variant="tonal"
                  size="sm"
                  disabled={busy}
                  accessibilityLabel={`File "${plain}" as a long task`}
                  onPress={() => sortItem(item, "longTasks")}
                />
                <IconButton
                  icon="close"
                  size="sm"
                  disabled={busy}
                  label={`Leave "${plain}" out of the journal`}
                  onPress={() => sortItem(item, "skip")}
                />
              </View>
            </View>
          );
        })}
      </View>
    );
  };

  const renderSection = (s) => {
    const markers = lineMarkers(model[s.key].map((l) => l.level));
    return (
    <View key={s.key} style={styles.section}>
      <View style={styles.sectionTitleRow}>
        <View style={styles.marginCol} />
        <Text style={type.journalSection} accessibilityRole="header">
          {s.title}
        </Text>
      </View>
      {model[s.key].map((line, i) => renderLine(s.key, s, line, i, markers[i]))}
      <Pressable
        onPress={() => addFromRow(s.key)}
        accessibilityRole="button"
        accessibilityLabel={s.addLabel}
        style={styles.addRow}
      >
        <View style={styles.marginCol} />
        <Text style={[type.journalLine, styles.addText]}>+ {s.addLabel}</Text>
      </Pressable>
    </View>
    );
  };

  const renderNotes = () => {
    const isFocused = focus?.kind === "notes";
    return (
      <View style={styles.section}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.marginCol} />
          <Text style={type.journalSection} accessibilityRole="header">
            Notes
          </Text>
        </View>
        <View style={styles.notesRow}>
          {isFocused ? (
            <TextInput
              autoFocus
              multiline
              value={model.notes}
              onChangeText={(t) => updateModel((m) => ({ ...m, notes: t }))}
              onSelectionChange={(e) => {
                selectionRef.current = e.nativeEvent.selection;
                if (forcedSelection) setForcedSelection(null);
              }}
              selection={forcedSelection || undefined}
              onBlur={() => blurIfFocused((f) => f.kind === "notes")}
              placeholder="Anything about today"
              placeholderTextColor={colors.inkSubtle}
              accessibilityLabel="Notes"
              style={[type.journalLine, styles.input, styles.notesInput]}
              textAlignVertical="top"
            />
          ) : (
            <Pressable
              onPress={() => {
                setForcedSelection(null);
                setFocus({ kind: "notes" });
              }}
              accessibilityRole="button"
              accessibilityLabel={model.notes.trim() ? `Notes: ${model.notes}` : "Notes, empty"}
              accessibilityHint="Edit the notes"
              style={styles.notesBody}
            >
              {model.notes ? (
                <FormattedText markup={model.notes} style={type.journalLine} />
              ) : (
                <Text style={[type.journalLine, styles.placeholder]}>Anything about today</Text>
              )}
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  const renderPage = () => {
    if (loading && !model) return <LoadingState compact label="Opening the page…" />;
    if (loadError) {
      return <ErrorState message={loadError} onRetry={() => loadPage(dateKey)} />;
    }
    return (
      <>
        {renderTray()}
        {JOURNAL_SECTIONS.map(renderSection)}
        {renderNotes()}
      </>
    );
  };

  const rotate = turn.interpolate({ inputRange: [-1, 0], outputRange: ["-90deg", "0deg"] });
  const shade = turn.interpolate({ inputRange: [-1, 0], outputRange: [0.55, 1] });

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="Journal"
        subtitle={[stamp || weekday, SAVE_LABELS[saveState]].filter(Boolean).join(" · ")}
        right={
          <>
            <IconButton icon="chevron-back" label="Previous day" onPress={() => goTo(shiftDay(dateKey, -1))} />
            <Button
              title="Today"
              variant="tonal"
              size="sm"
              disabled={dateKey === todayKey}
              onPress={() => goTo(todayKey)}
            />
            <IconButton icon="chevron-forward" label="Next day" onPress={() => goTo(shiftDay(dateKey, 1))} />
          </>
        }
      >
        {focus ? (
          <View style={styles.toolbar} accessibilityRole="toolbar">
            {STYLE_BUTTONS.map((b) => (
              <Pressable
                key={b.style}
                onPress={() => applyStyle(b.style)}
                accessibilityRole="button"
                accessibilityLabel={b.name}
                style={({ pressed }) => [styles.toolBtn, pressed && styles.toolBtnPressed]}
              >
                <Text
                  style={[
                    styles.toolText,
                    b.style === "b" && styles.bold,
                    b.style === "u" && styles.underline,
                    b.style === "s" && styles.strike,
                  ]}
                >
                  {b.label}
                </Text>
              </Pressable>
            ))}
            {focus.kind === "line"
              ? INDENT_BUTTONS.map((b) => (
                  <Pressable
                    key={b.delta}
                    onPress={() => indentLine(focus.section, focus.id, b.delta)}
                    accessibilityRole="button"
                    accessibilityLabel={b.name}
                    style={({ pressed }) => [styles.toolBtn, pressed && styles.toolBtnPressed]}
                  >
                    <Ionicons name={b.icon} size={20} color={colors.text} />
                  </Pressable>
                ))
              : null}
            <Text style={styles.toolHint}>
              {focus.kind === "line" ? "Style it, or nest it under the line above" : "Select text, then pick a style"}
            </Text>
          </View>
        ) : null}
      </ScreenHeader>

      {actionError ? (
        <Banner
          tone="danger"
          icon="alert"
          onDismiss={() => setActionError(null)}
          style={styles.banner}
        >
          {`Action failed: ${actionError}`}
        </Banner>
      ) : null}

      {/* iOS: KeyboardAvoidingView. Android (edge-to-edge): the window isn't
          resized for the keyboard, so pad by its overlap — otherwise Notes and
          the lower lines are typed into behind the keyboard. */}
      <KeyboardShell
        style={[styles.flex, Platform.OS === "android" && { paddingBottom: keyboardOverlap }]}
        {...(Platform.OS === "ios" ? { behavior: "padding" } : null)}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scroll, { paddingBottom: bottomClearance }]}
        >
          <View style={styles.stack}>
            <View style={[styles.stackSheet, styles.stackSheet2]} />
            <View style={[styles.stackSheet, styles.stackSheet1]} />
            <Animated.View
              {...pan.panHandlers}
              testID="journal-page"
              style={[
                styles.paper,
                {
                  opacity: shade,
                  transform: [{ perspective: 1200 }, { rotateY: rotate }],
                },
              ]}
            >
              <View style={styles.marginLine} pointerEvents="none" />
              <View style={styles.spine} pointerEvents="none" />
              <View style={styles.pageHead}>
                <Text style={styles.pageMeta}>
                  Day {dayOfYear(dateKey)} · Week {isoWeek(dateKey)}
                </Text>
                {/* The date is the "Pick a page" control (the web FE's calendar
                    button) — the header has no room for a fourth action. */}
                <View style={styles.pageDateCol}>
                  {stamp ? <Text style={styles.stamp}>{stamp}</Text> : null}
                  <Pressable
                    onPress={() => setCalendarOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Pick a page"
                    accessibilityHint={`${weekday} ${longDate}. Opens the month to jump to another day`}
                    style={({ pressed }) => [styles.pageDate, pressed && styles.pageDatePressed]}
                  >
                    <View style={styles.weekdayRow}>
                      <Ionicons name="calendar-outline" size={16} color={colors.inkMuted} />
                      <Text style={styles.weekday}>{weekday}</Text>
                    </View>
                    <Text style={type.journalDate}>{longDate}</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.ruledTop} />
              {renderPage()}
              <Text style={styles.pageNo}>— {dayOfYear(dateKey)} —</Text>
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardShell>

      <JournalCalendar
        visible={calendarOpen}
        dateKey={dateKey}
        todayKey={todayKey}
        onClose={() => setCalendarOpen(false)}
        onPick={(key) => {
          setCalendarOpen(false);
          goTo(key);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  banner: { marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  stack: { position: "relative", paddingRight: 6, paddingBottom: 6 },
  stackSheet: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 6,
    bottom: 6,
    backgroundColor: colors.paperEdge,
    borderRadius: radii.sm,
  },
  stackSheet1: { transform: [{ translateX: 3 }, { translateY: 3 }] },
  stackSheet2: { transform: [{ translateX: 6 }, { translateY: 6 }], opacity: 0.7 },
  paper: {
    backgroundColor: colors.paper,
    borderRadius: radii.sm,
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
    overflow: "hidden",
    paddingBottom: spacing.sm,
    transformOrigin: "left center",
    ...shadows.card,
  },
  marginLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: JOURNAL_MARGIN,
    width: 1.5,
    backgroundColor: colors.paperMargin,
  },
  spine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    width: 14,
    backgroundColor: colors.paperSpine,
  },
  pageHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingLeft: JOURNAL_MARGIN + spacing.md,
    paddingRight: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  pageMeta: { ...type.footnote, color: colors.inkSubtle },
  pageDateCol: { alignItems: "flex-end" },
  pageDate: { alignItems: "flex-end", borderRadius: radii.sm, padding: spacing.xxs, margin: -spacing.xxs },
  pageDatePressed: { backgroundColor: colors.paperEdge },
  weekdayRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  weekday: { ...type.subhead, color: colors.inkMuted },
  stamp: {
    ...type.caption,
    color: colors.inkStamp,
    borderWidth: 1.5,
    borderColor: colors.inkStamp,
    borderRadius: radii.xs,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.xs,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    transform: [{ rotate: "-6deg" }],
  },
  ruledTop: { height: 1.5, backgroundColor: colors.paperRule },
  section: { paddingBottom: JOURNAL_LINE },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    height: JOURNAL_LINE,
    borderBottomWidth: 1,
    borderBottomColor: colors.paperRule,
  },
  marginCol: { width: JOURNAL_MARGIN + spacing.sm },
  lineRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    minHeight: JOURNAL_LINE,
    borderBottomWidth: 1,
    borderBottomColor: colors.paperRule,
    paddingRight: spacing.md,
  },
  dash: {
    ...type.journalLine,
    width: JOURNAL_MARGIN,
    textAlign: "center",
    color: colors.inkMuted,
  },
  lineBody: { flex: 1, minHeight: JOURNAL_LINE, paddingLeft: spacing.sm, justifyContent: "center" },
  // A nested line's "1." / "a." sits inside the page, past the empty margin
  marker: {
    ...type.journalLine,
    minWidth: 30,
    paddingLeft: spacing.sm,
    color: colors.inkMuted,
  },
  nestedText: { paddingLeft: spacing.xxs },
  input: {
    flex: 1,
    minHeight: JOURNAL_LINE,
    paddingVertical: 0,
    paddingHorizontal: 0,
    paddingLeft: spacing.sm,
    color: colors.ink,
  },
  placeholder: { color: colors.inkSubtle },
  // Sized to the ruled line so rows don't grow; IconButton's sm hitSlop keeps
  // the touch area at 44pt.
  lineDelete: { width: JOURNAL_LINE, height: JOURNAL_LINE },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: HIT_TARGET,
  },
  addText: { color: colors.inkSubtle },
  notesRow: { paddingLeft: JOURNAL_MARGIN + spacing.sm, paddingRight: spacing.md },
  notesBody: { minHeight: JOURNAL_LINE * 5 },
  notesInput: { minHeight: JOURNAL_LINE * 5, paddingLeft: 0 },
  tray: { paddingBottom: JOURNAL_LINE },
  trayTitle: { flexShrink: 1 },
  check: { color: colors.success },
  trayText: { flex: 1, minHeight: JOURNAL_LINE, paddingLeft: spacing.sm, justifyContent: "center" },
  trayActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: JOURNAL_LINE,
    paddingVertical: spacing.xxs,
  },
  pageNo: { ...type.footnote, color: colors.inkSubtle, textAlign: "center", marginTop: spacing.xs },
  bold: { fontWeight: "700" },
  underline: { textDecorationLine: "underline" },
  strike: { textDecorationLine: "line-through" },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  toolBtn: {
    minWidth: HIT_TARGET,
    height: HIT_TARGET - 8,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  toolBtnPressed: { backgroundColor: colors.primarySoft },
  toolText: { ...type.headline, color: colors.text },
  toolHint: { ...type.footnote, marginLeft: spacing.sm, flexShrink: 1 },
});
