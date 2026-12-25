import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import {
  StyleSheet,
  View,
  Text,
  Pressable,
  Image,
  Modal,
  FlatList,
  useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as dreamsApi from "../api/dreams";
import * as photosApi from "../api/photos";
import * as projectsApi from "../api/projects";
import AddButton from "./AddButton";
import AffirmationsList from "./AffirmationsList";
import ConfirmModal from "./ConfirmModal";
import NameSheet from "./NameSheet";
import PhotoSheet from "./PhotoSheet";
import {
  Banner,
  Block,
  BlockHead,
  Button,
  Card,
  EmptyState,
  IconButton,
  ListRow,
  LoadingState,
  Note,
} from "./ui";
import { plural } from "../utils/sunrise";
import { colors, HIT_TARGET, radii, spacing, type, themed } from "../theme";

const COLUMN_COUNT = 2;
const GAP = 10;
const KEEP_AWAKE_TAG = "dream-board";
/** Pictures not uploaded yet: [{ id, uri, width, height }] */
const LOCAL_KEY = "dreamPhotos";

/**
 * Dream Board (mirrors web FE `DreamBoard`): pictures of where the goals lead,
 * the lines to read every day, and things to try that can become a project.
 *
 * Pictures are stored on and served by ImageKit, so the web shows the same
 * board. One that could not be uploaded (offline, or picture storage not set
 * up) is kept on the phone in AsyncStorage and shown after the others with an
 * "Upload" button; it leaves the phone's list only once its upload succeeded.
 *
 * A tapped picture opens full screen: swipe or use the arrows at the sides to
 * turn to another, edit what one stands for, move it or take it off. The screen stays on while the board is open.
 */
export default function DreamBoard({ goals, onOpenProjects }) {
  const [photos, setPhotos] = useState([]);
  const [local, setLocal] = useState([]);
  const [dreams, setDreams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Why pictures are staying on the phone, in plain words
  const [notice, setNotice] = useState(null);
  const [uploading, setUploading] = useState(0);
  const [openKey, setOpenKey] = useState(null);
  const [editing, setEditing] = useState(null); // { photo, error? }
  const [removing, setRemoving] = useState(null); // { tile, error? }
  const [naming, setNaming] = useState(null); // { dream?, error? }
  const [deletingDream, setDeletingDream] = useState(null);
  const affirmationsRef = useRef(null);

  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pagerRef = useRef(null);
  // The page the viewer's pager is scrolled to (-1 = not synced yet). Swipes
  // update it from onScroll; a reorder or a fresh open scrolls the pager to
  // the open picture when they disagree.
  const pagerIndexRef = useRef(-1);
  // Pages get an explicit height: flex stretch doesn't reach list cells on
  // every platform (on web they collapse to 0).
  const [pagerHeight, setPagerHeight] = useState(0);
  const imageWidth = (width - spacing.lg * 2 - GAP * (COLUMN_COUNT - 1)) / COLUMN_COUNT;

  // A vision board that blanks out after 30 seconds isn't much of one.
  useEffect(() => {
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, []);

  /* ── Pictures still on the phone ── */

  // The list as last read or written; null until it was read, so a failed read
  // can never be followed by a write that drops the pictures in it.
  const localRef = useRef(null);

  const readLocal = useCallback(async () => {
    if (localRef.current) return localRef.current;
    const stored = await AsyncStorage.getItem(LOCAL_KEY);
    localRef.current = stored ? JSON.parse(stored) : [];
    setLocal(localRef.current);
    return localRef.current;
  }, []);

  const writeLocal = async (next) => {
    await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    localRef.current = next;
    setLocal(next);
  };

  const load = useCallback(async () => {
    const [mine, board, wishes] = await Promise.allSettled([
      readLocal(),
      photosApi.getAll(),
      dreamsApi.getAll(),
    ]);
    if (board.status === "fulfilled") setPhotos(board.value);
    if (wishes.status === "fulfilled") setDreams(wishes.value);
    const failed = [mine, board, wishes].find((r) => r.status === "rejected");
    setError(failed ? failed.reason.message : null);
    setLoading(false);
  }, [readLocal]);

  useEffect(() => {
    load();
  }, [load]);

  /** Run a change, then show the board as the server now has it. */
  const change = async (work) => {
    try {
      await work();
      await load();
      return null;
    } catch (err) {
      setError(err.message);
      return err.message;
    }
  };

  /** Send pictures from the phone to the board, one at a time to keep their
      order. The rest stay on the phone when one fails. */
  const uploadLocal = async (list) => {
    setNotice(null);
    setUploading(list.length);
    for (const photo of list) {
      try {
        const saved = await photosApi.upload(photo);
        setPhotos((prev) => [...prev, saved]);
        await writeLocal(localRef.current.filter((p) => p.id !== photo.id));
      } catch (err) {
        setNotice(
          err.status === 503
            ? "Picture storage isn't set up yet, so new pictures stay on this phone. They still show here."
            : `Couldn't upload: ${err.message}. Your pictures are safe on this phone.`,
        );
        break;
      }
      setUploading((left) => left - 1);
    }
    setUploading(0);
  };

  const addPictures = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 0.8,
      });
      if (result.canceled) return;
      const picked = result.assets.map((asset) => ({
        id: Date.now() + Math.random(),
        uri: asset.uri,
        height: asset.height,
        width: asset.width,
        fileName: asset.fileName ?? undefined,
        mimeType: asset.mimeType ?? undefined,
      }));
      // On the phone first, so a failed upload loses nothing
      await writeLocal([...(await readLocal()), ...picked]);
      await uploadLocal(picked);
    } catch (err) {
      setError(err.message);
    }
  };

  /* ── One list of tiles: the shared board, then the phone's own ── */

  const tiles = useMemo(
    () => [
      ...photos.map((photo, index) => ({
        key: photo._id,
        photo,
        index,
        count: photos.length,
        small: photosApi.sized(photo.url, 500),
        large: photosApi.sized(photo.url, 1600),
        ratio: photo.width && photo.height ? photo.height / photo.width : 1,
      })),
      ...local.map((photo, index) => ({
        key: `local-${photo.id}`,
        local: photo,
        index,
        count: local.length,
        small: photo.uri,
        large: photo.uri,
        ratio: photo.width && photo.height ? photo.height / photo.width : 1,
      })),
    ],
    [photos, local],
  );
  const goalName = (id) => goals.find((g) => g._id === id)?.name;
  const nameOf = (tile) =>
    tile.photo?.caption || `Dream photo ${tiles.indexOf(tile) + 1} of ${tiles.length}`;

  // Two columns, each tile under the shorter one
  const columns = useMemo(() => {
    const cols = [[], []];
    const heights = [0, 0];
    for (const tile of tiles) {
      const shorter = heights[0] <= heights[1] ? 0 : 1;
      cols[shorter].push(tile);
      heights[shorter] += imageWidth * tile.ratio + GAP;
    }
    return cols;
  }, [tiles, imageWidth]);

  const openIndex = tiles.findIndex((t) => t.key === openKey);
  const current = tiles[openIndex];
  const openTile = (tile) => {
    pagerIndexRef.current = -1;
    setOpenKey(tile.key);
  };
  const closeViewer = () => setOpenKey(null);
  const turnButton = (step, icon, label) => {
    const tile = tiles[openIndex + step];
    return tile ? (
      <IconButton
        icon={icon}
        label={label}
        variant="inverse"
        style={[styles.turn, step < 0 ? styles.turnBack : styles.turnOn]}
        onPress={() => openTile(tile)}
      />
    ) : null;
  };

  // Keep the pager on the open picture when it moves under it, or the viewer
  // has just opened.
  useEffect(() => {
    if (openIndex < 0 || openIndex === pagerIndexRef.current) return;
    if (!pagerRef.current) return;
    pagerIndexRef.current = openIndex;
    pagerRef.current.scrollToOffset({ offset: openIndex * width, animated: false });
  }, [openIndex, width]);

  const onPagerScroll = (e) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / width);
    if (index === pagerIndexRef.current || !tiles[index]) return;
    pagerIndexRef.current = index;
    setOpenKey(tiles[index].key);
  };

  const move = (tile, by) => {
    if (tile.photo) {
      return change(() => photosApi.update(tile.photo._id, { priority: tile.index + by }));
    }
    const next = [...localRef.current];
    const [moved] = next.splice(tile.index, 1);
    next.splice(tile.index + by, 0, moved);
    return change(() => writeLocal(next));
  };

  const confirmRemove = async () => {
    const { tile } = removing;
    const failed = await change(() =>
      tile.photo
        ? photosApi.remove(tile.photo._id)
        : writeLocal(localRef.current.filter((p) => p.id !== tile.local.id)),
    );
    if (failed) {
      setRemoving({ tile, error: failed });
      return;
    }
    setRemoving(null);
    closeViewer();
  };

  /* ── Render ── */

  const renderTile = (tile) => {
    const goal = goalName(tile.photo?.goalId);
    return (
      <Pressable
        key={tile.key}
        style={({ pressed }) => [styles.photoContainer, pressed && styles.photoPressed]}
        onPress={() => openTile(tile)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`${nameOf(tile)}${tile.local ? ", only on this phone" : ""}`}
        testID={`dream-tile-${tile.key}`}
      >
        <Image
          source={{ uri: tile.small }}
          style={[styles.photo, { width: "100%", height: imageWidth * tile.ratio }]}
        />
        {tile.photo?.caption || goal || tile.local ? (
          <View style={styles.words}>
            {tile.photo?.caption ? (
              <Text style={styles.caption}>{tile.photo.caption}</Text>
            ) : null}
            {goal || tile.local ? (
              <Text style={type.footnote}>{goal || "Only on this phone"}</Text>
            ) : null}
          </View>
        ) : null}
      </Pressable>
    );
  };

  // Tapping a picture closes the viewer, as tapping the backdrop does; the
  // pressable itself stays out of the accessibility tree so the picture is read
  // as an image (the Close button is the accessible way out).
  const renderPage = ({ item }) => (
    <Pressable
      style={[styles.page, { width, height: pagerHeight }]}
      onPress={closeViewer}
      accessible={false}
    >
      <Image
        source={{ uri: item.large }}
        style={styles.expandedPhoto}
        resizeMode="contain"
        accessible
        accessibilityRole="image"
        accessibilityLabel={nameOf(item)}
      />
    </Pressable>
  );

  return (
    <View>
      <BlockHead title="Your board">
        <AddButton label="Add pictures" onPress={addPictures} />
      </BlockHead>
      {error ? (
        <Banner tone="danger" icon="alert" onDismiss={() => setError(null)}>
          {`Action failed: ${error}`}
        </Banner>
      ) : null}
      {uploading > 0 ? (
        <Banner tone="info" icon="image">{`Adding ${plural(uploading, "picture")}…`}</Banner>
      ) : null}
      {notice ? (
        <Banner tone="info" icon="phone-portrait-outline" onDismiss={() => setNotice(null)}>
          {notice}
        </Banner>
      ) : null}

      {loading ? (
        <LoadingState compact label="Loading your board…" />
      ) : tiles.length === 0 ? (
        <EmptyState
          compact
          icon="images-outline"
          title="No pictures yet."
          message="Add one of where a goal leads. It shows beside that goal, here and on the web."
        />
      ) : (
        <>
          <View style={styles.masonryContainer}>
            {columns.map((tilesIn, i) => (
              <View key={i} style={styles.masonryColumn}>
                {tilesIn.map(renderTile)}
              </View>
            ))}
          </View>
          <Button
            title="Look at them full size"
            variant="secondary"
            onPress={() => openTile(tiles[0])}
          />
        </>
      )}
      {local.length > 0 ? (
        <Card style={styles.local} testID="dream-local">
          <Text style={type.callout}>
            {`${plural(local.length, "picture is", "pictures are")} only on this phone.`}
          </Text>
          <Note style={styles.localNote}>
            Upload to see them on the web too, and to keep them if you change phones.
          </Note>
          <Button
            title={local.length === 1 ? "Upload it" : `Upload all ${local.length}`}
            icon="cloud-upload-outline"
            loading={uploading > 0}
            onPress={() => uploadLocal(local)}
          />
        </Card>
      ) : null}

      <Block
        title="Affirmations"
        style={styles.section}
        right={
          <AddButton
            label="Add affirmation"
            onPress={() => affirmationsRef.current?.openAdd()}
          />
        }
      >
        <AffirmationsList addRef={affirmationsRef} />
      </Block>

      <Block
        title="Dreams to try"
        right={<AddButton label="Add dream" onPress={() => setNaming({})} />}
      >
        <Card padded={false}>
          {dreams.map((dream, i) => (
            <ListRow
              key={dream._id}
              first={i === 0}
              name={dream.name}
              right={
                <>
                  <IconButton
                    icon="pencil"
                    label={`Edit dream ${dream.name}`}
                    onPress={() => setNaming({ dream })}
                  />
                  <IconButton
                    icon="trash-outline"
                    label={`Delete dream ${dream.name}`}
                    onPress={() => setDeletingDream({ dream })}
                  />
                </>
              }
            >
              <Button
                title="Make it a project"
                variant="tonal"
                size="sm"
                accessibilityLabel={`Make ${dream.name} a project`}
                style={styles.makeProject}
                onPress={async () => {
                  const failed = await change(async () => {
                    await projectsApi.create({ name: dream.name });
                    await dreamsApi.remove(dream._id);
                  });
                  if (!failed) onOpenProjects();
                }}
              />
            </ListRow>
          ))}
          {dreams.length === 0 ? (
            <Text style={styles.noDreams}>
              Nothing waiting. Add one whenever it comes to you.
            </Text>
          ) : null}
        </Card>
      </Block>

      {/* The full-screen viewer; its sheets sit inside it so iOS can show them
          over it */}
      <Modal
        visible={!!current}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeViewer}
      >
        <View style={styles.viewer}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeViewer}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
          />

          <View
            pointerEvents="box-none"
            style={[styles.viewerTop, { paddingTop: insets.top + spacing.sm }]}
          >
            <Text style={styles.viewerCount}>
              {current ? `${openIndex + 1} / ${tiles.length}` : ""}
            </Text>
            <IconButton
              icon="close"
              label="Close photo"
              variant="inverse"
              onPress={closeViewer}
            />
          </View>

          {current && (
            <FlatList
              ref={pagerRef}
              style={styles.pager}
              data={tiles}
              keyExtractor={(tile) => tile.key}
              renderItem={renderPage}
              extraData={pagerHeight}
              onLayout={(e) => setPagerHeight(e.nativeEvent.layout.height)}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
              initialScrollIndex={Math.max(openIndex, 0)}
              onScroll={onPagerScroll}
              scrollEventThrottle={16}
              initialNumToRender={1}
              maxToRenderPerBatch={2}
              windowSize={3}
            />
          )}
          {current ? turnButton(-1, "chevron-back", "Previous picture") : null}
          {current ? turnButton(1, "chevron-forward", "Next picture") : null}

          {current?.photo?.caption ? (
            <Text style={styles.viewerCaption} pointerEvents="none">
              {current.photo.caption}
            </Text>
          ) : null}
          {current && (
            <View
              pointerEvents="box-none"
              style={[styles.photoControls, { paddingBottom: insets.bottom + spacing.lg }]}
            >
              <ViewerAction
                icon="return-up-back"
                label="Move earlier"
                disabled={current.index === 0}
                onPress={() => move(current, -1)}
              />
              {current.photo ? (
                <ViewerAction
                  icon="pencil"
                  label="Words"
                  onPress={() => setEditing({ photo: current.photo })}
                />
              ) : (
                <ViewerAction
                  icon="cloud-upload-outline"
                  label="Upload"
                  disabled={uploading > 0}
                  onPress={() => {
                    closeViewer();
                    uploadLocal([current.local]);
                  }}
                />
              )}
              <ViewerAction
                icon="trash-outline"
                label="Take it off"
                destructive
                onPress={() => setRemoving({ tile: current })}
              />
              <ViewerAction
                icon="return-up-forward"
                label="Move later"
                disabled={current.index === current.count - 1}
                onPress={() => move(current, 1)}
              />
            </View>
          )}
        </View>

        {editing ? (
          <PhotoSheet
            photo={editing.photo}
            goals={goals}
            error={editing.error}
            onConfirm={async (body) => {
              const failed = await change(() => photosApi.update(editing.photo._id, body));
              setEditing(failed ? { ...editing, error: failed } : null);
            }}
            onCancel={() => setEditing(null)}
          />
        ) : null}
        <ConfirmModal
          visible={!!removing}
          message="Take this picture off your board?"
          confirmLabel="Take it off"
          note={
            removing?.tile.local
              ? "It is only on this phone, so it can't be brought back from here."
              : "The picture is deleted from the web and your phone's board. This can't be undone."
          }
          error={removing?.error}
          onConfirm={confirmRemove}
          onCancel={() => setRemoving(null)}
        />
      </Modal>

      {naming ? (
        <NameSheet
          title={naming.dream ? "Edit dream" : "Add dream"}
          label="What would you love to try?"
          value={naming.dream?.name}
          confirmLabel={naming.dream ? "Save" : "Add"}
          error={naming.error}
          onConfirm={async (name) => {
            const failed = await change(() =>
              naming.dream
                ? dreamsApi.update(naming.dream._id, { name })
                : dreamsApi.create(name),
            );
            setNaming(failed ? { ...naming, error: failed } : null);
          }}
          onCancel={() => setNaming(null)}
        />
      ) : null}
      <ConfirmModal
        visible={!!deletingDream}
        message={`Delete the dream "${deletingDream?.dream.name}"?`}
        error={deletingDream?.error}
        onConfirm={async () => {
          const failed = await change(() => dreamsApi.remove(deletingDream.dream._id));
          setDeletingDream(failed ? { ...deletingDream, error: failed } : null);
        }}
        onCancel={() => setDeletingDream(null)}
      />
    </View>
  );
}

