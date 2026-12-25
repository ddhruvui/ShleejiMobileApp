/**
 * Shleeji design tokens — the single source for colour, type, spacing, shape
 * and elevation. Screens and components import from here instead of writing
 * hex values or font sizes inline, so the whole app reads as one system.
 *
 * Direction ("one sunrise"): a quiet cool canvas, one deep teal for everything
 * interactive, and saffron and gold only where something was earned — a lit
 * bead, the sun, a kept streak. The same light and dark palettes as the web app
 * (TaskAtHandFE `src/index.css`); `useTheme.js` picks one.
 * Semantic tones (success / danger / warning / info) each come as a strong
 * colour, a soft background and an accessible text colour.
 */
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const LIGHT = {
  // Brand (Nocturnal teal)
  primary: "#114C5A",
  primaryPressed: "#0D3F4B",
  primarySoft: "#E0ECE7",
  primaryBorder: "#B5CFCA",
  primaryText: "#114C5A",
  onPrimary: "#FFFFFF",

  // Saffron: something was earned — a lit bead, a kept streak.
  accent: "#FF9932",
  accentSoft: "#FFECCD",
  accentBorder: "#F5CF9C",
  accentText: "#8F4A00",

  success: "#1F7A5C",
  successSoft: "#DCEFE6",
  successBorder: "#B3D9C8",
  successText: "#14614A",

  danger: "#A02F1A",
  dangerSoft: "#FBE6E0",
  dangerBorder: "#EFC2B6",
  dangerText: "#A02F1A",
  dangerPressed: "#862513",
  dangerOnDark: "#FF6B6B",
  onTone: "#FFFFFF", // on a strong success, warning, info or danger

  warning: "#B86A00",
  warningSoft: "#FFECCD",
  warningBorder: "#F5CF9C",
  warningText: "#8F4A00",

  info: "#114C5A",
  infoSoft: "#E0ECE7",
  infoBorder: "#B5CFCA",
  infoText: "#114C5A",

  // Progress and the calendar
  gold: "#FFC801", // today's bead, the sun
  onSun: "#172B36", // text on saffron and gold
  moment: "#FFE9BD", // a milestone's card
  trip: "#CFE3DA",
  duty: "#FFD9AD",

  // The sunrise header: a picture, not surfaces
  skyTop: "#234F5E",
  skyEdge: "#173945", // the strip behind the status bar, where the sky starts
  skyInk: "#0F2A34",
  hillFar: "#3F7078",
  hillMid: "#1D4D59",
  hillNear: "#12323D",
  glow: "rgba(255, 200, 1, 0.28)",
  beadEmpty: "rgba(255, 255, 255, 0.8)",

  // Neutrals
  bg: "#F1F6F4",
  surface: "#FBFDFC",
  surfaceMuted: "#EAF2EE",
  surfaceSunken: "#DCE9E3",
  border: "#D3E2DC",
  borderStrong: "#7F979C",
  divider: "#E3EDE8",

  text: "#172B36",
  textSecondary: "#4C626B",
  textTertiary: "#566C74",
  textDisabled: "#93A6AB",
  textInverse: "#FFFFFF",

  // Journal paper — the ruled page the Journal tab writes on.
  paper: "#FBF8F0",
  paperEdge: "#ECE5D4",
  paperBack: "#F3EEE2",
  paperRule: "rgba(64, 104, 176, 0.20)",
  paperMargin: "rgba(208, 72, 72, 0.50)",
  paperSpine: "rgba(80, 60, 30, 0.10)",
  ink: "#23252E",
  inkMuted: "#6C675A",
  inkSubtle: "#9A9483",
  inkStamp: "#B5343A",

  overlay: "rgba(15, 18, 30, 0.45)",
  scrim: "rgba(6, 8, 14, 0.97)",
  white: "#FFFFFF",
  black: "#000000",
};

/**
 * The same tokens at night: the web's dark theme. Whatever is not here (the
 * sunrise, saffron and gold) looks the same in both.
 */
const DARK = {
  ...LIGHT,
  primary: "#1F6B7C",
  primaryPressed: "#267C8F",
  primarySoft: "#1E3643",
  primaryBorder: "#35535F",
  primaryText: "#8CCAD2",
  accentSoft: "#43351B",
  accentBorder: "#6B5426",
  accentText: "#FFBD7A",
  success: "#4FB892",
  successSoft: "#17382F",
  successBorder: "#2B5A4B",
  successText: "#84D3B4",
  danger: "#C4523B",
  dangerSoft: "#43241F",
  dangerBorder: "#6B3A31",
  dangerText: "#FFB4A2",
  dangerPressed: "#D1604A",
  onTone: "#0E1B22",
  warning: "#FF9932",
  warningSoft: "#43351B",
  warningBorder: "#6B5426",
  warningText: "#FFBD7A",
  info: "#8CCAD2",
  infoSoft: "#1E3643",
  infoBorder: "#35535F",
  infoText: "#8CCAD2",
  moment: "#4A3A16",
  trip: "#2C5148",
  duty: "#6B4519",
  bg: "#0E1B22",
  surface: "#172B36",
  surfaceMuted: "#1C3440",
  surfaceSunken: "#254250",
  border: "#29424E",
  borderStrong: "#6B878F",
  divider: "#223B47",
  text: "#E9F1EF",
  textSecondary: "#A4B9BD",
  textTertiary: "#9BB1B6",
  textDisabled: "#6B878F",
  paper: "#25221D",
  paperEdge: "#1B1915",
  paperBack: "#2B2822",
  paperRule: "rgba(150, 172, 214, 0.13)",
  paperMargin: "rgba(232, 104, 104, 0.38)",
  paperSpine: "rgba(0, 0, 0, 0.35)",
  ink: "#EBE5D6",
  inkMuted: "#A8A191",
  inkSubtle: "#959080",
  inkStamp: "#F07D7D",
  overlay: "rgba(4, 12, 16, 0.66)",
};

