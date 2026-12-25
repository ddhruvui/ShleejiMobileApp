import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  Pressable,
  Animated,
  Easing,
  PanResponder,
  AccessibilityInfo,
  AppState,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as journalApi from "../api/journal";
import {
  Banner,
  Button,
  ErrorState,
  IconButton,
  LoadingState,
} from "../components/ui";
import { isBlankMarkup, parseMarkup, toggleMarker } from "../utils/journalMarkup";
import JournalEvening from "../components/JournalEvening";
import JournalMonth from "../components/JournalMonth";
import PageScroll from "../components/PageScroll";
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
  pageChanges,
  samePage,
  adoptLines,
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
  JOURNAL_LINE,
  JOURNAL_MARGIN,
  HIT_TARGET,
  themed,
} from "../theme";

/**
 * Journal — one handwritten-style page per local day (mirrors the web FE's
 * Journal view). Habits and Achieved Today are lists of "–" pointers — a line
 * can be moved in under the one above and is then numbered "1." (or lettered
 * "a." one level deeper), with the toolbar's move in / move out buttons; Notes
 * is free text. Every page starts blank; nothing carries over. Lines are stored
 * with **bold** / __underline__ / ~~strike~~ markers: a line shows formatted
 * until tapped, then the raw markup is edited in a TextInput and the B / U / S
 * toolbar (fixed above the page) toggles markers around the selection.
 *
 * Under the page: the end of the day (`JournalEvening`) and the month
 * (`JournalMonth`), which the page's date scrolls to.
 *
 * Habits ticked done anywhere are added to Habits by the backend; for other
 * tasks its nightly run adds the day's summary to Achieved Today. The page is
 * read when the Journal opens or the app comes back, and saved when it closes.
 *
 * `top` is the sunrise and `notices` the banners the shell shows on every page;
 * `firstChoices` are what tomorrow could start with; `onEveningSaved(page)`
 * hands over a saved end of the day; `onRefresh` re-reads the rest of the app
 * on a pull.
 */

/**
 * Pages whose last save failed, by date: they exist nowhere else, so they
 * outlive the view and are tried again when their day is next opened. Each
 * keeps the page as it was last `seen` on the server.
 */
export const unsentPages = new Map();

const SAVE_DELAY_MS = 700;
// Save status beside the day (the web FE shows it in the page footer)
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
const bodyOf = (page) =>
  pageBody({
    habits: page?.habits ?? [],
    achieved: page?.achieved ?? [],
    notes: page?.notes ?? "",
  });
// `seen` is the page as last seen on the server. Every edit of the page shares
// it and it moves on when one is saved, so a save only sends what changed.
const toModel = (page) => ({
  habits: toLines(page?.habits),
  achieved: toLines(page?.achieved),
  notes: page?.notes || "",
  seen: { body: page?.seen ?? bodyOf(page) },
});
/** The page with what the server now holds, its caret and blank lines kept. */
const adopt = (m, page) => ({
  ...m,
  habits: adoptLines(m.habits, page.habits, newLine),
  achieved: adoptLines(m.achieved, page.achieved, newLine),
  seen: { body: bodyOf(page) },
});
const modelBody = (m) =>
  pageBody({
    habits: m.habits.map((l) => joinIndent(l.level, l.text)),
    achieved: m.achieved.map((l) => joinIndent(l.level, l.text)),
    notes: m.notes,
  });

