import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Appearance, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Where the choice is kept: on this phone only, as the web keeps its own. */
export const THEME_STORAGE_KEY = "tah-theme";

/** The choices, in the order they are offered. */
export const THEMES = [
  { key: "system", label: "System", icon: "contrast-outline", hint: "Follows your phone" },
  { key: "light", label: "Light", icon: "sunny-outline" },
  { key: "dark", label: "Dark", icon: "moon-outline" },
];

/** `{ theme, setTheme }` for the app below `App`. */
export const ThemeContext = createContext({ theme: "system", setTheme: () => {} });
export const useTheme = () => useContext(ThemeContext);

/**
 * The theme choice (mirrors web FE `useTheme`): follow the phone, or stay light
 * or dark. `scheme` is the one to show; `ready` turns true once the saved choice
 * was read, so a pinned theme never flashes the other one. A storage failure
 * only means the choice doesn't last.
 */
export function useThemeChoice() {
  const phone = useColorScheme();
  const [theme, setChoice] = useState("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (THEMES.some((t) => t.key === saved)) setChoice(saved);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  // The parts the phone draws: date pickers, the keyboard, alerts
  useEffect(() => {
    if (ready) Appearance.setColorScheme?.(theme === "system" ? "unspecified" : theme);
  }, [ready, theme]);

  const setTheme = useCallback((next) => {
    setChoice(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
  }, []);

  const wanted = theme === "system" ? phone : theme;
  return { theme, setTheme, ready, scheme: wanted === "dark" ? "dark" : "light" };
}
