import React from "react";
import { Dimensions, Image } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as ImagePicker from "expo-image-picker";
import DreamBoard from "../components/DreamBoard";
import * as affirmationsApi from "../api/affirmations";
import * as dreamsApi from "../api/dreams";
import * as photosApi from "../api/photos";
import * as projectsApi from "../api/projects";
import * as FileSystem from "expo-file-system/legacy";
import * as dreamPhotos from "../state/dreamPhotos";

jest.mock("../api/affirmations", () => ({
  getAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(() => Promise.resolve({})),
}));
jest.mock("../api/dreams", () => ({
  getAll: jest.fn(),
  create: jest.fn(() => Promise.resolve({})),
  update: jest.fn(() => Promise.resolve({})),
  remove: jest.fn(() => Promise.resolve({})),
}));
jest.mock("../api/photos", () => ({
  getAll: jest.fn(),
  upload: jest.fn(),
  update: jest.fn(() => Promise.resolve({})),
  remove: jest.fn(() => Promise.resolve({})),
  sized: (url, width) => `${url}?w=${width}`,
}));
jest.mock("../api/projects", () => ({ create: jest.fn(() => Promise.resolve({})) }));

const GOALS = [{ _id: "g1", name: "Improve Health" }];
const PHOTOS = [
  { _id: "p1", url: "https://ik.io/sea.jpg", caption: "The sea", goalId: "g1", width: 100, height: 150 },
  { _id: "p2", url: "https://ik.io/hut.jpg", caption: "", goalId: null, width: 100, height: 100 },
];
// Pictures picked before the board was shared: only on this phone
const LOCAL = [
  { id: 1, uri: "file:///a.jpg", width: 100, height: 150 },
  { id: 2, uri: "file:///b.jpg", width: 100, height: 100 },
];
const AFFIRMATIONS = [
  { _id: "a1", name: "I am calm and focused" },
  { _id: "a2", name: "Progress over perfection" },
];
const NOT_SET_UP = Object.assign(new Error("Photo storage is not set up"), { status: 503 });

const OFFLINE = new TypeError("Network request failed");

/** Where the pictures waiting on the phone came from, in order. */
const onPhone = async () =>
  JSON.parse((await AsyncStorage.getItem("dreamPhotos")) ?? "[]").map(
    (p) => FileSystem.files.get(p.uri) ?? p.uri,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  FileSystem.files.clear();
  dreamPhotos.restart();
  affirmationsApi.getAll.mockResolvedValue(AFFIRMATIONS);
  dreamsApi.getAll.mockResolvedValue([]);
  photosApi.getAll.mockResolvedValue(PHOTOS);
  photosApi.upload.mockImplementation((p) =>
    Promise.resolve({ _id: `up-${p.uri}`, url: `https://ik.io/${p.uri}`, caption: "", goalId: null }),
  );
});

async function renderDream({ local, onOpenProjects = jest.fn() } = {}) {
  if (local) await AsyncStorage.setItem("dreamPhotos", JSON.stringify(local));
  const view = render(<DreamBoard goals={GOALS} onOpenProjects={onOpenProjects} />);
  await act(() => dreamPhotos.sync()); // joins the one the board started
  await screen.findByText("I am calm and focused");
  await waitFor(() => expect(screen.queryByText("Loading your board…")).toBeNull());
  return view;
}

