// Runs in the drawing document only. Its keyboard handlers, portals and
// styles belong to that window. No React nodes cross the document boundary.
import { createRoot } from "react-dom/client";
import {
  Excalidraw,
  CaptureUpdateAction,
  exportToBlob,
  hashElementsVersion,
  loadFromBlob,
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
  const api = await new Promise<ExcalidrawImperativeAPI>((ready) => {
    root.render(
      <Excalidraw
        excalidrawAPI={(instance) => {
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
  });
  // Default centering can put every shape but the nearest one offscreen
  // when a desktop drawing opens on a phone. Fit once, before editing.
  const initial = api.getSceneElements();
  if (initial.length) {
    api.scrollToContent(initial, {
      fitToViewport: true,
      viewportZoomFactor: 0.8,
      maxZoom: 1,
      animate: false,
    });
  }
  return {
    dispose: () => root.unmount(),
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
      const remote = restoreElements(
        elements as unknown as Parameters<typeof restoreElements>[0],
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
    },
    onEdit(changed) {
      let version = hashElementsVersion(api.getSceneElementsIncludingDeleted());
      let color = api.getAppState().viewBackgroundColor;
      return api.onChange((elements, state) => {
        const next = hashElementsVersion(elements);
        if (next !== version || color !== state.viewBackgroundColor) {
          version = next;
          color = state.viewBackgroundColor;
          changed();
        }
      });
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
      if (!elements.length) {
        throw Error("Draw something before saving the whiteboard.");
      }
      await document.fonts.ready;
      const png = await exportToBlob({
        elements,
        files: api.getFiles(),
        appState: {
          ...api.getAppState(),
          exportEmbedScene: true,
          exportBackground: true,
          exportWithDarkMode: false,
        },
        exportPadding: 24,
        mimeType: "image/png",
        maxWidthOrHeight: 1600,
      });
      const header = new DataView(await png.slice(16, 24).arrayBuffer());
      return { png, width: header.getUint32(0), height: header.getUint32(4) };
    },
  };
};

Object.assign(window, { startBoardEditor: start });
