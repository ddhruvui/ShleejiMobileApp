import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Pop from "./Pop";
import { beadPoint, skyWarmth, sunPoint } from "../utils/sunrise";
import { HIT_TARGET, SKY_DAWN, SKY_WARM, colors, spacing, type, themed } from "../theme";

/** The big sky on Today, and the slim one everywhere else. */
const FULL = {
  height: 184,
  arc: { left: 0.3, right: 0.09, top: 46, bottom: 0 },
  sun: 54,
  bead: 14,
  hills: 1,
};
const SLIM = {
  height: 134,
  arc: { left: 0.42, right: 0.08, top: 8, bottom: 58 },
  sun: 34,
  bead: 10,
  hills: 0.72,
};

/* ── The backdrop: a gradient painted as bands, and round hills ── */

const BANDS = 40;
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const INK = channels(colors.skyInk);

/** The colour at `t` (0 top, 1 bottom), darkened at the top so words read. */
function skyColor(stops, t) {
  const next = Math.max(1, stops.findIndex(([at]) => at >= t));
  const [from, a] = stops[next - 1];
  const [to, b] = stops[next];
  const color = blend(channels(a), channels(b), (t - from) / (to - from));
  const shade = Math.max(0, 0.6 * (1 - t / 0.7));
  return `rgb(${blend(color, INK, shade).join(", ")})`;
}
const paint = (stops) =>
  Array.from({ length: BANDS }, (_, i) => skyColor(stops, i / (BANDS - 1)));
const DAWN_BANDS = paint(SKY_DAWN);
const WARM_BANDS = paint(SKY_WARM);

const Bands = React.memo(function Bands({ bands }) {
  return bands.map((color, i) => (
    <View key={i} style={[styles.band, { backgroundColor: color }]} />
  ));
});

// Far to near: the crest's place across the sky, its height and roundness
const HILLS = [
  [0.12, 74, 0.55, "hillFar"],
  [0.78, 86, 0.6, "hillFar"],
  [0.42, 60, 0.7, "hillMid"],
  [1.02, 56, 0.5, "hillMid"],
  [0.05, 36, 0.8, "hillNear"],
  [0.7, 38, 1.1, "hillNear"],
];

const Hills = React.memo(function Hills({ width, scale }) {
  return HILLS.map(([x, crest, round, color], i) => {
    const r = width * round;
    return (
      <View
        key={i}
        style={{
          position: "absolute",
          left: x * width - r,
          bottom: crest * scale - 2 * r,
          width: 2 * r,
          height: 2 * r,
          borderRadius: r,
          backgroundColor: colors[color],
        }}
      />
    );
  });
});

/**
 * The sunrise at the top of every page (mirrors web FE `Sky`): a bead per thing
 * due today along the path of the sun, which climbs one bead with every tick.
 * The same sky follows the user from page to page, so work done anywhere is
 * seen everywhere. `slim` is every page but Today. `next` ({ name, onDone }) is
 * the bar with the next thing due, ticked from any page; null hides it.
 */
