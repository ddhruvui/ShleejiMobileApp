import { useEffect, useState } from "react";
import { Dimensions, Keyboard, Platform } from "react-native";

/**
 * How far the open keyboard reaches into the window on Android (0 when it is
 * hidden, and always 0 on iOS, where KeyboardAvoidingView does the job).
 *
 * Why not KeyboardAvoidingView on Android: with edge-to-edge (app.json
 * `edgeToEdgeEnabled`) the window is not resized for the keyboard, and RN's
 * KeyboardAvoidingView keeps the navigation bar's height as padding after the
 * keyboard hides — a sheet then floats ~26dp above the bottom with the tab bar
 * showing under it. Measured from the keyboard's top edge, not its `height`
 * (which edge-to-edge reports net of the navigation bar, even negative).
 * Pad the keyboard-facing container's bottom by this on Android, using a plain
 * View (a disabled KeyboardAvoidingView still writes paddingBottom: 0).
 */
export default function useKeyboardOverlap(active = true) {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android" || !active) return undefined;
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      const top = e?.endCoordinates?.screenY;
      const windowHeight = Dimensions.get("window").height;
      setOverlap(typeof top === "number" ? Math.max(0, windowHeight - top) : 0);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => setOverlap(0));
    return () => {
      show.remove();
      hide.remove();
      setOverlap(0);
    };
  }, [active]);
  return overlap;
}
