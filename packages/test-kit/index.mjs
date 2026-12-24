import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";

import { bindAI } from "./ai.mjs";
import { bindHTTP } from "./http.mjs";
import { createTools } from "./tools.mjs";
export { createAI } from "./ai.mjs";
export { createHTTP } from "./http.mjs";
export { expectNoLeaks } from "./leaks.mjs";

const server = "https://catalog.example.test";
const root = server + "/plugins/";
const renderer = "dist/renderer.js";
const manifestFile = "affine-plugin.json";

function memory() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
}

// Use the checked-out host's own discovery, integrity checks, approval,
// cache, installation and rollback. Replace only browser module import:
// fixture bytes identify a supplied factory and are never executed in Node.
async function profile({ loadModule, catalogEntry, savedApproval }, peer) {
  const factories = new Map();
  const localStorage = memory();
  // Only a real web client asks for its session at startup and then stays
  // without plugins offline. A restart here models the clients that start from
  // their cache, so only checks made by a running plugin fail offline.
  let starting = false;
  const request = bindHTTP(peer.http, () => peer.online);
  const globals = {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
    localStorage,
    navigator: {
      get onLine() {
        return peer.online;
      },
    },
    async fetch(url, init) {
      // The host itself passes addresses, and ctx.net.fetch a Request.
      if (url instanceof Request) {
        return request(url, init);
      }
      if (url === "/api/auth/session") {
        if (!peer.online && !starting) {
          throw new TypeError("Session offline");
        }
        return Response.json({
          user: peer.account === "local" ? null : { id: peer.account },
        });
      }
      if (!peer.online) {
        throw new TypeError("Catalog offline");
      }
      if (url === root + "index.json") {
        return Response.json(catalog ? [catalog.entry] : []);
      }
      const path = new URL(url).pathname;
      const prefix = `/plugins/${catalog.entry.id}/`;
      const key = path.slice(prefix.length);
      if (!path.startsWith(prefix) || !Object.hasOwn(catalog.files, key)) {
        return new Response(null, { status: 404 });
      }
      return new Response(catalog.files[key]);
    },
  };
  const [host, startup, { prepareAIEdit }] = await Promise.all([
    loadModule("./kit-host.ts", globals),
    loadModule("../src/startup.ts", globals),
    loadModule("../src/ai-edits.ts", globals),
  ]);
  const { Host, convertBlockData, transferHooks } = host;
  // The app sets this up at startup, for the records of a replaced block.
  transferHooks.beforeReplace.add(convertBlockData);
  const tools = createTools(peer, prepareAIEdit);
  const storage = startup.accountStorage();
  storage.setAccount(peer.account);
  storage.setItem(startup.trustedServerKey, server);
  let catalog;
  let runtime;
  let installed;
  let answer = false;
  const asked = [];
  const permissions = {
    get asked() {
      return [...asked];
    },
    answer(value) {
      answer = value;
    },
    set(permission, allowed) {
      peer.check();
      const [entry] = runtime?.entries.values() ?? [];
      if (!entry) {
        throw new Error("No active test release");
      }
      runtime.grants.set(entry, [permission], allowed);
    },
  };
  function close() {
    tools.detach();
    installed = undefined;
    if (peer.closed) {
      factories.clear();
      catalog = undefined;
    }
    if (runtime) {
      for (const entry of runtime.entries.values()) {
        entry.lifetime.dispose();
      }
      runtime.binding.set();
      peer.detach();
      runtime = undefined;
    }
  }
  async function boot(action) {
    starting = true;
    try {
      await start(action);
    } finally {
      starting = false;
    }
  }
  async function start(action = "restart") {
    peer.check();
    const errors = [];
    const { sources, server: selected } = await startup.discoverSources(
      "web",
      storage,
      errors,
      { version: peer.version },
    );
    peer.check();
    if (errors.length || sources.length !== 1) {
      throw new Error(errors.join("; ") || "No cached release");
    }
    const [source] = sources;
    // Keep an active editor usable if Settings has no earlier revision.
    // Discover again because an install can change the cached alternate.
    if (action === "rollback" && source.alternate?.action !== "Roll back") {
      throw new Error("No previous release");
    }
    close();
    const { id } = source.manifest;
    let context;
    source.load = async (signal) => {
      await source.verifyFiles();
      await source.checkSession();
      source.checkApproval();
      signal.throwIfAborted();
      const factory = factories.get(source.approval);
      if (!factory) {
        throw new Error("Unrecognized test revision");
      }
      const instance = factory();
      return {
        configure: instance.configure?.bind(instance),
        migrateSettings: instance.migrateSettings?.bind(instance),
        activate(ctx) {
          context = ctx;
          return instance.activate?.(ctx);
        },
      };
    };
    runtime = new Host({
      platform: "web",
      version: peer.version,
      storage,
      modules: peer.modules,
      ai: bindAI(
        peer.ai,
        () => peer.online,
        (listener) => {
          peer.onlineListeners.add(listener);
          return () => peer.onlineListeners.delete(listener);
        },
      ),
      askPermission: async ({ permission }) => {
        asked.push(permission);
        return answer;
      },
      ...tools.options,
      setEnabled: (...args) => startup.setSourceEnabled(storage, ...args),
    });
    runtime.server = selected;
    runtime.account = peer.account;
    runtime.aiAccount = peer.account === "local" ? undefined : peer.account;
    peer.attach(runtime.binding);
    tools.bind(runtime);
    await runtime.load(sources);
    peer.check();
    const entry = runtime.entries.get(id);
    if (!entry) {
      throw new Error(runtime.errors.join("; ") || "Invalid manifest");
    }
    if (action === "rollback") {
      await runtime.changeRevision(id);
      return boot();
    }
    if (action === "install" && !source.enabled) {
      await runtime.enable(id, true);
      if (entry.status === "pending reload") {
        return boot();
      }
    }
    if (!source.enabled || entry.reason) {
      throw new Error(entry.reason || "Approval required");
    }
    await runtime.start();
    peer.check();
    if (entry.reason) {
      throw new Error(entry.reason);
    }
    const exports = await runtime.activate(id);
    const doc = await context.docs.current();
    peer.check();
    installed = { context, doc, exports };
  }
  let busy = false;
  async function transition(action) {
    peer.check();
    if (busy) {
      throw new Error("Test profile is busy");
    }
    busy = true;
    try {
      await action();
    } finally {
      busy = false;
      if (peer.closed) {
        close();
      }
    }
  }
  function current() {
    peer.check();
    if (!installed) {
      throw new Error("No active test release");
    }
    return installed;
  }
  return {
    tools: tools.api,
    permissions,
    get context() {
      return current().context;
    },
    get doc() {
      return current().doc;
    },
    get exports() {
      return current().exports;
    },
    install({ manifest, create }, options = {}) {
      return transition(async () => {
        if (!peer.online) {
          throw new Error("Catalog offline");
        }
        if (catalog && catalog.entry.id !== manifest.id) {
          throw new Error("Test profile belongs to a different plugin");
        }
        const files = {
          [manifestFile]: JSON.stringify(manifest),
          [renderer]: `// Test fixture ${crypto.randomUUID()}`,
        };
        const entry = catalogEntry(manifest.id, files);
        const previous = catalog;
        if (options.corrupt) {
          files[renderer] += " changed";
        }
        const key = savedApproval(server, entry);
        factories.set(key, create);
        catalog = { entry, files, approval: key };
        try {
          await boot("install");
        } catch (reason) {
          close();
          // A rejected download is withdrawn by the fixture server. Refresh
          // the real catalog cache before an offline restart. If activation
          // failed *after* approval, leave the bad release available for an
          // explicit rollback, just like Settings.
          if (
            !peer.closed &&
            storage.getItem(`enabled:${manifest.id}`) !== key
          ) {
            catalog = previous;
            factories.delete(key);
            if (previous && peer.online && !peer.closed) {
              await boot();
            }
          }
          throw reason;
        } finally {
          // Settings can only switch between the catalog and its last
          // approved alternate. Release closures for superseded fixtures.
          const previousKey = storage.getItem(`rollback:${manifest.id}`);
          for (const approval of factories.keys()) {
            if (approval !== previousKey && approval !== catalog?.approval) {
              factories.delete(approval);
            }
          }
        }
      });
    },
    restart: () => transition(() => boot()),
    rollback: () => transition(() => boot("rollback")),
    close,
  };
}

