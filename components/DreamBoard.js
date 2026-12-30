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
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as dreamsApi from "../api/dreams";
import * as projectsApi from "../api/projects";
import * as dreamPhotos from "../state/dreamPhotos";
import AddButton from "./AddButton";
import AffirmationsList from "./AffirmationsList";
import ConfirmModal from "./ConfirmModal";
import DragGrip from "./DragGrip";
import NameSheet from "./NameSheet";
import PhotoSheet from "./PhotoSheet";
import PhotoTile, { PHOTO_GAP, photoRatio } from "./PhotoTile";
import ReorderableList from "./ReorderableList";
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
import { colors, HIT_TARGET, spacing, type, themed } from "../theme";

const COLUMN_COUNT = 2;
const KEEP_AWAKE_TAG = "dream-board";

/**
 * Dream Board (mirrors web FE `DreamBoard`): pictures of where the goals lead,
 * the lines to read every day, and things to try that can become a project.
 *
 * Pictures are stored on ImageKit, so the web shows the same board, and kept on
 * the phone, so they show without a network (`state/dreamPhotos.js`). One that
 * could not be uploaded yet is shown after the others; it is tried again at
 * every sync, or at once with "Upload".
 *
 * A tapped picture opens full screen: swipe or use the arrows at the sides to
 * turn to another, or choose the goal it belongs to. The pencil starts and stops
 * edit mode, where each picture has a grip to move it and a button to delete
 * it. The screen stays on while the board is open.
 */