function ViewerAction({ icon, label, onPress, disabled, destructive }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.controlButton, disabled && styles.controlDisabled]}
    >
      {({ pressed }) => (
        <>
          <View
            style={[
              styles.controlCircle,
              destructive && styles.controlCircleDanger,
              pressed && styles.controlCirclePressed,
            ]}
          >
            <Ionicons
              name={icon}
              size={24}
              color={destructive ? colors.dangerOnDark : colors.white}
            />
          </View>
          <Text style={styles.controlButtonText}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  words: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
  },
  caption: {
    ...type.hand,
    fontSize: 17,
    lineHeight: 24,
  },
  local: {
    alignItems: "flex-start",
    marginTop: spacing.lg,
  },
  localNote: {
    marginTop: 2,
    marginHorizontal: 0,
    marginBottom: spacing.md,
  },
  section: {
    marginTop: spacing.xxl,
  },
  makeProject: {
    alignSelf: "flex-start",
    marginTop: spacing.xs,
  },
  noDreams: {
    ...type.subhead,
    padding: spacing.lg,
  },
  viewerCaption: {
    ...type.hand,
    color: colors.white,
    textAlign: "center",
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  masonryContainer: {
    flexDirection: "row",
    gap: GAP,
    marginBottom: spacing.sm,
    alignItems: "flex-start",
  },
  masonryColumn: {
    flex: 1,
  },
  photoContainer: {
    marginBottom: GAP,
    borderRadius: radii.lg,
    overflow: "hidden",
    backgroundColor: colors.surfaceSunken,
  },
  photoPressed: {
    opacity: 0.88,
  },
  photo: {
    resizeMode: "cover",
  },
  viewer: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: "space-between",
  },
  viewerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
  },
  viewerCount: {
    ...type.callout,
    color: "rgba(255,255,255,0.75)",
  },
  pager: {
    flex: 1,
    marginVertical: spacing.lg,
  },
  page: {
    justifyContent: "center",
  },
  // Over the picture's edges; dark enough to show on a bright one
  turn: {
    position: "absolute",
    top: "50%",
    marginTop: -HIT_TARGET / 2,
    backgroundColor: "rgba(15, 42, 52, 0.78)",
  },
  turnBack: {
    left: spacing.md,
  },
  turnOn: {
    right: spacing.md,
  },
  expandedPhoto: {
    flex: 1,
    width: "100%",
  },
  photoControls: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
    paddingTop: spacing.sm,
  },
  controlButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
  },
  controlDisabled: {
    opacity: 0.3,
  },
  controlCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  controlCircleDanger: {
    backgroundColor: "rgba(255,107,107,0.16)",
  },
  controlCirclePressed: {
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  controlButtonText: {
    ...type.caption,
    alignSelf: "stretch",
    textAlign: "center",
    color: colors.white,
    marginTop: spacing.sm,
  },
}));
