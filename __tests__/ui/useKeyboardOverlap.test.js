import { act, renderHook } from "@testing-library/react-native";
import { Dimensions, Keyboard, Platform } from "react-native";
import useKeyboardOverlap from "../../components/ui/useKeyboardOverlap";

// Found on the Android emulator: with edge-to-edge the keyboard event's
// `height` is netted against the navigation bar (it came through as -24), and
// RN's KeyboardAvoidingView left the nav bar's height behind after the
// keyboard hid. The hook measures from the keyboard's top edge instead.
describe("useKeyboardOverlap", () => {
  const realOS = Platform.OS;
  let listeners;

  beforeEach(() => {
    listeners = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation((event, cb) => {
      listeners[event] = cb;
      return { remove: () => delete listeners[event] };
    });
    jest.spyOn(Dimensions, "get").mockReturnValue({ width: 411, height: 914, scale: 2.6, fontScale: 1 });
  });

  afterEach(() => {
    Platform.OS = realOS;
    jest.restoreAllMocks();
  });

  it("on Android, is the keyboard's reach into the window while open, and 0 once hidden", () => {
    Platform.OS = "android";
    const { result } = renderHook(() => useKeyboardOverlap(true));
    expect(result.current).toBe(0);
    act(() => listeners.keyboardDidShow({ endCoordinates: { screenY: 578, height: 312 } }));
    expect(result.current).toBe(336);
    act(() => listeners.keyboardDidHide({}));
    expect(result.current).toBe(0);
  });

  it("ignores a netted-out height (edge-to-edge) and never goes negative", () => {
    Platform.OS = "android";
    const { result } = renderHook(() => useKeyboardOverlap(true));
    act(() => listeners.keyboardDidShow({ endCoordinates: { screenY: 950, height: -24 } }));
    expect(result.current).toBe(0);
  });

  it("does nothing on iOS (KeyboardAvoidingView handles it) or while inactive", () => {
    Platform.OS = "ios";
    renderHook(() => useKeyboardOverlap(true));
    expect(Keyboard.addListener).not.toHaveBeenCalled();
    Platform.OS = "android";
    renderHook(() => useKeyboardOverlap(false));
    expect(Keyboard.addListener).not.toHaveBeenCalled();
  });

  it("stops listening when it unmounts", () => {
    Platform.OS = "android";
    const { unmount } = renderHook(() => useKeyboardOverlap(true));
    expect(Object.keys(listeners).sort()).toEqual(["keyboardDidHide", "keyboardDidShow"]);
    unmount();
    expect(listeners).toEqual({});
  });
});
