// What a test does with one editor.
import * as Y from "yjs";

import { errorName } from "./faults.mjs";
import { mountContribution } from "./mount.mjs";
import { createUI } from "./ui.mjs";

const checkCode = (code) => {
  if (code !== undefined && !errorName(code)) {
    throw new Error("Unknown delivery failure");
  }
};

export function createEditor({ peer, client, view, server, connectivity }) {
  const { device } = peer;
  const ui = peer.page ? createUI(peer.page.window, peer.body) : undefined;
  const needPage = (what) => {
    peer.check();
    if (!peer.page)
      throw new Error(`Pass dom: true to createWorkspace for ${what}`);
  };
  peer.navigated = () => {
    client.navigated().catch(console.warn);
  };

  const sharedDoc = (id) => {
    peer.check();
    const doc = server.docs.get(id);
    if (!doc) throw new Error(`No test note ${id}`);
    return doc;
  };
  const meta = (id, changes) => {
    peer.check();
    const { meta } = view.collection;
    if (!meta.getDocMeta(id)) throw new Error(`No test note ${id}`);
    meta.setDocMeta(id, changes);
  };

  const docs = {
    /** Move a note to the Trash, as the user does. */
    trash: (id) => meta(id, { trash: true, trashDate: Date.now() }),
    restore: (id) => meta(id, { trash: false, trashDate: undefined }),
    /** The content of a missing or partial note arrives from the server. */
    deliver(id) {
      const shared = sharedDoc(id);
      if (!device.online) throw new Error("The test editor is offline");
      device.held.delete(id);
      const { doc } = device.entry(id);
      Y.applyUpdate(
        doc,
        Y.encodeStateAsUpdate(shared, Y.encodeStateVector(doc)),
        server,
      );
    },
    setReadable: (id, value) => (
      peer.check(),
      view.access(id, { read: value })
    ),
    setWritable: (id, value) => (
      peer.check(),
      view.access(id, { write: value })
    ),
  };

  const storage = {
    /** The most bytes this device may keep, or `undefined` for no limit. */
    setQuota(bytes) {
      peer.check();
      device.setQuota(bytes);
      if (!device.localProblem()) device.resume();
    },
    /**
     * Fail local writes ("write"), local reads ("read"), file uploads
     * ("upload") or downloads ("download"), until `recover()`. The default
     * code is "unavailable".
     */
    fail(kind, code = "unavailable") {
      peer.check();
      if (!["write", "read", "upload", "download"].includes(kind)) {
        throw new Error("Unknown storage failure");
      }
      checkCode(code);
      device.faults = { ...device.faults, [kind]: code };
      device.report();
      if (!device.localProblem()) device.resume();
    },
    /** End every failure that `fail` started. */
    recover() {
      peer.check();
      device.faults = {};
      device.report();
      if (!device.localProblem()) device.resume();
    },
    /**
     * The browser deleted the site's data while the app was closed: notes,
     * files, `storage.local`, `storage.device`, device settings, and whatever
     * had not reached the server. The host starts anew, and the next `sync()`
     * brings the notes back.
     */
    async evict() {
      peer.check();
      await client.evict(() => {
        // Only what the server has can be loaded again.
        view.reset(server.root);
        device.evict(server.users.get(peer.subject));
      });
    },
    /** Bytes that notes, files and plugin databases take on this device. */
    used() {
      peer.check();
      return device.used();
    },
  };

  const places = (targets) => {
    const workspace = "workspace";
    return [targets].flat().map((target) => {
      const place = typeof target === "string" ? { id: target } : target;
      return { workspace, doc: view.active, offset: 0, length: 0, ...place };
    });
  };

  return {
    name: peer.name,
    account: peer.account,
    platform: peer.clientPlatform,
    dispose: () => peer.dispose(),
    get context() {
      return client.context;
    },
    get scopedContext() {
      return client.scopedContext;
    },
    get doc() {
      return client.doc;
    },
    get exports() {
      return client.exports;
    },
    plugin: (id) => client.plugin(id),
    install: client.install,
    restart: client.restart,
    rollback: client.rollback,
    tools: client.tools,
    permissions: client.permissions,
    docs,
    storage,
    get ui() {
      needPage("editor.ui");
      return ui;
    },
    mount(id, props) {
      needPage("editor.mount");
      return mountContribution({
        runtime: client.runtime,
        pages: client.pages,
        host: client.host,
        body: peer.body,
        docId: view.active,
        workspaceId: "workspace",
        id,
        props,
      });
    },
    /** The note that the editor shows. */
    get docId() {
      return view.active;
    },
    /** Show another note, as a click on its link does. */
    async navigate(id) {
      peer.check();
      view.navigate(id);
      await client.navigated();
    },
    /**
     * Select blocks, or text in them: a block ID, `{ id, offset, length }`, or
     * several. An empty list clears the selection.
     */
    select(targets) {
      needPage("select()");
      const list = places(targets);
      if (!list.length) {
        view.element?.std.selection.clear();
        return;
      }
      client.runtime.actions.select(
        list.map((place) => ({
          ...place,
          kind: place.kind ?? (place.length ? "text" : "block"),
        })),
      );
    },
    /**
     * Run a command as the user does from this surface, on the current
     * selection. It rejects if the command is not offered there.
     */
    async runCommand(id, surface) {
      peer.check();
      const { runtime, bridge } = client;
      if (!runtime) throw new Error("No active test release");
      const source = surface ?? "palette";
      if (!bridge) {
        if (surface !== undefined && surface !== "palette") {
          needPage("commands of a menu or toolbar");
        }
        return runtime.execute(id);
      }
      if (!runtime.actions.has(id)) {
        return runtime.execute(id);
      }
      const offered = runtime.actions.resolve(
        id,
        runtime.actions.read(),
        source,
      );
      if (!offered || offered.item?.disabled) {
        throw new Error(`${id} is not offered here: ${source}`);
      }
      let result;
      await bridge.launch(
        id,
        source,
        (...args) => (result = runtime.execute(id, ...args)),
      );
      return result;
    },
    /** With `canvas: true`, what a user does on the canvas. */
    get canvas() {
      needPage("editor.canvas");
      const { scene } = view;
      if (view.loading) {
        throw new Error("The note is still loading, so it has no canvas yet");
      }
      if (!scene?.gfx)
        throw new Error(
          "Pass canvas: true to createWorkspace for editor.canvas",
        );
      return canvasDriver(scene, view, peer.page.window);
    },
    undo() {
      peer.check();
      if (!view.writable(view.active)) {
        throw new Error("Read-only test editor");
      }
      view.store?.undo();
    },
    redo() {
      peer.check();
      if (!view.writable(view.active)) {
        throw new Error("Read-only test editor");
      }
      view.store?.redo();
    },
    setOnline(value) {
      peer.check();
      if (!value) {
        client.cancelTools();
      }
      device.online = value;
      for (const listener of peer.onlineListeners) listener();
      connectivity(peer);
      device.report();
    },
    failDelivery(stage, code) {
      peer.check();
      checkCode(code);
      device.refused = { ...device.refused, [stage]: code };
      if (!device.localProblem()) device.resume();
      device.report();
    },
    /** The server refuses sync with this message, until called without one. */
    failSync(message) {
      peer.check();
      device.syncFailure = message;
      device.report();
    },
    setReadable: (value) => (
      peer.check(),
      view.access(view.active, { read: value })
    ),
    setWritable: (value) => (peer.check(), view.setWritable(value)),
  };
}

