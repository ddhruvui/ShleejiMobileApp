import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionSheet } from "./ui";
import { MAIN_PAGES, MORE_PAGES } from "../pages";
import {
  colors,
  radii,
  shadows,
  TAB_BAR_HEIGHT,
  TAB_BAR_SIDE_GAP,
  tabBarBottomOffset,
  themed,
} from "../theme";
import { THEMES, useTheme } from "../theme/useTheme";

const MORE = { key: "more", label: "More", icon: ["ellipsis-horizontal", "ellipsis-horizontal"] };

/**
 * The floating bar with the five pages of every day; "More" opens the quieter
 * ones. `page` is the page shown, `onOpen(page)` goes to one.
 * `marks` puts something on a page's icon: { today: { count, complete }, tasks:
 * { count }, away: { live: colour, label } } — a live dot on Time away shows on
 * More, where it is found. More also holds the theme choice.
 */
export default function TabBar({ page, onOpen, marks = {} }) {
  const insets = useSafeAreaInsets();
  const [moreOpen, setMoreOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const chosen = THEMES.find((t) => t.key === theme);

  const renderItem = (item) => {
    const isMore = item === MORE;
    const focused = isMore ? MORE_PAGES.includes(page) : page === item;
    const mark = marks[isMore ? "away" : item.key] ?? {};
    const said = [
      item.label,
      mark.count > 0 && `${mark.count} open`,
      mark.complete && "day complete",
      mark.live && mark.label,
    ].filter(Boolean);
    return (
      <Pressable
        key={item.key}
        testID={`tab-${item.key}`}
        onPress={() => (isMore ? setMoreOpen(true) : onOpen(item))}
        accessibilityRole="tab"
        accessibilityLabel={said.join(", ")}
        accessibilityState={{ selected: focused }}
        style={styles.item}
      >
        <View style={styles.icon}>
          {/* Its own view, never restyled: Android kept square corners when a
              reused view gained its colour and its radius in one update */}
          {focused ? <View style={styles.pill} testID="tab-pill" /> : null}
          <Ionicons
            name={item.icon[focused ? 0 : 1]}
            size={22}
            color={focused ? colors.primaryText : colors.textTertiary}
          />
          {mark.count > 0 ? (
            <View style={[styles.badge, item.key === "today" && styles.badgeDue]}>
              <Text style={[styles.badgeText, item.key === "today" && styles.badgeTextDue]}>
                {mark.count}
              </Text>
            </View>
          ) : null}
          {mark.complete ? (
            <View style={[styles.badge, styles.badgeDue]} testID="tab-day-complete">
              <Ionicons name="checkmark" size={12} color={colors.onSun} />
            </View>
          ) : null}
          {mark.live ? <View style={[styles.dot, { backgroundColor: mark.live }]} /> : null}
        </View>
        <Text style={[styles.label, focused && styles.labelFocused]} numberOfLines={1}>
          {item.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: tabBarBottomOffset(insets.bottom) }]}
    >
      <View style={styles.bar} accessibilityRole="tablist">
        {[...MAIN_PAGES, MORE].map(renderItem)}
      </View>
      <ActionSheet
        visible={moreOpen}
        title="More"
        testID="more-sheet"
        onClose={() => setMoreOpen(false)}
        actions={[
          ...MORE_PAGES.map((item) => ({
            key: item.key,
            label: item.label,
            icon: item.icon[1],
            hint: marks[item.key]?.live ? marks[item.key].label : item.description,
            onPress: () => onOpen(item),
          })),
          {
            key: "theme",
            label: `Theme: ${chosen.label}`,
            icon: chosen.icon,
            hint: "Light, dark, or the same as your phone.",
            onPress: () => setThemeOpen(true),
          },
        ]}
      />
      <ActionSheet
        visible={themeOpen}
        title="Theme"
        testID="theme-sheet"
        onClose={() => setThemeOpen(false)}
        actions={THEMES.map((t) => ({
          ...t,
          selected: t.key === theme,
          onPress: () => setTheme(t.key),
        }))}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: {
    position: "absolute",
    left: TAB_BAR_SIDE_GAP,
    right: TAB_BAR_SIDE_GAP,
  },
  bar: {
    height: TAB_BAR_HEIGHT,
    flexDirection: "row",
    paddingHorizontal: 4,
    backgroundColor: colors.surface,
    borderRadius: radii.xl + 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadows.floating,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  icon: {
    width: 48,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 15,
    backgroundColor: colors.primarySoft,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
    color: colors.textTertiary,
  },
  labelFocused: {
    fontWeight: "700",
    color: colors.primaryText,
  },
  badge: {
    position: "absolute",
    top: -3,
    left: 28,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceSunken,
  },
  badgeDue: {
    backgroundColor: colors.accent,
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
    color: colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  badgeTextDue: {
    color: colors.onSun,
  },
  dot: {
    position: "absolute",
    top: 2,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 5,
  },
}));