function createStore(Y, spaceDoc, awareness, getSchema) {
  const blocks = spaceDoc.getMap("blocks");
  function model(id) {
    const map = blocks.get(id);
    if (!map) {
      return;
    }
    return {
      id,
      flavour: map.get("sys:flavour"),
      text: map.get("prop:text"),
      children: map
        .get("sys:children")
        .toArray()
        .map((id) => ({ id })),
    };
  }
  return {
    spaceDoc,
    readonly: false,
    // The page around the note is left out.
    root: { id: "note" },
    isEditable: (id) => blocks.has(id),
    transact: (fn) => spaceDoc.transact(fn),
    awarenessStore: { awareness },
    schema: {
      get: getSchema,
      validate(type, parent) {
        if (
          type !== "affine:paragraph" ||
          !["affine:note", "affine:paragraph"].includes(parent)
        ) {
          throw new Error("Unsupported test block structure");
        }
      },
      safeValidate(type, parent) {
        try {
          this.validate(type, parent);
          return true;
        } catch {
          return false;
        }
      },
    },
    getModelsByFlavour: (type) =>
      [...blocks.keys()].map(model).filter((m) => m.flavour === type),
    getBlock: (id) => ({ model: model(id) }),
    getParent(target) {
      const id = target.id ?? target;
      for (const [key, block] of blocks) {
        if (block.get("sys:children").toArray().includes(id)) {
          return model(key);
        }
      }
    },
    // The paragraph around a custom block, while it repeats the block's text or
    // the block shows that text itself.
    getMirror(target) {
      const block = model(target.id ?? target);
      const parent = block && this.getParent(block);
      return parent?.flavour === "affine:paragraph" &&
        /^(?!affine:).+:/.test(block.flavour) &&
        parent.children[0].id === block.id &&
        (this.framesOf(block).includes("text") ||
          parent.text.toString() === block.text.toString())
        ? parent
        : null;
    },
    getMirrorId(id) {
      return this.getMirror(id)?.id ?? null;
    },
    framesOf: ({ flavour }) => getSchema(flavour)?.model.frames ?? [],
    // Lines below a custom block stay when it is moved or deleted, unless they
    // belong to it.
    detach(target) {
      const mirror = this.getMirror(target);
      const id = mirror?.id ?? target.id ?? target;
      const list = blocks.get(this.getParent(id).id).get("sys:children");
      const index = list.toArray().indexOf(id);
      const keepsLines =
        mirror &&
        this.framesOf(model(target.id ?? target)).includes("children");
      const others = keepsLines
        ? []
        : (mirror?.children.slice(1).map((child) => child.id) ?? []);
      if (others.length) {
        blocks.get(id).get("sys:children").delete(1, others.length);
      }
      list.delete(index, 1);
      list.insert(index, others);
      return id;
    },
    moveBlocks([target], parent, before) {
      const beside = before?.id ?? before;
      const next = beside && (this.getMirrorId(beside) ?? beside);
      const id = this.detach(target);
      const list = blocks.get(parent.id ?? parent).get("sys:children");
      const index = next ? list.toArray().indexOf(next) : list.length;
      list.insert(index, [id]);
    },
    deleteBlock(target) {
      const remove = (id) => {
        blocks.get(id).get("sys:children").forEach(remove);
        blocks.delete(id);
      };
      remove(this.detach(target));
    },
    addBlock(type, props, parent, index) {
      const id = crypto.randomUUID();
      const list = blocks.get(parent).get("sys:children");
      blocks.set(
        id,
        new Y.Map([
          ["sys:flavour", type],
          ["sys:children", new Y.Array()],
        ]),
      );
      list.insert(index ?? list.length, [id]);
      this.updateBlock(id, props);
      return id;
    },
    updateBlock(id, props) {
      for (const [key, value] of Object.entries(props)) {
        blocks.get(id).set("prop:" + key, value);
      }
    },
  };
}

