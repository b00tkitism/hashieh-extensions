// The editor element of a note with a page: the real block std scope, so that
// selections are the editor's own, and with `canvas: true` the real surface
// models of a canvas. Nothing is laid out or painted.

export function createCanvasView({ platform, peer, store, canvas, bridge }) {
  const { BlockStdScope } = platform.editor;
  const extensions = [];
  if (bridge) extensions.push({ setup: (di) => bridge.setup(di, canvas) });
  if (canvas) {
    const native = platform.canvas;
    extensions.push(
      native.EditPropsStore,
      native.EdgelessCRUDExtension,
      native.EdgelessFrameManager,
    );
  }
  const std = new BlockStdScope({ store, extensions });
  const element = std.render();
  // Views of blocks are not loaded, and nothing is drawn.
  element.render = () => null;
  let gfx;
  if (canvas) {
    gfx = std.get(platform.editor.GfxControllerIdentifier);
    const root = { gfx, isConnected: true };
    const query = element.querySelector.bind(element);
    element.querySelector = (selector) =>
      selector === "affine-edgeless-root" ? root : query(selector);
  }
  peer.body.append(element);
  return {
    element,
    std,
    gfx,
    canvas: (host) => (canvas ? { canvas: host.canvasTools, gfx } : {}),
    dispose() {
      element.remove();
      std.unmount();
    },
  };
}
