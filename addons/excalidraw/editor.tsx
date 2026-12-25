// Runs in the drawing document only. Its keyboard handlers, portals and
// styles belong to that window. No React nodes cross the document boundary.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  Excalidraw,
  CaptureUpdateAction,
  exportToBlob,
  hashElementsVersion,
  loadFromBlob,
  mutateElement,
  reconcileElements,
  restoreElements,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import type {
  BinaryFileData,
  ExcalidrawImperativeAPI,
  SocketId,
} from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import "./editor.css";
import type { Pointer, StartEditor } from "./scene";

const start: StartEditor = async (scene, dark) => {
  let sendPointer: ((event: Pointer) => void) | undefined;
  const data = scene
    ? await loadFromBlob(
        new Blob([scene], { type: "application/json" }),
        null,
        null,
      )
    : undefined;
  const root = createRoot(document.getElementById("drawing")!);
  const render = (
    dark: boolean,
    ready?: (api: ExcalidrawImperativeAPI) => void,
  ) => {
    root.render(
      <Excalidraw
        excalidrawAPI={(instance) => {
          if (!ready) {
            return;
          }
          // The API is created before the initial scene has been restored.
          const off = instance.onChange((_, state) => {
            if (!state.isLoading) {
              off();
              ready(instance);
            }
          });
        }}
        initialData={data}
        onPointerUpdate={({ pointer, button }) =>
          sendPointer?.({ pointer, button })
        }
        theme={dark ? "dark" : "light"}
        autoFocus
        handleKeyboardGlobally
        aiEnabled={false}
        validateEmbeddable={false}
        onLinkOpen={(_, event) => event.preventDefault()}
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            export: false,
          },
        }}
      />,
    );
  };
  const api = await new Promise<ExcalidrawImperativeAPI>((ready) =>
    render(dark, ready),
  );
  // Default centering can put every shape but the nearest one offscreen
  // when a desktop drawing opens on a phone. Fit once, before editing.
  function fit() {
    const elements = api.getSceneElements();
    if (!elements.length) {
      return;
    }
    api.scrollToContent(elements, {
      fitToViewport: true,
      viewportZoomFactor: 0.8,
      maxZoom: 1,
      animate: false,
    });
  }
  fit();
  const listeners = new Set<() => void>();
  const finished = new Set<() => void>();
  let version = hashElementsVersion(api.getSceneElementsIncludingDeleted());
  let previous = api.getAppState();
  // Excalidraw deliberately ignores incoming versions of these elements.
  // Retry them after the gesture or text composition has actually finished.
  function activeElement(state: typeof previous) {
    return (
      state.editingTextElement?.id ??
      state.resizingElement?.id ??
      state.newElement?.id
    );
  }
  let active = activeElement(previous);
  let down = previous.cursorButton === "down";
  const stop = api.onChange((elements, state) => {
    // Two pens appending to the same scene otherwise choose the same layer
    // key. Each peer then repairs it with a different version nonce. Extend
    // only a new topmost stroke, once, before publishing its first point.
    const last = elements.at(-1);
    if (
      last?.type === "freedraw" &&
      last === state.newElement &&
      last.id !== active &&
      last.index
    ) {
      // Fractional keys use base-62 digits and cannot end in zero.
      const suffix = (last.seed >>> 0).toString(36) + "V";
      mutateElement(
        last,
        { index: (last.index + suffix) as typeof last.index },
        false,
      );
    }
    const next = hashElementsVersion(elements);
    if (
      next !== version ||
      previous.viewBackgroundColor !== state.viewBackgroundColor ||
      previous.gridModeEnabled !== state.gridModeEnabled ||
      previous.gridSize !== state.gridSize ||
      previous.gridStep !== state.gridStep
    ) {
      version = next;
      previous = state;
      for (const changed of listeners) {
        changed();
      }
    }
    const current = activeElement(state);
    const pressed = state.cursorButton === "down";
    const ended = (down && !pressed) || (active && active !== current);
    active = current;
    down = pressed;
    if (ended) {
      for (const done of finished) {
        done();
      }
    }
  });
  return {
    setTheme: render,
    fit,
    settings() {
      const state = api.getAppState();
      return JSON.stringify([
        state.viewBackgroundColor,
        state.gridModeEnabled,
        state.gridSize,
        state.gridStep,
      ]);
    },
    adopt(settings) {
      const known = Object.entries(settings).filter(([key]) =>
        [
          "viewBackgroundColor",
          "gridModeEnabled",
          "gridSize",
          "gridStep",
        ].includes(key),
      );
      const appState = Object.fromEntries(known);
      // Not an edit of this person. The next save must already include it.
      previous = { ...previous, ...appState };
      flushSync(() =>
        api.updateScene({
          appState: appState as Pick<
            typeof previous,
            "viewBackgroundColor" | "gridModeEnabled" | "gridSize" | "gridStep"
          >,
          captureUpdate: CaptureUpdateAction.NEVER,
        }),
      );
    },
    isEditingElement(id) {
      const state = api.getAppState();
      return (
        state.editingTextElement?.id === id ||
        state.resizingElement?.id === id ||
        state.newElement?.id === id
      );
    },
    onEditEnd(done) {
      finished.add(done);
      return () => finished.delete(done);
    },
    isEditing() {
      const state = api.getAppState();
      return !!(
        state.cursorButton === "down" ||
        state.newElement ||
        state.multiElement ||
        state.editingTextElement ||
        state.isResizing ||
        state.isRotating
      );
    },
    dispose() {
      stop();
      listeners.clear();
      finished.clear();
      root.unmount();
    },
    elements: () => api.getSceneElementsIncludingDeleted(),
    files: () => api.getFiles(),
    onPointer(send) {
      sendPointer = send;
      return () => {
        sendPointer = undefined;
      };
    },
    participants(people) {
      api.updateScene({
        collaborators: new Map(
          people.map((person) => [person.id as SocketId, person]),
        ),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    },
    receive(elements, files) {
      if (files.length) {
        api.addFiles(files as BinaryFileData[]);
      }
      const local = api.getSceneElementsIncludingDeleted();
      // Record changes follow transaction order. restoreElements treats
      // array order as authoritative and would otherwise rewrite valid
      // indexes and versions before reconciliation. Keep unindexed legacy
      // batches in their original order.
      const ordered = elements.every((el) => typeof el.index === "string")
        ? [...elements].sort((a, b) => {
            if (a.index !== b.index) {
              return a.index! < b.index! ? -1 : 1;
            }
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
          })
        : elements;
      const remote = restoreElements(
        ordered as unknown as Parameters<typeof restoreElements>[0],
        null,
        { refreshDimensions: false },
      );
      api.updateScene({
        elements: reconcileElements(
          local,
          remote as unknown as Parameters<typeof reconcileElements>[1],
          api.getAppState(),
        ),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      // Opening pending shared records should not create a recovery draft.
      if (!listeners.size) {
        version = hashElementsVersion(api.getSceneElementsIncludingDeleted());
      }
    },
    onEdit(changed) {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    snapshot() {
      // Use the official export metadata, but skip pretty printing and
      // copying unused binary assets on each autosave.
      const state = JSON.parse(
        serializeAsJSON([], api.getAppState(), {}, "local"),
      );
      const files = api.getFiles();
      state.files = Object.create(null);
      state.elements = api.getSceneElements().map((shape) => {
        if (shape.type === "image" && shape.fileId) {
          state.files[shape.fileId] = files[shape.fileId];
        }
        if (shape.type === "line" || shape.type === "arrow") {
          return { ...shape, lastCommittedPoint: null };
        }
        return shape;
      });
      return JSON.stringify(state);
    },
    download: () =>
      serializeAsJSON(
        api.getSceneElements(),
        api.getAppState(),
        api.getFiles(),
        "local",
      ),
    async render() {
      const elements = api.getSceneElements();
      await document.fonts.ready;
      const png = await exportToBlob({
        elements,
        files: api.getFiles(),
        appState: {
          ...api.getAppState(),
          // Excalidraw applies the display scale *after* checking the
          // size cap for smaller scenes. Keep native previews independent
          // of the screen and embed the original editable assets.
          exportScale: 1,
          exportEmbedScene: true,
          exportBackground: true,
          exportWithDarkMode: false,
        },
        exportPadding: 24,
        mimeType: "image/png",
        // A blank scene has no content bounds. Give its native preview a
        // useful click target while embedding the real, empty element list.
        ...(elements.length
          ? { maxWidthOrHeight: 1600 }
          : { getDimensions: () => ({ width: 960, height: 640 }) }),
      });
      const header = new DataView(await png.slice(16, 24).arrayBuffer());
      return { png, width: header.getUint32(0), height: header.getUint32(4) };
    },
  };
};

Object.assign(window, { startBoardEditor: start });
