// The editor element of a note with a page: the real block std scope, so that
// selections are the editor's own, and with `canvas: true` the real surface
// models of a canvas. Nothing is laid out or painted.

export function createCanvasView({
  platform,
  peer,
  store,
  canvas,
  bridge,
  registry,
}) {
  const { BlockStdScope } = platform.editor;
  const extensions = [];
  if (bridge) extensions.push({ setup: (di) => bridge.setup(di, canvas) });
  if (canvas) {
    const native = platform.canvas;
    // The app's default tool needs its views. This one takes its place.
    class DefaultTool extends native.BaseTool {
      static toolName = "default";
    }
    extensions.push(
      native.EditPropsStore,
      native.EdgelessCRUDExtension,
      native.EdgelessFrameManager,
      native.ToolController,
      // Keeps the paths of connectors on their elements.
      native.connectorWatcherExtension,
      DefaultTool,
    );
  }
  // The views that plugins of the internals tier add.
  extensions.push({
    setup: (di) =>
      registry.applyExtensions(di, "views", canvas ? "edgeless" : "page"),
  });
  const std = new BlockStdScope({ store, extensions });
  const element = std.render();
  // Views of blocks are not loaded, and nothing is drawn.
  element.render = () => null;
  let gfx;
  if (canvas) {
    gfx = std.get(platform.editor.GfxControllerIdentifier);
    // There is no layout: the canvas has the size of a laptop window.
    const window = peer.page.window;
    element.getBoundingClientRect = () => new window.DOMRect(0, 0, 1440, 900);
    Object.defineProperty(element, "offsetWidth", { value: 1440 });
    gfx.viewport.setShellElement(element);
    // Stands in for the view of the canvas, which the host listens on.
    const root = window.document.createElement("div");
    root.gfx = gfx;
    element.append(root);
    const query = element.querySelector.bind(element);
    element.querySelector = (selector) =>
      selector === "affine-edgeless-root" ? root : query(selector);
  }
  // What the host mounts overlays into.
  const frame = peer.page.window.document.createElement("div");
  if (canvas) frame.className = "affine-edgeless-viewport";
  frame.append(element);
  peer.body.append(frame);
  return {
    element,
    std,
    gfx,
    canvas: (host) => (canvas ? { canvas: host.canvasTools, gfx } : {}),
    dispose() {
      frame.remove();
      std.unmount();
    },
  };
}
