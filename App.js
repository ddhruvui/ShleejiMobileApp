import React, { useMemo } from "react";
import { View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import Shell from "./screens/Shell";
import { applyScheme, colors } from "./theme";
import { ThemeContext, useThemeChoice } from "./theme/useTheme";

export default function App() {
  const { theme, setTheme, scheme, ready } = useThemeChoice();
  const choice = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  // Before anything below reads a style; the Shell then renders with it
  applyScheme(scheme);

  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={choice}>
        {ready ? <Shell /> : <View style={{ flex: 1, backgroundColor: colors.bg }} />}
      </ThemeContext.Provider>
      {/* The sunrise runs up behind the status bar on every page */}
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