function canvasDriver({ gfx, std }, view, window) {
  const element = (id) => {
    const found = gfx.getElementById(id);
    if (!found) throw new Error(`No element ${id} on the canvas`);
    return found;
  };
  return {
    gfx,
    std,
    /** Select elements and blocks of the canvas. */
    select(ids) {
      const elements = [ids].flat();
      elements.forEach(element);
      gfx.selection.set({ elements, editing: false });
    },
    get selected() {
      return [...gfx.selection.selectedIds];
    },
    /** Lock or unlock, as the user does from the toolbar. */
    lock(id, locked = true) {
      const model = element(id);
      view.store.transact(() => {
        if (locked) model.lock();
        else model.unlock();
      });
    },
    /** The user leaves for a page without an editor. */
    navigateAway() {
      view.leave();
    },
    /**
     * A stroke over points in canvas coordinates: down at the first, a move
     * to each next one, then up. `end: "cancel"` is what a browser sends when
     * it takes a touch over; `end: "none"` leaves it pressed, for example to
     * add a second finger with another `pointerId`.
     */
    pointer({
      type = "mouse",
      points,
      pressure = type === "mouse" ? 0.5 : 0.7,
      pointerId = 1,
      end = "up",
      shiftKey = false,
      ctrlKey = false,
      altKey = false,
      metaKey = false,
    }) {
      if (!points?.length) throw new Error("Give the points of the stroke");
      if (!["up", "cancel", "none"].includes(end)) {
        throw new Error(`Unknown end of a stroke: ${end}`);
      }
      const send = (name, [x, y], pressed) => {
        const [clientX, clientY] = gfx.viewport.toViewCoord(x, y);
        std.host.querySelector("affine-edgeless-root").dispatchEvent(
          new window.PointerEvent(name, {
            bubbles: true,
            cancelable: true,
            clientX,
            clientY,
            pointerId,
            pointerType: type,
            isPrimary: pointerId === 1,
            pressure: pressed ? pressure : 0,
            button: name === "pointermove" ? -1 : 0,
            buttons: pressed ? 1 : 0,
            shiftKey,
            ctrlKey,
            altKey,
            metaKey,
          }),
        );
      };
      const [first, ...rest] = points;
      send("pointerdown", first, true);
      for (const point of rest) send("pointermove", point, true);
      if (end !== "none") send(`pointer${end}`, points.at(-1), false);
    },
  };
}
