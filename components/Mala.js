import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import Pop from "./Pop";
import { malaOf } from "../utils/sunrise";
import { colors, themed } from "../theme";

const PER_ROW = 27;
const GAP = 3;

/**
 * A habit's 108 beads, one per day kept (mirrors web FE `Mala`). A miss or a
 * fresh start never takes one away; after 108 the next round begins and the
 * full ones are counted. `beads` includes today; `today` colours its bead gold,
 * `waiting` outlines the one today can still add.
 */
export default function Mala({ beads, today, waiting }) {
  const { lit, full } = malaOf(beads);
  // Whole-pixel beads, so every row holds exactly 27
  const [size, setSize] = useState(8);
  return (
    <View
      style={styles.mala}
      onLayout={(e) =>
        setSize(
          Math.min(
            16,
            Math.floor((e.nativeEvent.layout.width - GAP * (PER_ROW - 1)) / PER_ROW),
          ),
        )
      }
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${lit} of 108 beads lit${full > 0 ? `, ${full} full before it` : ""}`}
    >
      {[0, 1, 2, 3].map((row) => (
        <View key={row} style={styles.row}>
          {Array.from({ length: PER_ROW }, (_, col) => {
            const i = row * PER_ROW + col;
            const isToday = today && i === lit - 1;
            const Bead = isToday ? Pop : View;
            return (
              <Bead
                key={`${i}-${isToday}`}
                style={[
                  { width: size, height: size, borderRadius: size / 2 },
                  styles.bead,
                  i < lit && styles.lit,
                  isToday && styles.today,
                  waiting && i === lit && styles.next,
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  mala: {
    gap: GAP,
  },
  row: {
    flexDirection: "row",
    gap: GAP,
  },
  bead: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    opacity: 0.6,
  },
  lit: {
    opacity: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  today: {
    borderColor: colors.gold,
    backgroundColor: colors.gold,
  },
  next: {
    opacity: 1,
    borderWidth: 2,
    borderColor: colors.accent,
  },
}));
