import React, { forwardRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useKeyboardOverlap } from "./ui";
import { colors, spacing, useBottomClearance, themed } from "../theme";

// A plain View on Android: see useKeyboardOverlap
const KeyboardShell = Platform.OS === "ios" ? KeyboardAvoidingView : View;

/**
 * The scrolling body of every page. `top` (the sunrise) runs edge to edge and
 * scrolls away with the content, so a phone keeps its room for the page. What
 * is typed in stays above the keyboard: iOS avoids it, Android (edge-to-edge,
 * the window isn't resized) is padded by its overlap.
 */
const PageScroll = forwardRef(function PageScroll(
  { top, onRefresh, scrollEnabled = true, children },
  ref,
) {
  const [refreshing, setRefreshing] = useState(false);
  const bottomClearance = useBottomClearance();
  const keyboardOverlap = useKeyboardOverlap();

  const refresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <KeyboardShell
      style={[styles.flex, Platform.OS === "android" && { paddingBottom: keyboardOverlap }]}
      {...(Platform.OS === "ios" ? { behavior: "padding" } : null)}
    >
      <ScrollView
        ref={ref}
        // Sheets opened from rows in here sit under this ScrollView in the
        // responder tree: with the default "never" the first tap on a sheet's
        // Save only dismissed the keyboard and the press was lost.
        keyboardShouldPersistTaps="handled"
        scrollEnabled={scrollEnabled}
        contentContainerStyle={{ paddingBottom: bottomClearance }}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              // Android: a row dragged down at the top of the page would
              // otherwise pull to refresh, and the drag would be lost
              enabled={scrollEnabled}
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primaryText}
              colors={[colors.primaryText]}
            />
          ) : undefined
        }
      >
        {top}
        <View style={styles.content}>{children}</View>
      </ScrollView>
    </KeyboardShell>
  );
});

export default PageScroll;

const styles = themed(() => StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
}));
