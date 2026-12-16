import React from "react";
import { Text, StyleSheet } from "react-native";
import { parseMarkup } from "../utils/journalMarkup";

/**
 * Marked-up text (`**bold**`, `__underline__`, `~~strike~~` — see
 * `utils/journalMarkup.js`) rendered as nested <Text> runs. Used by the
 * Journal page and by task notes (TaskCard, Projects rows, the notes field's
 * preview). Extra props (`numberOfLines`, accessibility…) go to the outer Text.
 */
export default function FormattedText({ markup, style, ...textProps }) {
  const runs = parseMarkup(markup || "");
  return (
    <Text style={style} {...textProps}>
      {runs.map((r, i) => {
        const deco = [r.u && "underline", r.s && "line-through"].filter(Boolean).join(" ");
        return (
          <Text key={i} style={[r.b && styles.bold, deco ? { textDecorationLine: deco } : null]}>
            {r.text}
          </Text>
        );
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: "700" },
});
