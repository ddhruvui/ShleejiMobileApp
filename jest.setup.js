/* Global mocks for the jest-expo test environment. Network-backed modules
   (api/*) are mocked per test file — no test ever reaches a real backend. */
import mockSafeAreaContext from "react-native-safe-area-context/jest/mock";

jest.mock("react-native-safe-area-context", () => mockSafeAreaContext);

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));

/* A phone's files, in memory: `files` maps each uri to where it came from.
   Everything in the picker's cache ("file:///cache/…") exists until deleted. */
jest.mock("expo-file-system/legacy", () => {
  const files = new Map();
  const take = (uri) => {
    if (files.has(uri)) return files.get(uri);
    if (uri.startsWith("file:///docs/") || uri.includes("gone")) {
      throw new Error(`${uri} doesn't exist`);
    }
    return uri;
  };
  return {
    files,
    documentDirectory: "file:///docs/",
    makeDirectoryAsync: jest.fn(async () => {}),
    readDirectoryAsync: jest.fn(async (folder) =>
      [...files.keys()].filter((f) => f.startsWith(folder)).map((f) => f.slice(folder.length)),
    ),
    getInfoAsync: jest.fn(async (uri) => {
      try {
        take(uri);
        return { exists: true };
      } catch {
        return { exists: false };
      }
    }),
    copyAsync: jest.fn(async ({ from, to }) => void files.set(to, take(from))),
    moveAsync: jest.fn(async ({ from, to }) => {
      files.set(to, take(from));
      files.delete(from);
    }),
    deleteAsync: jest.fn(async (uri) => void files.delete(uri)),
    downloadAsync: jest.fn(async (url, to) => {
      files.set(to, url);
      return { status: 200, uri: to };
    }),
  };
});

jest.mock("expo-image-picker", () => ({
  MediaTypeOptions: { Images: "Images" },
  requestMediaLibraryPermissionsAsync: jest.fn(() =>
    Promise.resolve({ status: "granted" }),
  ),
  launchImageLibraryAsync: jest.fn(() => Promise.resolve({ canceled: true })),
}));

jest.mock("./utils/notifications", () => ({
  syncDailyReminders: jest.fn(() => Promise.resolve()),
}));

jest.mock("@react-native-community/datetimepicker", () => {
  const { View } = require("react-native");
  const Picker = (props) => <View testID="datetimepicker" {...props} />;
  return { __esModule: true, default: Picker };
});

/* Icon fonts load asynchronously and re-render outside act(); tests don't
   need the glyphs, so icons render as an empty, non-accessible Text. */
jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  const Icon = ({ name, size, color, style }) =>
    React.createElement(Text, {
      testID: `icon-${name}`,
      style,
      accessible: false,
      importantForAccessibility: "no",
    });
  return { __esModule: true, Ionicons: Icon, MaterialCommunityIcons: Icon };
});