export default function JournalScreen({ top, notices, firstChoices = [], writes = 0, onEveningSaved, onRefresh }) {
  const todayKey = journalDateKey(new Date());
  const [dateKey, setDateKey] = useState(todayKey);
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  // { kind: "line", section, id } | { kind: "notes" } | null
  const [focus, setFocus] = useState(null);
  const [forcedSelection, setForcedSelection] = useState(null);
  // Counts saves, so the month re-reads its bars
  const [saves, setSaves] = useState(0);
  const scroll = useRef(null);
  const monthY = useRef(0);

  const modelRef = useRef(null);
  const dateRef = useRef(dateKey);
  const selectionRef = useRef({ start: 0, end: 0 });
  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  // The save on its way to the server (null when none is), so the next one
  // waits for it and PUTs always land in the order they were written.
  const savingRef = useRef(null);
  // The last save failed: what is on screen exists nowhere else
  const unsavedRef = useRef(false);
  const loadSeq = useRef(0);
  const turn = useRef(new Animated.Value(0)).current;
  const reduceMotion = useRef(false);
  const turning = useRef(false);
  // "idle" | "saving" | "saved"
  const [saveState, setSaveState] = useState("idle");

  /* ── Saving (debounced; flushed on page change, background and unmount) ── */

  // Resolves once every save sent so far has finished; never rejects (a
  // failure lands in the banner).
  const flush = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (!pending) return savingRef.current || Promise.resolve();
    const { date, model: written } = pending;
    const body = modelBody(written);
    const save = async () => {
      // Compared only now: the save before this one may have just landed
      const changes = pageChanges(body, written.seen.body);
      if (!changes) return;
      const saved = await journalApi.save(date, changes);
      written.seen.body = body;
      // Lines were added elsewhere: show them, unless there is newer typing,
      // whose own save brings them
      if (modelRef.current !== written || samePage(bodyOf(saved), body)) return;
      const next = adopt(written, saved);
      modelRef.current = next;
      setModel(next);
    };
    const send = () =>
      save().then(
        () => {
          unsavedRef.current = false;
          unsentPages.delete(date);
          setSaves((n) => n + 1);
          setActionError(null);
          if (!pendingRef.current && savingRef.current === job) setSaveState("saved");
        },
        (err) => {
          unsavedRef.current = true;
          unsentPages.set(date, { ...body, seen: written.seen.body });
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
      pendingRef.current = { date: dateRef.current, model: next };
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

  /** The day's page: what could not be saved last time, or the server's. */
  const readPage = useCallback(
    async (key) => toModel(unsentPages.get(key) ?? (await journalApi.get(key))),
    [],
  );
  /** Try again to save what was kept back for the day now shown. */
  const resend = useCallback(
    (key, m) => {
      if (unsentPages.has(key)) scheduleSave(m);
    },
    [scheduleSave],
  );

  const loadPage = useCallback(async (key) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const m = await readPage(key);
      if (seq !== loadSeq.current) return;
      modelRef.current = m;
      setModel(m);
      resend(key, m);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      modelRef.current = null;
      setModel(null);
      setLoadError(err.message);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [readPage, resend]);

  // The first page; later pages are fetched by goTo before the date changes.
  useEffect(() => {
    loadPage(dateRef.current);
  }, [loadPage]);

  // Re-read the page: overnight the server adds the day's summary to Achieved
  // Today, and a tick or a count adds a line while the page is open. A save
  // never writes over them (`pageChanges`); this shows them without one
  // (mirrors the web FE). Anything typed since, or whose save failed, is left
  // alone.
  const reRead = useCallback(async () => {
    const key = dateRef.current;
    const before = modelRef.current;
    if (!before) return;
    await flush();
    if (unsavedRef.current) return;
    const seq = loadSeq.current;
    try {
      const next = toModel(await journalApi.get(key));
      if (seq !== loadSeq.current || modelRef.current !== before || turning.current) return;
      if (JSON.stringify(modelBody(next)) === JSON.stringify(modelBody(before))) return;
      setFocus(null);
      modelRef.current = next;
      setModel(next);
    } catch {
      // Offline: keep the page as it is; the next return tries again
    }
  }, [flush]);

  // Coming back to the app
  useEffect(() => {
    const sub = AppState.addEventListener?.("change", (s) =>
      s === "active" ? reRead() : undefined,
    );
    return () => sub?.remove?.();
  }, [reRead]);

  // A tick or a count wrote in the Journal
  const seenWrites = useRef(writes);
  useEffect(() => {
    if (seenWrites.current === writes) return;
    seenWrites.current = writes;
    reRead();
  }, [writes, reRead]);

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
        next = await readPage(key);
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
        resend(key, next);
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
    [flush, turn, readPage, resend],
  );

  // A pull re-reads the page too, unless what is on it could not be saved
  const refresh = async () => {
    setFocus(null);
    await flush();
    await Promise.all([
      onRefresh?.(),
      unsavedRef.current ? null : loadPage(dateRef.current),
    ]);
  };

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
        {JOURNAL_SECTIONS.map(renderSection)}
        {renderNotes()}
      </>
    );
  };

  const rotate = turn.interpolate({ inputRange: [-1, 0], outputRange: ["-90deg", "0deg"] });
  const shade = turn.interpolate({ inputRange: [-1, 0], outputRange: [0.55, 1] });

  return (
    <View style={styles.screen}>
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

      <PageScroll ref={scroll} top={top} onRefresh={refresh}>
        {notices}
        {actionError ? (
          <Banner tone="danger" icon="alert" onDismiss={() => setActionError(null)}>
            {`Action failed: ${actionError}`}
          </Banner>
        ) : null}
        <View style={styles.nav}>
          <Text style={styles.navText} accessibilityLiveRegion="polite" testID="journal-status">
            {[stamp || weekday, SAVE_LABELS[saveState]].filter(Boolean).join(" · ")}
          </Text>
          <IconButton
            icon="chevron-back"
            label="Previous day"
            onPress={() => goTo(shiftDay(dateKey, -1))}
          />
          <Button
            title="Today"
            variant="tonal"
            size="sm"
            disabled={dateKey === todayKey}
            onPress={() => goTo(todayKey)}
          />
          <IconButton
            icon="chevron-forward"
            label="Next day"
            onPress={() => goTo(shiftDay(dateKey, 1))}
          />
        </View>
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
              {/* The month is below the page: the date goes there */}
              <View style={styles.pageDateCol}>
                {stamp ? <Text style={styles.stamp}>{stamp}</Text> : null}
                <Pressable
                  onPress={() => scroll.current?.scrollTo?.({ y: monthY.current, animated: true })}
                  accessibilityRole="button"
                  accessibilityLabel="Pick a page"
                  accessibilityHint={`${weekday} ${longDate}. Goes to the month below, to jump to another day`}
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

        {model ? (
          <JournalEvening
            key={dateKey}
            dateKey={dateKey}
            isToday={dateKey === todayKey}
            choices={firstChoices}
            onSaved={onEveningSaved}
          />
        ) : null}
        <View
          onLayout={(e) => {
            monthY.current = e.nativeEvent.layout.y;
          }}
        >
          <JournalMonth
            dateKey={dateKey}
            todayKey={todayKey}
            refresh={saves}
            onPick={(key) => {
              scroll.current?.scrollTo?.({ y: 0, animated: true });
              goTo(key);
            }}
          />
        </View>
      </PageScroll>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  navText: { ...type.subhead, flex: 1, marginLeft: spacing.xs },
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
  pageNo: { ...type.footnote, color: colors.inkSubtle, textAlign: "center", marginTop: spacing.xs },
  bold: { fontWeight: "700" },
  underline: { textDecorationLine: "underline" },
  strike: { textDecorationLine: "line-through" },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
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
}));