export default function Sky({ title, description, done, total, slim, next }) {
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const { height, arc, sun: sunSize, bead, hills } = slim ? SLIM : FULL;

  /** A point of the arc, as pixels from the left and top of the sky. */
  const place = ({ x, y }) => ({
    x: width * (arc.left + ((1 - arc.left - arc.right) * x) / 100),
    y: height - arc.bottom - ((height - arc.top - arc.bottom) * y) / 100,
  });

  const sun = place(sunPoint(done, total));
  const warmth = skyWarmth(done, total);
  const sunAt = useRef(new Animated.ValueXY(sun)).current;
  const warm = useRef(new Animated.Value(warmth)).current;
  useEffect(() => {
    const rise = Animated.parallel([
      Animated.spring(sunAt, {
        toValue: { x: sun.x, y: sun.y },
        friction: 9,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(warm, {
        toValue: warmth,
        duration: 1100,
        useNativeDriver: true,
      }),
    ]);
    rise.start();
    return () => rise.stop();
  }, [sun.x, sun.y, warmth, sunAt, warm]);

  const beads = useMemo(
    () => Array.from({ length: total }, (_, i) => beadPoint(i, total)),
    [total],
  );

  return (
    <View
      // Set at once, never animated: a changing height would move the page
      style={[styles.sky, { height }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width || window.width)}
      testID="sky"
    >
      <View style={StyleSheet.absoluteFill}>
        <Bands bands={DAWN_BANDS} />
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: warm }]}>
        <Bands bands={WARM_BANDS} />
      </Animated.View>

      <View
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          total === 0 ? "Nothing due today" : `${done} of ${total} done today`
        }
        testID="sky-arc"
      >
        <Animated.View
          style={[
            styles.sunAnchor,
            { transform: sunAt.getTranslateTransform() },
          ]}
        >
          <View style={[styles.glow, circle(sunSize * 1.75)]} />
          <View style={[styles.sun, circle(sunSize)]} />
        </Animated.View>
        {beads.map((point, i) => {
          const lit = i < done;
          const { x, y } = place(point);
          const Bead = lit ? Pop : View;
          return (
            // The key flips when a bead lights, so it remounts and pops
            <Bead
              key={`${i}-${lit}`}
              testID={lit ? "sky-bead-lit" : "sky-bead"}
              style={[
                styles.bead,
                lit && styles.beadLit,
                {
                  left: x - bead / 2,
                  top: y - bead / 2,
                  width: bead,
                  height: bead,
                  borderRadius: bead / 2,
                },
              ]}
            />
          );
        })}
      </View>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Hills width={width} scale={hills} />
      </View>

      <View style={styles.say} pointerEvents="none">
        <Text
          style={[styles.title, slim && styles.titleSlim]}
          accessibilityRole="header"
          numberOfLines={1}
        >
          {title}
        </Text>
        {/* Off Today the bar needs the second line's place */}
        {description && !(slim && next) ? (
          <Text
            style={[styles.line, slim && styles.lineSlim]}
            accessibilityLiveRegion="polite"
            testID="sky-line"
          >
            {description}
          </Text>
        ) : null}
      </View>

      {next ? (
        <View style={styles.next} testID="next-bar">
          <Text style={styles.nextName} numberOfLines={1}>
            Next: {next.name}
          </Text>
          <Pressable
            onPress={next.onDone}
            accessibilityRole="button"
            accessibilityLabel={`Done: ${next.name}`}
            style={({ pressed }) => [styles.nextButton, pressed && styles.nextPressed]}
          >
            <Text style={styles.nextButtonText}>Done</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** A circle centred on its anchor. */
const circle = (size) => ({
  left: -size / 2,
  top: -size / 2,
  width: size,
  height: size,
  borderRadius: size / 2,
});

const styles = themed(() => StyleSheet.create({
  sky: {
    overflow: "hidden",
    backgroundColor: colors.skyTop,
  },
  band: {
    flex: 1,
    // Bands meet on fractions of a pixel; the overlap hides the seams
    marginBottom: -1,
  },
  sunAnchor: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  },
  sun: {
    position: "absolute",
    backgroundColor: colors.gold,
  },
  glow: {
    position: "absolute",
    backgroundColor: colors.glow,
  },
  bead: {
    position: "absolute",
    borderWidth: 2,
    borderColor: colors.beadEmpty,
  },
  beadLit: {
    borderColor: colors.gold,
    backgroundColor: colors.gold,
  },
  say: {
    position: "absolute",
    left: spacing.xl,
    right: spacing.xl,
    top: spacing.md,
  },
  title: {
    ...type.hand,
    fontSize: 29,
    lineHeight: 40,
    color: colors.white,
  },
  titleSlim: {
    fontSize: 26,
    lineHeight: 36,
  },
  line: {
    ...type.callout,
    color: colors.white,
    maxWidth: "80%",
    // Stays readable where the sun passes behind it
    textShadowColor: "rgba(16, 42, 52, 0.85)",
    textShadowRadius: 4,
  },
  lineSlim: {
    maxWidth: "62%",
  },
  next: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: 3,
    height: HIT_TARGET + 6,
    borderRadius: (HIT_TARGET + 6) / 2,
    backgroundColor: colors.skyInk,
  },
  nextName: {
    ...type.callout,
    flex: 1,
    color: colors.white,
  },
  nextButton: {
    height: HIT_TARGET,
    minWidth: 72,
    paddingHorizontal: spacing.lg,
    borderRadius: HIT_TARGET / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gold,
  },
  nextPressed: {
    opacity: 0.85,
  },
  nextButtonText: {
    ...type.callout,
    fontWeight: "700",
    color: colors.onSun,
  },
}));