describe("Dream Board", () => {
  it("shows the shared board, sized for the phone, then lines to read and dreams to try", async () => {
    await renderDream();
    const sea = screen.getByLabelText("The sea");
    expect(within(sea).getByText("Improve Health")).toBeTruthy();
    expect(screen.getByLabelText("Dream photo 2 of 2")).toBeTruthy();
    expect(screen.getAllByRole("header").map((h) => h.props.children)).toEqual([
      "Your board",
      "Affirmations",
      "Dreams to try",
    ]);
    expect(screen.queryByTestId("dream-local")).toBeNull();
  });

  it("holds the screen awake only while shown", async () => {
    const view = await renderDream();
    expect(activateKeepAwakeAsync).toHaveBeenCalledWith("dream-board");
    view.unmount();
    expect(deactivateKeepAwake).toHaveBeenCalledWith("dream-board");
  });

  it("invites a first picture and a first affirmation when both are empty", async () => {
    affirmationsApi.getAll.mockResolvedValue([]);
    photosApi.getAll.mockResolvedValue([]);
    render(<DreamBoard goals={[]} />);
    expect(await screen.findByText("No pictures yet.")).toBeTruthy();
    expect(await screen.findByText("No affirmations yet — add one!")).toBeTruthy();
  });

  describe("pictures only on the phone", () => {
    it("uploads the waiting ones by itself, in order", async () => {
      await renderDream({ local: LOCAL });
      expect(photosApi.upload).toHaveBeenCalledTimes(2);
      expect(photosApi.upload.mock.calls.map(([p]) => p.id)).toEqual([1, 2]);
      expect(await onPhone()).toEqual([]);
      expect(screen.queryByTestId("dream-local")).toBeNull();
      expect(screen.getByLabelText("Dream photo 4 of 4")).toBeTruthy();
    });

    it("keeps whatever did not upload, and tries it again when asked", async () => {
      photosApi.upload
        .mockResolvedValueOnce({ _id: "up1", url: "https://ik.io/a.jpg", caption: "", goalId: null })
        .mockRejectedValueOnce(OFFLINE);
      await renderDream({ local: LOCAL });
      expect(screen.getByText(/Couldn't upload: Network request failed/)).toBeTruthy();
      expect(await onPhone()).toEqual(["file:///b.jpg"]);
      expect(screen.getByLabelText("Dream photo 4 of 4, only on this phone")).toBeTruthy();
      expect(screen.getByText("1 picture is only on this phone.")).toBeTruthy();

      photosApi.getAll.mockResolvedValue([
        ...PHOTOS,
        { _id: "up1", url: "https://ik.io/a.jpg", caption: "", goalId: null },
      ]);
      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "Upload it" }));
        await dreamPhotos.sync(); // joins the one the button started
      });
      expect(screen.queryByTestId("dream-local")).toBeNull();
      expect(await onPhone()).toEqual([]);
      expect(screen.queryByText(/Couldn't upload/)).toBeNull();
      expect(screen.getByLabelText("Dream photo 4 of 4")).toBeTruthy();
    });

    it("adds a new picture to the phone first, so nothing is lost without picture storage", async () => {
      photosApi.upload.mockRejectedValue(NOT_SET_UP);
      ImagePicker.launchImageLibraryAsync.mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: "file:///new.jpg", width: 50, height: 50 }],
      });
      await renderDream();
      fireEvent.press(screen.getByLabelText("Add pictures"));
      expect(await screen.findByText(/Picture storage isn't set up yet/)).toBeTruthy();
      expect(await onPhone()).toEqual(["file:///new.jpg"]);
      expect(screen.getByLabelText("Dream photo 3 of 3, only on this phone")).toBeTruthy();
    });

    it("sends a new picture straight to the board when it can", async () => {
      ImagePicker.launchImageLibraryAsync.mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: "file:///new.jpg", width: 50, height: 50 }],
      });
      await renderDream();
      fireEvent.press(screen.getByLabelText("Add pictures"));
      expect(await screen.findByLabelText("Dream photo 3 of 3")).toBeTruthy();
      expect(await onPhone()).toEqual([]);
    });

    it("shows the last board and the waiting ones without a network", async () => {
      const online = await renderDream();
      online.unmount();
      dreamPhotos.restart();
      photosApi.getAll.mockRejectedValue(OFFLINE);
      dreamsApi.getAll.mockRejectedValue(OFFLINE);
      await renderDream({ local: LOCAL });
      expect(screen.getByTestId("dream-offline")).toBeTruthy();
      expect(screen.queryByText(/Action failed/)).toBeNull(); // said once, calmly
      expect(screen.getByText("Couldn't load these. Pull down to try again.")).toBeTruthy();
      const sea = screen.getByLabelText("The sea");
      expect(within(sea).UNSAFE_getByType(Image).props.source.uri).toBe(
        "file:///docs/dream-photos/board-p1.jpg",
      );
      expect(screen.getByLabelText("Dream photo 3 of 4, only on this phone")).toBeTruthy();
      expect(await onPhone()).toHaveLength(2);
      expect(photosApi.upload).not.toHaveBeenCalled();
    });

    it("doesn't call the board empty when it was never read", async () => {
      photosApi.getAll.mockRejectedValue(OFFLINE);
      await renderDream();
      expect(screen.getByText("Your pictures aren't on this phone yet.")).toBeTruthy();
      expect(screen.queryByText("No pictures yet.")).toBeNull();
    });

    it("never writes over a list it could not read", async () => {
      await AsyncStorage.setItem("dreamPhotos", JSON.stringify(LOCAL));
      const read = AsyncStorage.getItem.getMockImplementation();
      AsyncStorage.getItem.mockRejectedValue(new Error("Storage is busy"));
      ImagePicker.launchImageLibraryAsync.mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: "file:///new.jpg", width: 50, height: 50 }],
      });
      render(<DreamBoard goals={GOALS} />);
      await screen.findByText("Action failed: Storage is busy");
      fireEvent.press(screen.getByLabelText("Add pictures"));
      await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled());
      await act(async () => {});
      AsyncStorage.getItem.mockImplementation(read);
      expect(await onPhone()).toEqual(LOCAL.map((p) => p.uri));
      expect(photosApi.upload).not.toHaveBeenCalled();
    });
  });

  describe("full screen", () => {
    const { width, height } = Dimensions.get("window");
    const swipeTo = (page) =>
      fireEvent.scroll(screen.getAllByLabelText("The sea").at(-1), {
        nativeEvent: {
          contentOffset: { x: page * width, y: 0 },
          contentSize: { width: width * PHOTOS.length, height },
          layoutMeasurement: { width, height },
        },
      });

    it("swipes between pictures, with no controls to move or delete them", async () => {
      await renderDream();
      fireEvent.press(screen.getByLabelText("The sea"));
      expect(screen.getByText("1 / 2")).toBeTruthy();
      swipeTo(1);
      expect(screen.getByText("2 / 2")).toBeTruthy();
      for (const name of ["Move earlier", "Move later", "Take it off", "Words"]) {
        expect(screen.queryByRole("button", { name })).toBeNull();
      }
    });

    it("turns with the arrows at the sides, which are missing at the ends", async () => {
      await renderDream();
      fireEvent.press(screen.getByLabelText("The sea"));
      expect(screen.queryByRole("button", { name: "Previous picture" })).toBeNull();
      fireEvent.press(screen.getByRole("button", { name: "Next picture" }));
      expect(screen.getByText("2 / 2")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Next picture" })).toBeNull();
      fireEvent.press(screen.getByRole("button", { name: "Previous picture" }));
      expect(screen.getByText("1 / 2")).toBeTruthy();
      // Turning is not moving
      expect(photosApi.update).not.toHaveBeenCalled();
    });

    it("chooses the goal a picture belongs to, and leaves its words alone", async () => {
      await renderDream();
      fireEvent.press(screen.getByLabelText("Dream photo 2 of 2"));
      fireEvent.press(screen.getByRole("button", { name: "Goal" }));
      expect(screen.queryByLabelText("What it stands for")).toBeNull();
      fireEvent.press(screen.getByRole("button", { name: "Improve Health" }));
      fireEvent.press(screen.getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(photosApi.update).toHaveBeenCalledWith("p2", { goalId: "g1" }),
      );
      await waitFor(() => expect(screen.queryByTestId("photo-sheet")).toBeNull());
    });

    it("closes when the picture is tapped", async () => {
      await renderDream();
      fireEvent.press(screen.getByLabelText("The sea"));
      fireEvent.press(screen.getAllByLabelText("The sea").at(-1));
      expect(screen.queryByText("1 / 2")).toBeNull();
    });
  });

  describe("edit mode", () => {
    const startEditing = () =>
      fireEvent.press(screen.getByRole("button", { name: "Edit pictures" }));

    it("starts and stops with the pencil; a tap opens nothing meanwhile", async () => {
      await renderDream();
      expect(screen.queryByLabelText("Reorder The sea")).toBeNull();
      startEditing();
      expect(screen.getByLabelText("Reorder The sea")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Delete The sea" })).toBeTruthy();
      expect(screen.queryByRole("imagebutton")).toBeNull();
      fireEvent.press(screen.getByRole("button", { name: "Done editing pictures" }));
      expect(screen.queryByLabelText("Reorder The sea")).toBeNull();
      expect(screen.getByRole("imagebutton", { name: "The sea" })).toBeTruthy();
    });

    it("has no pencil without pictures", async () => {
      photosApi.getAll.mockResolvedValue([]);
      await renderDream();
      expect(screen.queryByRole("button", { name: "Edit pictures" })).toBeNull();
    });

    it("moves a picture by its grip", async () => {
      await renderDream();
      startEditing();
      photosApi.getAll.mockResolvedValue([PHOTOS[1], PHOTOS[0]]);
      fireEvent(screen.getByLabelText("Reorder The sea"), "accessibilityAction", {
        nativeEvent: { actionName: "moveDown" },
      });
      await waitFor(() => expect(photosApi.update).toHaveBeenCalledWith("p1", { priority: 1 }));
      expect(await screen.findByLabelText("Reorder Dream photo 1 of 2")).toBeTruthy();
    });

    it("keeps pictures only on the phone after the shared ones, in their own order", async () => {
      photosApi.upload.mockRejectedValue(OFFLINE);
      await renderDream({ local: LOCAL });
      startEditing();
      const first = screen.getByLabelText("Reorder Dream photo 3 of 4");
      expect(first.props.accessibilityActions.map((a) => a.name)).toEqual(["moveDown"]);
      fireEvent(first, "accessibilityAction", { nativeEvent: { actionName: "moveDown" } });
      await waitFor(async () =>
        expect(await onPhone()).toEqual(["file:///b.jpg", "file:///a.jpg"]),
      );
      expect(photosApi.update).not.toHaveBeenCalled();
    });

    it("asks before deleting one", async () => {
      await renderDream();
      startEditing();
      fireEvent.press(screen.getByRole("button", { name: "Delete The sea" }));
      expect(await screen.findByText("Delete this picture?")).toBeTruthy();
      expect(photosApi.remove).not.toHaveBeenCalled();
      photosApi.getAll.mockResolvedValue([PHOTOS[1]]);
      fireEvent.press(screen.getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(photosApi.remove).toHaveBeenCalledWith("p1"));
      expect(await screen.findByLabelText("Reorder Dream photo 1 of 1")).toBeTruthy();
    });

    it("warns when the one deleted is only on this phone", async () => {
      photosApi.upload.mockRejectedValue(OFFLINE);
      await renderDream({ local: LOCAL });
      startEditing();
      fireEvent.press(
        screen.getByRole("button", { name: "Delete Dream photo 3 of 4, only on this phone" }),
      );
      expect(await screen.findByText(/only on this phone, so it can't be brought back/)).toBeTruthy();
      expect(await onPhone()).toHaveLength(2);
      fireEvent.press(screen.getByRole("button", { name: "Delete" }));
      await waitFor(async () => expect(await onPhone()).toEqual(["file:///b.jpg"]));
      expect(photosApi.remove).not.toHaveBeenCalled();
    });
  });

  describe("dreams to try", () => {
    const DREAM = { _id: "d1", name: "Learn pottery" };

    it("turns one into a project, then opens Projects", async () => {
      dreamsApi.getAll.mockResolvedValue([DREAM]);
      const onOpenProjects = jest.fn();
      await renderDream({ onOpenProjects });
      fireEvent.press(screen.getByRole("button", { name: "Make Learn pottery a project" }));
      await waitFor(() => expect(onOpenProjects).toHaveBeenCalled());
      expect(projectsApi.create).toHaveBeenCalledWith({ name: "Learn pottery" });
      expect(dreamsApi.remove).toHaveBeenCalledWith("d1");
    });

    it("says in its own card when they can't be reached, and why when refused", async () => {
      dreamsApi.getAll.mockRejectedValueOnce(OFFLINE);
      const view = await renderDream();
      expect(screen.getByText("Couldn't load these. Pull down to try again.")).toBeTruthy();
      expect(screen.queryByText(/Action failed/)).toBeNull();
      view.unmount();
      dreamsApi.getAll.mockRejectedValueOnce(Object.assign(new Error("Server down"), { status: 500 }));
      await renderDream();
      expect(screen.getByText("Action failed: Server down")).toBeTruthy();
    });

    it("keeps the dream when the project could not be made", async () => {
      dreamsApi.getAll.mockResolvedValue([DREAM]);
      projectsApi.create.mockRejectedValueOnce(new Error("Server down"));
      const onOpenProjects = jest.fn();
      await renderDream({ onOpenProjects });
      fireEvent.press(screen.getByRole("button", { name: "Make Learn pottery a project" }));
      expect(await screen.findByText("Action failed: Server down")).toBeTruthy();
      expect(dreamsApi.remove).not.toHaveBeenCalled();
      expect(onOpenProjects).not.toHaveBeenCalled();
    });

    it("adds, renames and deletes one", async () => {
      dreamsApi.getAll.mockResolvedValue([DREAM]);
      await renderDream();
      fireEvent.press(screen.getByRole("button", { name: "Add dream" }));
      fireEvent.changeText(screen.getByLabelText("What would you love to try?"), "Sail");
      fireEvent.press(screen.getByRole("button", { name: "Add" }));
      await waitFor(() => expect(dreamsApi.create).toHaveBeenCalledWith("Sail"));
      await waitFor(() => expect(screen.queryByText("Add dream")).toBeNull());

      fireEvent.press(screen.getByRole("button", { name: "Edit dream Learn pottery" }));
      fireEvent.changeText(screen.getByLabelText("What would you love to try?"), "Pottery class");
      fireEvent.press(screen.getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(dreamsApi.update).toHaveBeenCalledWith("d1", { name: "Pottery class" }),
      );
      await waitFor(() => expect(screen.queryByText("Edit dream")).toBeNull());

      fireEvent.press(screen.getByRole("button", { name: "Delete dream Learn pottery" }));
      fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
      await waitFor(() => expect(dreamsApi.remove).toHaveBeenCalledWith("d1"));
    });
  });

  describe("affirmations", () => {
    it("adds one from the section +", async () => {
      affirmationsApi.create.mockResolvedValue({ _id: "a3", name: "I am enough" });
      await renderDream();
      // The list is refetched after a save (web FE parity)
      affirmationsApi.getAll.mockResolvedValue([...AFFIRMATIONS, { _id: "a3", name: "I am enough" }]);
      fireEvent.press(screen.getByLabelText("Add affirmation"));
      fireEvent.changeText(screen.getByLabelText("Affirmation"), "  I am enough ");
      fireEvent.press(screen.getByRole("button", { name: "Add" }));
      expect(await screen.findByText("I am enough")).toBeTruthy();
      expect(affirmationsApi.create).toHaveBeenCalledWith({ name: "I am enough" });
    });

    it("edits one when its card is tapped", async () => {
      affirmationsApi.update.mockResolvedValue({ _id: "a2", name: "Progress, not perfection" });
      await renderDream();
      affirmationsApi.getAll.mockResolvedValue([
        AFFIRMATIONS[0],
        { _id: "a2", name: "Progress, not perfection" },
      ]);
      fireEvent.press(screen.getByRole("button", { name: "Progress over perfection" }));
      fireEvent.changeText(screen.getByLabelText("Affirmation"), "Progress, not perfection");
      fireEvent.press(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Progress, not perfection")).toBeTruthy();
      expect(affirmationsApi.update).toHaveBeenCalledWith("a2", {
        name: "Progress, not perfection",
      });
    });

    it("asks in the confirm dialog, once the edit sheet has closed, before deleting", async () => {
      await renderDream();
      fireEvent.press(screen.getByRole("button", { name: "I am calm and focused" }));
      fireEvent.press(screen.getByLabelText("Delete affirmation"));
      expect(await screen.findByText('Delete affirmation "I am calm and focused"?')).toBeTruthy();
      expect(screen.getByText("This can't be undone.")).toBeTruthy();
      expect(screen.queryByLabelText("Affirmation")).toBeNull();
      expect(affirmationsApi.remove).not.toHaveBeenCalled();
      fireEvent.press(screen.getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(affirmationsApi.remove).toHaveBeenCalledWith("a1"));
      await waitFor(() => expect(screen.queryByText("I am calm and focused")).toBeNull());
      expect(screen.queryByText(/Delete affirmation "/)).toBeNull();
    });

    it("cancelling the confirm keeps the affirmation", async () => {
      await renderDream();
      fireEvent.press(screen.getByRole("button", { name: "I am calm and focused" }));
      fireEvent.press(screen.getByLabelText("Delete affirmation"));
      await screen.findByText('Delete affirmation "I am calm and focused"?');
      fireEvent.press(screen.getAllByRole("button", { name: "Cancel" }).at(-1));
      await waitFor(() => expect(screen.queryByText(/Delete affirmation "/)).toBeNull());
      expect(affirmationsApi.remove).not.toHaveBeenCalled();
      expect(screen.getByText("I am calm and focused")).toBeTruthy();
    });

    it("keeps the confirm open with the error when the delete fails", async () => {
      affirmationsApi.remove.mockRejectedValueOnce(new Error("Server down"));
      await renderDream();
      fireEvent.press(screen.getByRole("button", { name: "I am calm and focused" }));
      fireEvent.press(screen.getByLabelText("Delete affirmation"));
      fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
      expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
      expect(screen.getByText('Delete affirmation "I am calm and focused"?')).toBeTruthy();
      expect(screen.getByText("I am calm and focused")).toBeTruthy();
    });

    it("keeps the sheet open on a failed save, then leaves a dismissible banner", async () => {
      affirmationsApi.create.mockRejectedValue(new Error("Server down"));
      await renderDream();
      fireEvent.press(screen.getByLabelText("Add affirmation"));
      fireEvent.changeText(screen.getByLabelText("Affirmation"), "x");
      fireEvent.press(screen.getByRole("button", { name: "Add" }));
      // Shown inside the still-open sheet (draft kept for a retry) and on the
      // section behind it
      expect(await screen.findAllByText("Action failed: Server down")).toHaveLength(2);
      expect(screen.getByLabelText("Affirmation").props.value).toBe("x");
      fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getAllByText("Action failed: Server down")).toHaveLength(1);
      fireEvent.press(screen.getByLabelText("Dismiss"));
      expect(screen.queryByText("Action failed: Server down")).toBeNull();
    });

    it("keeps the board usable when the affirmations fail to load, and retries", async () => {
      affirmationsApi.getAll.mockRejectedValueOnce(new Error("Network request failed"));
      await AsyncStorage.setItem("dreamPhotos", JSON.stringify(LOCAL));
      render(<DreamBoard goals={GOALS} />);
      expect(await screen.findByText("Failed to load: Network request failed")).toBeTruthy();
      expect(screen.getByLabelText("The sea")).toBeTruthy();
      fireEvent.press(screen.getByRole("button", { name: "Retry" }));
      expect(await screen.findByText("I am calm and focused")).toBeTruthy();
    });
  });
});
