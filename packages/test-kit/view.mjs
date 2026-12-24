// The open note of one editor: the app's note collection over the editor's
// device, a real store, Undo, access and, with a page, the host's editor
// bridge for selections and commands.
import * as Y from "yjs";

import { createAppWorkspace } from "./app.mjs";
import { createCanvasView } from "./canvas.mjs";

const storeId = "view";

export function createView({ platform, peer, specs, canvas, join }) {
  const { device } = peer;
  const { WorkspaceImpl } = platform.workspace;
  const { Text } = peer.modules["@blocksuite/affine/store"];
  const access = new Map();
  let writableAll = true;
  let collection;
  let subscription;
  let runtime;
  let hostModule;
  let bridge;
  let shown;
  const active =
    [...specs].find(
      ([id, spec]) => id === "doc" && (spec.state ?? "open") === "open",
    )?.[0] ??
    [...specs].find(([, spec]) => (spec.state ?? "open") === "open")?.[0] ??
    [...specs.keys()][0];
  let current = active;

  const extension = {
    setup: (di) => runtime?.extensions.applyExtensions(di, "stores", "store"),
  };

  let app;
  /** The plugin extensions of the framework in the app workspace, if any. */
  let registry;
  let framed = false;
  function createCollection() {
    if (peer.page) {
      app = createAppWorkspace({
        platform,
        device,
        join,
        configure: (framework) => registry?.applyFramework(framework),
      });
      collection = app.collection;
    } else {
      collection = new WorkspaceImpl({
        id: "workspace",
        rootDoc: device.root,
        blobSource: device.blobs.source,
        onLoadDoc: (doc) => {
          if (doc !== device.root) device.connect(doc);
        },
        onLoadAwareness: join,
      });
    }
    subscription = collection.meta.docMetaAdded.subscribe((id) =>
      collection.docs.get(id)?.storeExtensions.push(extension),
    );
    for (const doc of collection.docs.values())
      doc.storeExtensions.push(extension);
  }
  function disposeCollection() {
    subscription.unsubscribe();
    if (app) app.dispose();
    else collection.dispose();
  }
  createCollection();

  const workspace = () =>
    app?.workspace ?? {
      id: "workspace",
      rootYDoc: device.root,
      docCollection: collection,
      engine: device.engine,
    };
  let bound = workspace();

  const readable = (id) =>
    access.get(id)?.read ?? specs.get(id)?.readable ?? true;
  const writable = (id) =>
    writableAll &&
    readable(id) &&
    (access.get(id)?.write ?? specs.get(id)?.writable ?? true);

  const docOf = (id) => {
    const doc = collection.docs.get(id);
    if (!doc) throw new Error(`No test note ${id}`);
    return doc;
  };
  const loadOpen = () => {
    for (const [id, spec] of specs) {
      if ((spec.state ?? "open") === "open") collection.docs.get(id)?.load();
    }
  };

  function close() {
    if (!shown) return;
    const { doc, store, element, detachHistory, scene, stopWaiting } = shown;
    shown = undefined;
    stopWaiting?.();
    detachHistory?.();
    scene?.dispose();
    element?.remove?.();
    doc.removeStore({ id: storeId });
    store.dispose();
  }

  /** The editor of the open note, on the page. */
  function mount() {
    const scene = createCanvasView({
      platform,
      peer,
      store: shown.store,
      canvas,
      bridge,
      registry: runtime.extensions,
    });
    shown.scene = scene;
    shown.element = scene.element;
    bridge?.mount(scene.element);
    runtime.extensions.created.emit(scene.element);
  }

  /**
   * Until the first block of a note has arrived, the app shows it as loading,
   * without an editor.
   */
  function mountWhenLoaded() {
    const { doc, store } = shown;
    if (store.root) return mount();
    // After the whole update, when the store knows all of its blocks.
    const arrived = () => {
      if (!store.root) return;
      shown.stopWaiting();
      mount();
      runtime.binding.viewChanged.emit();
    };
    doc.spaceDoc.on("afterAllTransactions", arrived);
    shown.stopWaiting = () =>
      doc.spaceDoc.off("afterAllTransactions", arrived);
  }

  function show() {
    if (!runtime) return;
    const doc = docOf(current);
    doc.load();
    const store = doc.getStore({ id: storeId });
    store.load();
    store.readonly = !writable(current);
    shown = {
      doc,
      store,
      detachHistory: runtime.binding.attach(
        store.spaceDoc,
        store.history.undoManager,
      ),
    };
    if (peer.page) return mountWhenLoaded();
    shown.element = {
      store,
      isConnected: true,
      querySelector: () => undefined,
    };
  }

  const apply = () => {
    if (!runtime) return;
    const readonly = !writable(current);
    if (shown) shown.store.readonly = readonly;
    runtime.binding.set(bound, current, readonly);
  };

  const view = {
    get collection() {
      return collection;
    },
    get active() {
      return current;
    },
    get store() {
      return shown?.store;
    },
    get element() {
      return shown?.element;
    },
    get scene() {
      return shown?.scene;
    },
    /** A note with a page whose content has not arrived. */
    get loading() {
      return !!shown && !shown.element;
    },
    get bridge() {
      return bridge;
    },
    /** Where the app looks for a service, for `ctx.framework.get`. */
    service: (identifier) => app?.scope.getOptional(identifier),
    attach(next, host) {
      view.detach();
      runtime = next;
      hostModule = host;
      const { binding } = runtime;
      loadOpen();
      bound = workspace();
      binding.view = () =>
        shown && {
          host: shown.element,
          mode: canvas ? "edgeless" : "page",
          watchHost: () => ({ unsubscribe() {} }),
          switchMode() {},
        };
      const editorOf = (doc) =>
        shown?.element && shown.store.spaceDoc === doc ? shown : undefined;
      binding.editor = (doc) => {
        const open = editorOf(doc);
        return open && { store: open.store, Text, ...open.scene?.canvas(host) };
      };
      binding.editors = (doc) => {
        const open = editorOf(doc);
        return open ? [open.store] : [];
      };
      bridge = peer.page ? new hostModule.EditorBridge(runtime) : undefined;
      if (bridge && canvas) binding.canvasTools = hostModule.canvasTools;
      binding.access = {
        known: (_workspace, id) => ({
          read: readable(id) ? "allowed" : "denied",
          write: writable(id) ? "allowed" : "denied",
        }),
        refresh() {},
        watch: () => () => {},
      };
      Object.assign(binding, app?.services);
      binding.userData = () => ({
        current: () => device.user,
        onDidChange: () => () => {},
      });
      binding.docReadPermission = async (_workspace, id) => readable(id);
      binding.docPermission = async (_workspace, id) => () => writable(id);
      binding.openDoc = (id) => {
        view.navigate(id);
        peer.navigated?.();
      };
      show();
      binding.canWriteWorkspace = writableAll;
      apply();
      return bridge;
    },
    detach() {
      close();
      runtime = undefined;
      bridge = undefined;
    },
    /**
     * A store knows the block types that were registered when it was made, and
     * a workspace its services. Returns the new bridge of a new workspace.
     */
    reopen() {
      if (!runtime) return;
      const hooks = !!app && runtime.extensions.framework.size > 0;
      if (hooks || framed) {
        framed = hooks;
        const [next, module] = [runtime, hostModule];
        registry = next.extensions;
        view.reset();
        const made = view.attach(next, module);
        next.binding.viewChanged.emit();
        return made;
      }
      close();
      show();
      apply();
      runtime.binding.viewChanged.emit();
    },
    /** The user goes to a page without an editor, such as All docs. */
    leave() {
      if (!shown) return;
      close();
      runtime.binding.set(bound);
      runtime.binding.viewChanged.emit();
    },
    navigate(id) {
      docOf(id);
      if (id === current && shown) return;
      close();
      current = id;
      show();
      apply();
      runtime?.binding.viewChanged.emit();
    },
    access(id, change) {
      docOf(id);
      const before = { read: readable(id), write: writable(id) };
      access.set(id, { ...access.get(id), ...change });
      if (before.read === readable(id) && before.write === writable(id)) return;
      apply();
      if (!runtime) return;
      const { binding } = runtime;
      binding.changes.emit({
        docId: id,
        added: [],
        changed: [],
        removed: [],
        kind: "access",
        source: "unknown",
      });
      binding.accessChanged.emit();
    },
    setWritable(value) {
      writableAll = value;
      if (!runtime) return;
      runtime.binding.canWriteWorkspace = value;
      apply();
      runtime.binding.viewChanged.emit();
    },
    writable,
    readable,
    /**
     * A new workspace over the device: after a reload, or, with the server's
     * note list as `kept`, after an eviction.
     */
    reset(kept = device.root) {
      view.detach();
      const update = Y.encodeStateAsUpdate(kept);
      disposeCollection();
      device.root.destroy();
      device.root = new Y.Doc();
      createCollection();
      Y.applyUpdate(device.root, update, device.server);
      // A note that only this device knew is gone with it.
      if (!collection.docs.get(current)) current = active;
    },
    dispose() {
      view.detach();
      disposeCollection();
    },
  };
  return view;
}