export default function DreamBoard({ goals, onOpenProjects, onDragStateChange }) {
  const board = dreamPhotos.useDreamPhotos();
  const { photos, local, files, loading, offline, uploading, notice } = board;
  const [dreams, setDreams] = useState([]);
  const [dreamsFailed, setDreamsFailed] = useState(null);
  const [ownError, setError] = useState(null);
  const error =
    ownError ??
    board.error ??
    // Without a connection their own card says so
    (dreamsFailed?.status ? dreamsFailed.message : null);
  const [openKey, setOpenKey] = useState(null);
  const [choosing, setChoosing] = useState(null); // the goal of { photo, error? }
  const [editMode, setEditMode] = useState(false);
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
  const imageWidth = (width - spacing.lg * 2 - PHOTO_GAP * (COLUMN_COUNT - 1)) / COLUMN_COUNT;

  // A vision board that blanks out after 30 seconds isn't much of one.
  useEffect(() => {
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, []);

  /* ── What is on the board ── */

  // The pictures are synced each time the board opens; they show from the phone
  // meanwhile. Shell mounts the board anew on a pull to refresh.
  const load = useCallback(async () => {
    dreamPhotos.sync();
    try {
      setDreams(await dreamsApi.getAll());
      setDreamsFailed(null);
    } catch (err) {
      setDreamsFailed(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Run a change; resolves to why it failed, or null. */
  const change = async (work) => {
    try {
      await work();
      setError(null);
      return null;
    } catch (err) {
      setError(err.message);
      return err.message;
    }
  };

  const changeDreams = (work) =>
    change(async () => {
      await work();
      await load();
    });

  const addPictures = () =>
    change(async () => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 0.8,
      });
      if (result.canceled) return;
      await dreamPhotos.add(
        result.assets.map((asset) => ({
          id: Date.now() + Math.random(),
          uri: asset.uri,
          height: asset.height,
          width: asset.width,
          fileName: asset.fileName ?? undefined,
          mimeType: asset.mimeType ?? undefined,
        })),
      );
    });

  /* ── One list of tiles: the shared board, then the phone's own ── */

  const tiles = useMemo(
    () => [
      ...photos.map((photo, index) => ({
        key: photo._id,
        photo,
        index,
        small: dreamPhotos.sourceOf(photo, files, 500),
        large: dreamPhotos.sourceOf(photo, files, 1600),
        ratio: photoRatio(photo),
      })),
      ...local.map((photo, index) => ({
        key: `local-${photo.id}`,
        local: photo,
        index,
        small: photo.uri,
        large: photo.uri,
        ratio: photoRatio(photo),
      })),
    ],
    [photos, local, files],
  );
  const goalName = (id) => goals.find((g) => g._id === id)?.name;
  const nameOf = (tile) =>
    tile.photo?.caption || `Dream photo ${tiles.indexOf(tile) + 1} of ${tiles.length}`;

  const editing = editMode && tiles.length > 0;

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

  /** `to` is the place among its own: the shared board's, or the phone's. */
  const move = (tile, to) =>
    change(() =>
      tile.photo
        ? dreamPhotos.update(tile.photo, { priority: to })
        : dreamPhotos.moveLocal(tile.local, to),
    );

  const confirmRemove = async () => {
    const { tile } = removing;
    const failed = await change(() =>
      tile.photo
        ? dreamPhotos.remove(tile.photo)
        : dreamPhotos.removeLocal(tile.local),
    );
    if (failed) {
      setRemoving({ tile, error: failed });
      return;
    }
    setRemoving(null);
  };

  /* ── Render ── */

  const renderTile = (tile, _index, handle) => {
    const picture = {
      uri: tile.small,
      ratio: tile.ratio,
      caption: tile.photo?.caption,
      note: tile.local ? "Only on this phone" : goalName(tile.photo.goalId),
    };
    const name = `${nameOf(tile)}${tile.local ? ", only on this phone" : ""}`;
    if (editing) {
      return (
        <PhotoTile {...picture}>
          <DragGrip
            handle={handle}
            color={colors.white}
            style={[styles.tileControl, styles.tileGrip]}
          />
          <IconButton
            icon="trash-outline"
            label={`Delete ${name}`}
            variant="inverse"
            style={[styles.tileControl, styles.tileDelete]}
            onPress={() => setRemoving({ tile })}
          />
        </PhotoTile>
      );
    }
    return (
      <Pressable
        style={({ pressed }) => pressed && styles.photoPressed}
        onPress={() => openTile(tile)}
        accessibilityRole="imagebutton"
        accessibilityLabel={name}
        testID={`dream-tile-${tile.key}`}
      >
        <PhotoTile {...picture} />
      </Pressable>
    );
  };

  // Tapping a picture closes the viewer, as tapping the backdrop does; the
  // pressable itself stays out of the accessibility tree so the picture is read
  // as an image (the backdrop's "Close photo" is the accessible way out).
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
        <View style={styles.headActions}>
          {tiles.length > 0 ? (
            <IconButton
              icon="pencil"
              label={editing ? "Done editing pictures" : "Edit pictures"}
              variant={editing ? "tonal" : "plain"}
              onPress={() => setEditMode(!editing)}
            />
          ) : null}
          <AddButton label="Add pictures" onPress={addPictures} />
        </View>
      </BlockHead>
      {error ? (
        <Banner
          tone="danger"
          icon="alert"
          onDismiss={() => {
            setError(null);
            setDreamsFailed(null);
            dreamPhotos.dismiss();
          }}
        >
          {`Action failed: ${error}`}
        </Banner>
      ) : null}
      {uploading > 0 ? (
        <Banner tone="info" icon="image">{`Adding ${plural(uploading, "picture")}…`}</Banner>
      ) : null}
      {offline ? (
        <Banner tone="info" icon="cloud-offline-outline" testID="dream-offline">
          {tiles.length > 0
            ? "Can't reach the board, so these are the pictures on this phone. Pull down to try again."
            : "Can't reach the board. Pull down to try again."}
        </Banner>
      ) : null}
      {notice ? (
        <Banner tone="info" icon="phone-portrait-outline" onDismiss={dreamPhotos.dismiss}>
          {notice}
        </Banner>
      ) : null}

      {loading ? (
        <LoadingState compact label="Loading your board…" />
      ) : tiles.length === 0 ? (
        <EmptyState
          compact
          icon="images-outline"
          title={board.known ? "No pictures yet." : "Your pictures aren't on this phone yet."}
          message={
            board.known
              ? "Add one of where a goal leads. It shows beside that goal, here and on the web."
              : "They are saved here the first time the board loads."
          }
        />
      ) : (
        <>
          <View style={styles.tiles}>
            <ReorderableList
              items={tiles}
              getId={(tile) => tile.key}
              // Pictures only on the phone stay after the shared ones
              groupOf={(tile) => !!tile.local}
              getLabel={nameOf}
              onMove={(tile, to) => move(tile, tiles[to].index)}
              onDragStateChange={onDragStateChange}
              columns={{
                width: imageWidth,
                gap: PHOTO_GAP,
                sizeOf: (tile) => imageWidth * tile.ratio + PHOTO_GAP,
              }}
            >
              {renderTile}
            </ReorderableList>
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
            They upload when you refresh or open the app with a connection.
          </Note>
          <Button
            title={local.length === 1 ? "Upload it" : `Upload all ${local.length}`}
            icon="cloud-upload-outline"
            loading={uploading > 0}
            onPress={dreamPhotos.sync}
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
                  const failed = await changeDreams(async () => {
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
              {dreamsFailed
                ? "Couldn't load these. Pull down to try again."
                : "Nothing waiting. Add one whenever it comes to you."}
            </Text>
          ) : null}
        </Card>
      </Block>

      {/* The full-screen viewer; its sheet sits inside it so iOS can show it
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
              {current.photo ? (
                <ViewerAction
                  icon="footsteps-outline"
                  label="Goal"
                  onPress={() => setChoosing({ photo: current.photo })}
                />
              ) : (
                <ViewerAction
                  icon="cloud-upload-outline"
                  label="Upload"
                  disabled={uploading > 0}
                  onPress={() => {
                    closeViewer();
                    dreamPhotos.sync();
                  }}
                />
              )}
            </View>
          )}
        </View>

        {choosing ? (
          <PhotoSheet
            photo={choosing.photo}
            goals={goals}
            error={choosing.error}
            onConfirm={async (body) => {
              const failed = await change(() => dreamPhotos.update(choosing.photo, body));
              setChoosing(failed ? { ...choosing, error: failed } : null);
            }}
            onCancel={() => setChoosing(null)}
          />
        ) : null}
      </Modal>

      <ConfirmModal
        visible={!!removing}
        message="Delete this picture?"
        note={
          removing?.tile.local
            ? "It is only on this phone, so it can't be brought back from here."
            : "It comes off the board here and on the web. This can't be undone."
        }
        error={removing?.error}
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
      {naming ? (
        <NameSheet
          title={naming.dream ? "Edit dream" : "Add dream"}
          label="What would you love to try?"
          value={naming.dream?.name}
          confirmLabel={naming.dream ? "Save" : "Add"}
          error={naming.error}
          onConfirm={async (name) => {
            const failed = await changeDreams(() =>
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
          const failed = await changeDreams(() => dreamsApi.remove(deletingDream.dream._id));
          setDeletingDream(failed ? { ...deletingDream, error: failed } : null);
        }}
        onCancel={() => setDeletingDream(null)}
      />
    </View>
  );
}

function ViewerAction({ icon, label, onPress, disabled }) {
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
          <View style={[styles.controlCircle, pressed && styles.controlCirclePressed]}>
            <Ionicons name={icon} size={24} color={colors.white} />
          </View>
          <Text style={styles.controlButtonText}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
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
  headActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  tiles: {
    marginBottom: spacing.sm,
  },
  // Edit mode's controls, on a dark disc so they show on any picture
  tileControl: {
    position: "absolute",
    width: HIT_TARGET,
    height: HIT_TARGET,
    borderRadius: HIT_TARGET / 2,
    backgroundColor: "rgba(15, 42, 52, 0.78)",
  },
  tileGrip: {
    top: spacing.sm,
    left: spacing.sm,
  },
  tileDelete: {
    right: spacing.sm,
    bottom: spacing.sm,
  },
  photoPressed: {
    opacity: 0.88,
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
