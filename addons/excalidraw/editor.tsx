// Runs in the drawing document only. Its keyboard handlers, portals and
// styles belong to that window. No React nodes cross the document boundary.
import { createRoot } from "react-dom/client";
import {
  Excalidraw,
  exportToBlob,
  loadFromBlob,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import type { StartEditor } from "./scene";

const start: StartEditor = async (scene, dark) => {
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