export async function createWorkspace({
  checkout,
  paragraphs = { first: "" },
  ai,
  http,
}) {
  const host = resolve(checkout, "packages/frontend/plugin-host/test");
  const load = (name) => import(pathToFileURL(resolve(host, name)));
  const [{ Y, loadModule }, catalog, { readFile }] = await Promise.all([
    load("load-module.mjs"),
    load("catalog-fixture.mjs"),
    import("node:fs/promises"),
  ]);
  const { version } = JSON.parse(
    await readFile(resolve(checkout, "package.json")),
  );
  const modules = {
    "@blocksuite/affine/store": {
      BlockSchema: { parse: (schema) => schema },
      Text: Y.Text,
      internalPrimitives: { Text: (value) => new Y.Text(value) },
      defineBlockSchema: ({ flavour, props, metadata }) => ({
        model: { ...metadata, flavour, props },
        metadata,
      }),
      BlockSchemaExtension: (schema) => ({ schema }),
    },
  };
  const peers = new Set();
  const shared = { doc: new Y.Doc(), root: new Y.Doc() };
  // What the server keeps for each account and shows to nobody else.
  const accounts = new Map();
  const server = ({ name }) => {
    const user = accounts.get(name) ?? new Y.Doc();
    accounts.set(name, user);
    return { ...shared, user };
  };
  const blocks = shared.doc.getMap("blocks");
  blocks.set(
    "note",
    new Y.Map([
      ["sys:flavour", "affine:note"],
      ["sys:children", new Y.Array()],
    ]),
  );
  for (const [key, value] of Object.entries(paragraphs)) {
    if (!key || key === "note" || typeof value !== "string") {
      throw new Error("Invalid test paragraph");
    }
    blocks.set(
      key,
      new Y.Map([
        ["sys:flavour", "affine:paragraph"],
        ["prop:text", new Y.Text(value)],
        ["sys:children", new Y.Array()],
      ]),
    );
    blocks.get("note").get("sys:children").push([key]);
  }
  let closed = false;
  function broadcast(sender, reconnect = false) {
    for (const recipient of peers) {
      if (recipient === sender) {
        continue;
      }
      const routes = [[sender, recipient]];
      if (reconnect) {
        routes.push([recipient, sender]);
      }
      for (const [from, to] of routes) {
        const id = from.doc.clientID;
        const had = to.states.has(id);
        const present = from.online && to.online;
        if (present) {
          to.states.set(id, structuredClone(from.self));
        } else {
          to.states.delete(id);
        }
        if (had || present) {
          to.awareness.emit("change", {
            added: present && !had ? [id] : [],
            updated: present && had ? [id] : [],
            removed: !present && had ? [id] : [],
          });
        }
      }
    }
  }
  function copy(from, to) {
    for (const key of ["doc", "root", "user"]) {
      Y.applyUpdate(
        to[key],
        Y.encodeStateAsUpdate(from[key], Y.encodeStateVector(to[key])),
        // Without an origin, Undo takes other people's edits for its own.
        "sync",
      );
    }
  }
  async function editor(name) {
    const doc = new Y.Doc();
    const root = new Y.Doc();
    const user = new Y.Doc({ guid: "userdata" });
    // Editors with the same name are tabs of one account.
    const self = { user: { id: name, name } };
    const states = new Map([[doc.clientID, self]]);
    const awareness = new EventEmitter();
    let changes = 1;
    doc.on("update", () => changes++);
    // Each editor has the blocks of its own plugins.
    const schemas = new Map();
    const storeModule = modules["@blocksuite/affine/store"];
    const defineBlockSchema = (spec) => {
      const schema = storeModule.defineBlockSchema(spec);
      schemas.set(spec.flavour, schema);
      return schema;
    };
    const store = createStore(Y, doc, awareness, (type) => schemas.get(type));
    const history = new Y.UndoManager(doc.getMap("blocks"));
    const view = { store, isConnected: false, querySelector: () => undefined };
    const events = new EventEmitter();
    const waits = new Set();
    let binding;
    let detachHistory;
    const peer = {
      doc,
      root,
      user,
      name,
      self,
      states,
      awareness,
      version,
      modules: {
        ...modules,
        "@blocksuite/affine/store": { ...storeModule, defineBlockSchema },
      },
      ai,
      http,
      account: ai ? "test-account" : "local",
      online: true,
      onlineListeners: new Set(),
      readable: true,
      refused: {},
      closed: false,
      check() {
        if (closed || peer.closed) {
          throw new Error("Test editor disposed");
        }
      },
      attach(next) {
        binding = next;
        view.isConnected = true;
        binding.editor = () => ({ store, Text: Y.Text });
        binding.view = () => ({ host: view, mode: "page" });
        binding.access = {
          known: () => ({
            read: peer.readable ? "allowed" : "denied",
            write: peer.readable && !store.readonly ? "allowed" : "denied",
          }),
          refresh() {},
          watch: () => () => {},
        };
        binding.userData = () => ({
          current: () => user,
          onDidChange: () => () => {},
        });
        binding.docReadPermission = async () => peer.readable;
        binding.docPermission = async () => () =>
          peer.readable && !store.readonly;
        binding.set(workspace, "doc", store.readonly);
        detachHistory = binding.attach(doc, history);
        binding.canWriteWorkspace = !store.readonly;
      },
      detach() {
        view.isConnected = false;
        detachHistory?.();
        detachHistory = undefined;
        binding = undefined;
      },
      dispose,
      acknowledge() {
        for (const finish of waits) {
          finish();
        }
        report({ synced: true });
      },
    };
    peer.check();
    copy(server(peer), peer);
    // The names that the app's storage and server give these failures.
    const names = {
      quota: "QuotaExceededError",
      permission_denied: "DOC_ACTION_DENIED",
      limit: "DOC_UPDATE_TOO_LARGE",
      unavailable: "Error",
    };
    let syncState;
    const report = ({ synced = false } = {}) => {
      const { online } = peer;
      const { local, server } = peer.refused;
      syncState = {
        ready: true,
        loaded: true,
        updating: !!local,
        synced: synced && online && !local && !server,
        syncing: online && !synced && !server,
        syncRetrying: !online,
        syncErrorMessage: online
          ? server
            ? `Test failure: ${server}`
            : null
          : "Offline",
        syncErrorName: online && server ? names[server] : null,
        syncRemoved: false,
        localError: local
          ? { name: names[local], message: `Test failure: ${local}` }
          : null,
      };
      events.emit("sync", syncState);
    };
    report({ synced: true });
    const listen = (fn) => {
      events.on("sync", fn);
      fn(syncState);
      return { unsubscribe: () => events.off("sync", fn) };
    };
    const saves = new Set();
    // Resolves when somebody calls what it adds to the set.
    const wait = (set, signal) =>
      new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        function finish() {
          set.delete(finish);
          signal?.removeEventListener("abort", finish);
          if (signal?.aborted) {
            reject(signal.reason);
          } else {
            resolve();
          }
        }
        set.add(finish);
        signal?.addEventListener("abort", finish, { once: true });
      });
    const workspace = {
      id: "workspace",
      rootYDoc: root,
      docCollection: {
        docs: new Map([["doc", { loaded: true, spaceDoc: doc }]]),
        slots: { docListUpdated: { subscribe: () => ({ unsubscribe() {} }) } },
      },
      engine: {
        doc: {
          waitForDocLoaded: async () => {},
          // `docs.versions` counts every change of the note.
          storage: {
            subscribeDocUpdate: () => () => {},
            getDocTimestamp: async () => ({ timestamp: new Date(changes) }),
            getDocTimestamps: async () => ({ doc: new Date(changes) }),
          },
          docState$: () => ({ subscribe: listen }),
          waitForSynced: (_, signal) => wait(waits, signal),
          waitForUpdated: async (_, signal) => {
            if (peer.refused.local) {
              await wait(saves, signal);
            }
          },
        },
      },
    };
    Object.assign(awareness, {
      clientID: doc.clientID,
      getStates: () => states,
      getLocalState: () => self,
      setLocalStateField(key, value) {
        self[key] = value;
        broadcast(peer);
      },
    });
    let client;
    try {
      client = await profile({ ...catalog, loadModule }, peer);
      peer.check();
    } catch (error) {
      history.destroy();
      doc.destroy();
      root.destroy();
      user.destroy();
      throw error;
    }
    function dispose() {
      if (peer.closed) {
        return;
      }
      peer.closed = true;
      client.close();
      history.destroy();
      peer.online = false;
      broadcast(peer);
      peers.delete(peer);
      doc.destroy();
      root.destroy();
      user.destroy();
    }
    peers.add(peer);
    broadcast(peer, true);
    return {
      name,
      dispose,
      get context() {
        return client.context;
      },
      get doc() {
        return client.doc;
      },
      get exports() {
        return client.exports;
      },
      install: client.install,
      restart: client.restart,
      rollback: client.rollback,
      tools: client.tools,
      permissions: client.permissions,
      undo() {
        peer.check();
        if (store.readonly || !peer.readable) {
          throw new Error("Read-only test editor");
        }
        history.undo();
      },
      redo() {
        peer.check();
        if (store.readonly || !peer.readable) {
          throw new Error("Read-only test editor");
        }
        history.redo();
      },
      setOnline(value) {
        peer.check();
        if (!value) {
          client.tools.cancel();
        }
        peer.online = value;
        for (const listener of peer.onlineListeners) listener();
        broadcast(peer, true);
        report();
      },
      failDelivery(stage, code) {
        peer.check();
        if (code !== undefined && !names[code]) {
          throw new Error("Unknown delivery failure");
        }
        peer.refused = { ...peer.refused, [stage]: code };
        if (!peer.refused.local) {
          saves.forEach((finish) => finish());
        }
        report();
      },
      setReadable(value) {
        peer.check();
        if (peer.readable === value) {
          return;
        }
        peer.readable = value;
        binding?.changes.emit({
          docId: "doc",
          added: [],
          changed: [],
          removed: [],
          kind: "access",
          source: "unknown",
        });
        binding?.accessChanged.emit();
      },
      setWritable(value) {
        peer.check();
        store.readonly = !value;
        if (binding) {
          binding.canWriteWorkspace = value;
          binding.set(workspace, "doc", !value);
          binding.viewChanged.emit();
        }
      },
    };
  }
  return {
    editor,
    async sync() {
      // Allow the host to arm barriers after the local transaction.
      await Promise.resolve();
      if (closed) {
        throw new Error("Test workspace disposed");
      }
      const online = [...peers].filter((peer) => peer.online);
      const accepted = online.filter(
        ({ refused }) => !refused.local && !refused.server,
      );
      for (const peer of accepted) {
        copy(peer, server(peer));
      }
      for (const peer of online) {
        copy(server(peer), peer);
      }
      for (const peer of accepted) {
        peer.acknowledge();
      }
      // Let plugins hear about it.
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
      }
    },
    dispose() {
      if (!closed) {
        closed = true;
        for (const peer of peers) {
          peer.dispose();
        }
        shared.doc.destroy();
        shared.root.destroy();
        accounts.forEach((user) => user.destroy());
      }
    },
  };
}
