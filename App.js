import React from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import Shell from "./screens/Shell";

export default function App() {
  return (
    <SafeAreaProvider>
      <Shell />
      {/* The sunrise runs up behind the status bar on every page */}
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
