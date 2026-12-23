import { Clipboard } from "react-native";

/**
 * Put plain text on the phone's clipboard.
 *
 * Uses React Native's built-in Clipboard, which is deprecated but already
 * inside every installed APK. `expo-clipboard` would add native code: an
 * `eas update` using it crashes an APK built before it was added (the runtime
 * version stays 1.0.0). If an RN upgrade drops the built-in one, install
 * `expo-clipboard`, make a new APK, and change this file only.
 */
export function copyText(text) {
  Clipboard.setString(text);
}