/* ── The theme now shown ─────────────────────────────────────────────────
   Styles are read while rendering, so switching rewrites the tokens and every
   `themed` sheet in place and the app renders again from the top (`App`):
   nothing is unmounted, so nothing being typed is lost. Any style or map made
   from `colors` outside a component must be `themed`. */

/** The colours of the theme now shown. */
export const colors = { ...LIGHT };

let scheme = "light";
const rebuilds = [];

/** A module-level object or list made from the tokens, kept up to date. */
export function themed(make) {
  const made = make();
  rebuilds.push(() => Object.assign(made, make()));
  return made;
}

/** Show a theme. Called while `App` renders, before anything reads a style. */
export function applyScheme(next) {
  if (next === scheme) return;
  scheme = next;
  Object.assign(colors, next === "dark" ? DARK : LIGHT);
  for (const rebuild of rebuilds) rebuild();
}

/** Soft tints cycled by lists that want a little warmth (affirmations, avatars). */
export const tints = themed(() => [
  { bg: colors.primarySoft, fg: colors.primaryText, border: colors.primaryBorder },
  { bg: colors.accentSoft, fg: colors.accentText, border: colors.accentBorder },
  { bg: colors.successSoft, fg: colors.successText, border: colors.successBorder },
  { bg: colors.infoSoft, fg: colors.infoText, border: colors.infoBorder },
]);

/** Stable tint for a string (e.g. a person's name) so it never reshuffles. */
export function tintFor(key = "") {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return tints[Math.abs(hash) % tints.length];
}

/**
 * The sky behind the sunrise, top to bottom, before the first tick and with
 * everything done. `Sky` paints them as bands (no gradient package needed).
 */
export const SKY_DAWN = [
  [0, "#234F5E"],
  [0.7, "#7FA6A8"],
  [1, "#B9CFCA"],
];
export const SKY_WARM = [
  [0, "#2C6271"],
  [0.62, "#E9A765"],
  [1, "#FFD79A"],
];

/**
 * Handwriting for titles and quotes, from the fonts the phone already has
 * (the web app's Patrick Hand would need a font package).
 */
export const HAND_FONT = Platform.select({
  ios: "Noteworthy",
  android: "casual",
  default: "Patrick Hand, Segoe Print, Bradley Hand, cursive",
});

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  pill: 999,
};

/** Type ramp (system font: SF Pro on iOS, Roboto on Android). */
export const type = themed(() => ({
  largeTitle: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.5,
    color: colors.text,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
    letterSpacing: -0.3,
    color: colors.text,
  },
  // Handwritten: page titles, moments, affirmations and quotes
  hand: {
    fontFamily: HAND_FONT,
    fontSize: 22,
    lineHeight: 30,
    color: colors.text,
  },
  headline: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "600",
    color: colors.text,
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "400",
    color: colors.text,
  },
  bodyStrong: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    color: colors.text,
  },
  callout: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "500",
    color: colors.text,
  },
  subhead: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "400",
    color: colors.textSecondary,
  },
  footnote: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "400",
    color: colors.textSecondary,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  overline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: colors.textTertiary,
  },
  // Journal page (ink on paper; lines sit on the 32pt ruling)
  journalLine: {
    fontSize: 17,
    lineHeight: 32,
    fontWeight: "400",
    color: colors.ink,
  },
  journalSection: {
    fontSize: 19,
    lineHeight: 32,
    fontWeight: "600",
    color: colors.ink,
  },
  journalDate: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: "600",
    color: colors.ink,
  },
}));

export const shadows = {
  card: {
    shadowColor: "#172B36",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  raised: {
    shadowColor: "#172B36",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 8,
  },
  floating: {
    shadowColor: "#172B36",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 14,
  },
};

/** Journal page geometry: every line sits on one ruled line of this height. */
export const JOURNAL_LINE = 32;
/** Width of the margin column (left of the red margin line) holding the "–". */
export const JOURNAL_MARGIN = 40;

/** Minimum touch target (Apple HIG 44pt / Material 48dp). */
export const HIT_TARGET = 44;
export const hitSlop = { top: 8, bottom: 8, left: 8, right: 8 };

/** Floating tab bar geometry — App.js draws it, screens clear it. */
export const TAB_BAR_HEIGHT = 64;
export const TAB_BAR_SIDE_GAP = 12;

/** Distance from the screen's bottom edge to the floating tab bar. */
export function tabBarBottomOffset(bottomInset) {
  return Math.max(bottomInset - 8, 12);
}

/**
 * Bottom padding a scrolling screen needs so its last row clears the floating
 * tab bar (which overlaps content) plus a little breathing room.
 */
export function useBottomClearance(extra = spacing.lg) {
  const insets = useSafeAreaInsets();
  return tabBarBottomOffset(insets.bottom) + TAB_BAR_HEIGHT + extra;
}

const theme = { colors, tints, spacing, radii, type, shadows };
export default theme;
