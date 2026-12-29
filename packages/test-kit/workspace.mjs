// A server, and editors that each have their own device. The notes are the
// app's own: its note collection, store and block schemas.
import * as Y from "yjs";

import { joinPage, openPage } from "./dom.mjs";
import { createDevice } from "./device.mjs";
import { createEditor } from "./editor.mjs";
import { createHTTP } from "./http.mjs";
import { createSearch } from "./search.mjs";
import { createProfile } from "./plugins.mjs";
import { loadBuild, loadPlatform } from "./runtime.mjs";
import { createView } from "./view.mjs";

const states = new Set(["open", "closed", "missing", "partial"]);
const paragraph = "affine:paragraph";

/** The note specs of createWorkspace, checked and complete. */
function describe({ docs, paragraphs }) {
  const specs = new Map(Object.entries(docs ?? {}));
  if (paragraphs !== undefined || !specs.size) {
    const known = specs.get("doc");
    if (known?.paragraphs && paragraphs) {
      throw new Error("Give the paragraphs of the note 'doc' once");
    }
    specs.set("doc", {
      ...known,
      paragraphs: paragraphs ?? known?.paragraphs ?? { first: "" },
    });
  }
  for (const [id, spec] of specs) {
    if (!id || typeof spec !== "object" || !spec)
      throw new Error("Invalid test note");
    if (spec.state !== undefined && !states.has(spec.state)) {
      throw new Error(`Unknown state of the test note ${id}: ${spec.state}`);
    }
    for (const [key, value] of Object.entries(spec.paragraphs ?? {})) {
      if (
        !key ||
        ["page", "surface", "note"].includes(key) ||
        typeof value !== "string"
      ) {
        throw new Error("Invalid test paragraph");
      }
    }
  }
  return specs;
}

/** Write the notes of the server with the app's own store. */
function writeNotes(platform, specs, server) {
  const { WorkspaceImpl } = platform.workspace;
  const { Text } = platform.shared.modules["@blocksuite/affine/store"];
  const scratch = new WorkspaceImpl({ id: "workspace", rootDoc: new Y.Doc() });
  scratch.meta.initialize();
  const rest = new Map();
  let created = Date.UTC(2026, 0, 1);
  for (const [id, spec] of specs) {
    const doc = scratch.createDoc(id);
    doc.load();
    const store = doc.getStore({ id: "write" });
    store.load();
    const updates = [];
    doc.spaceDoc.on("update", (update) => updates.push(update));
    store.addBlock("affine:page", {
      id: "page",
      title: new Text(spec.title ?? ""),
    });
    store.addBlock("affine:surface", { id: "surface" }, "page");
    store.addBlock("affine:note", { id: "note" }, "page");
    const head = updates.length;
    const add = ({ flavour, id: key, props = {}, children = [] }, parent) => {
      const values = { ...props };
      if (typeof values.text === "string") values.text = new Text(values.text);
      const added = store.addBlock(
        flavour,
        key ? { id: key, ...values } : values,
        parent,
      );
      children.forEach((child) => add(child, added));
    };
    const lines = Object.entries(spec.paragraphs ?? {}).map(([key, text]) => ({
      flavour: paragraph,
      id: key,
      props: { text },
    }));
    const blocks = [...lines, ...(spec.blocks ?? [])];
    // A partial note needs content that can be missing its start.
    if (spec.state === "partial" && !blocks.length)
      blocks.push({ flavour: paragraph });
    blocks.forEach((block) => add(block, "note"));
    if (spec.state === "partial")
      rest.set(id, Y.mergeUpdates(updates.slice(head)));
    scratch.meta.setDocMeta(id, {
      title: spec.title ?? "",
      createDate: created++,
      ...(spec.trashed ? { trash: true, trashDate: created } : {}),
    });
    server.docs.set(id, new Y.Doc({ guid: id }));
    Y.applyUpdate(server.docs.get(id), Y.encodeStateAsUpdate(doc.spaceDoc));
  }
  Y.applyUpdate(server.root, Y.encodeStateAsUpdate(scratch.doc));
  scratch.dispose();
  return rest;
}

const copy = (from, to, origin, copies = 1) => {
  // A repeated packet has exactly the same bytes, including deletions.
  // Recomputing a diff for each copy would just send an empty update.
  const packet = Y.encodeStateAsUpdate(from, Y.encodeStateVector(to));
  for (let i = 0; i < copies; i++) Y.applyUpdate(to, packet, origin);
};

const pages = new WeakMap();
let labs = 0;

/**
 * The shared modules of plugins, as global for as long as a lab needs them.
 * `global` names those of this lab alone, `__AFFINE_EXT__` those of the newest.
 */
function shareModules(modules) {
  const own = `__AFFINE_EXT_${++labs}__`;
  globalThis[own] = { modules };
  let shared = pages.get(globalThis);
  if (!shared) {
    shared = {
      users: [],
      previous: Object.getOwnPropertyDescriptor(globalThis, "__AFFINE_EXT__"),
    };
    pages.set(globalThis, shared);
  }
  const entry = { modules };
  shared.users.push(entry);
  const set = () => {
    const last = shared.users.at(-1);
    globalThis.__AFFINE_EXT__ = { modules: last.modules };
  };
  set();
  function release() {
    const index = shared.users.indexOf(entry);
    if (index < 0) return;
    delete globalThis[own];
    shared.users.splice(index, 1);
    if (shared.users.length) return set();
    pages.delete(globalThis);
    if (shared.previous)
      Object.defineProperty(globalThis, "__AFFINE_EXT__", shared.previous);
    else delete globalThis.__AFFINE_EXT__;
  }
  return { global: `globalThis.${own}`, release };
}

export async function createWorkspace(options = {}) {
  const { checkout, ai, dom = false, canvas = false, worker } = options;
  if (worker !== undefined && worker !== "threads") {
    throw new Error(`Unknown worker option: ${worker}. Use "threads"`);
  }
  const specs = describe(options);
  const build = await loadBuild(checkout);
  const page = dom || canvas ? await openPage(checkout) : undefined;
  // Without a page of its own, the scripts of one that is open already.
  const shared = page ?? (await joinPage());
  let platform;
  let shares;
  const http = options.http ?? createHTTP();
  const search = createSearch();
  const server = {
    root: new Y.Doc(),
    docs: new Map(),
    blobs: new Map(),
    users: new Map(),
  };
  let rest;
  let modules;
  const load = () => {
    platform = loadPlatform(build, shared?.window);
    // Loading it keeps the data of plugins with blocks that are copied,
    // converted or deleted, as the app does.
    void platform.hooks;
    if (shared) {
      // All of it now: what scripts add to a page as they load stays there,
      // and what is added later goes with the workspaces.
      void platform.app;
      void platform.canvas;
      // The app defines the editor's elements too, when it loads.
      if (!shared.window.customElements.get("editor-host"))
        platform.editor.effects();
      for (const dependency of Object.values(platform.deps)) dependency();
    }
    modules = Object.freeze({ ...platform.shared.modules });
  };
  try {
    if (shared) await shared.keep(load);
    else load();
    rest = writeNotes(platform, specs, server);
    shares = shareModules(modules);
  } catch (error) {
    shared?.release();
    throw error;
  }
  const peers = new Set();
  // Keep the implicit IDs short for presence and distinct from every
  // explicit account, even when a display name equals a real test ID.
  const implicitIds = new Map();
  let closed = false;

  // Presence, as the server passes it between the editors that are online.
  const { encodeAwarenessUpdate, applyAwarenessUpdate, removeAwarenessStates } =
    platform.awareness;
  const present = (peer) => [...peer.awareness.values()];
  function relay(from, awareness, clients = [awareness.clientID]) {
    if (!from.online) return;
    for (const to of peers) {
      const other =
        to !== from && to.online && to.awareness.get(awareness.doc.guid);
      if (other)
        applyAwarenessUpdate(
          other,
          encodeAwarenessUpdate(awareness, clients),
          "relay",
        );
    }
  }
  /** Say again what it shows, so that others take it after a gap. */
  const repeat = (awareness) => {
    const state = awareness.getLocalState();
    if (state) awareness.setLocalState({ ...state });
  };
  function join(peer, awareness) {
    const id = awareness.doc.guid;
    peer.awareness.set(id, awareness);
    awareness.on("update", ({ added, updated, removed }, origin) => {
      if (origin === "relay") return;
      relay(
        peer,
        awareness,
        [...added, ...updated, ...removed].filter(
          (c) => c === awareness.clientID,
        ),
      );
    });
    awareness.on("destroy", () => {
      if (peer.awareness.get(id) === awareness) peer.awareness.delete(id);
    });
    awareness.setLocalStateField("user", { id: peer.userId, name: peer.name });
    if (!peer.online) return;
    for (const other of peers) {
      if (other === peer || !other.online) continue;
      const theirs = other.awareness.get(id);
      if (theirs) repeat(theirs);
    }
  }
  function connectivity(peer) {
    for (const awareness of present(peer)) {
      if (peer.online) {
        repeat(awareness);
        for (const other of peers) {
          const theirs =
            other !== peer &&
            other.online &&
            other.awareness.get(awareness.doc.guid);
          if (theirs) repeat(theirs);
        }
        continue;
      }
      const others = [...awareness.getStates().keys()].filter(
        (c) => c !== awareness.clientID,
      );
      removeAwarenessStates(awareness, others, "relay");
      for (const other of peers) {
        const theirs =
          other !== peer && other.awareness.get(awareness.doc.guid);
        if (theirs)
          removeAwarenessStates(theirs, [awareness.clientID], "relay");
      }
    }
  }

  async function sync({ copies = 1 } = {}) {
    if (!Number.isInteger(copies) || copies < 1 || copies > 16)
      throw new RangeError("Give 1 to 16 copies per packet");
    // Allow the host to arm barriers after the local transaction.
    await Promise.resolve();
    if (closed) {
      throw new Error("Test workspace disposed");
    }
    const online = [...peers].filter((peer) => peer.online);
    const accepted = online.filter(
      ({ device }) =>
        !device.localProblem() && !device.refused.server && !device.syncFailure,
    );
    for (const { device, subject } of accepted) {
      copy(device.root, server.root, server, copies);
      copy(device.user, server.users.get(subject), server, copies);
      for (const [id, { doc }] of device.stored) {
        if (!server.docs.has(id)) server.docs.set(id, new Y.Doc({ guid: id }));
        copy(doc, server.docs.get(id), server, copies);
      }
      device.blobs.sync();
    }
    for (const { device, subject } of online) {
      copy(server.root, device.root, server, copies);
      copy(server.users.get(subject), device.user, server, copies);
      for (const [id, doc] of server.docs) {
        if (!device.held.has(id))
          copy(doc, device.entry(id).doc, server, copies);
      }
    }
    for (const { device } of accepted) {
      device.acknowledge();
    }
    // Let plugins hear about it.
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  }

  async function editor(
    name,
    { account, platform: clientPlatform = "web", unsupported = [], reviewChange } = {},
  ) {
    if (closed) throw new Error("Test workspace disposed");
    if (
      account !== undefined &&
      (typeof account !== "string" ||
        !/^[a-zA-Z0-9._-]{1,128}$/.test(account) ||
        account === "local")
    )
      throw new Error("Invalid test account ID");
    if (
      !["web", "mobile", "desktop", "android", "ios"].includes(clientPlatform)
    )
      throw new Error("Unknown test client platform");
    if (
      !Array.isArray(unsupported) ||
      Array.from(unsupported).some(
        (feature) => typeof feature !== "string" || !feature.trim(),
      )
    )
      throw new Error("Invalid unsupported feature names");
    if (reviewChange !== undefined && typeof reviewChange !== "function")
      throw new Error("reviewChange must be a function");
    // Same-name editors continue to share private data by default. Explicit
    // account IDs occupy a separate namespace, independent of display names.
    const subject = JSON.stringify(
      account === undefined ? ["name", name] : ["account", account],
    );
    if (!server.users.has(subject))
      server.users.set(subject, new Y.Doc({ guid: "userdata" }));
    if (account === undefined && !implicitIds.has(name))
      implicitIds.set(name, "implicit:" + implicitIds.size);
    const device = createDevice(server);
    const body = page?.window.document.createElement("div");
    if (body) page.window.document.body.append(body);
    const peer = {
      name,
      device,
      page,
      // The page whose elements its plugins define, its own or a shared one.
      scripts: shared,
      body,
      modules,
      shared: shares.global,
      version: build.info.affine,
      ai: options.ai,
      http,
      search: search.host,
      worker,
      account: account ?? (ai ? "test-account" : "local"),
      subject,
      userId: account ?? implicitIds.get(name),
      clientPlatform,
      unsupported: new Set(unsupported),
      reviewChange,
      onlineListeners: new Set(),
      awareness: new Map(),
      get online() {
        return device.online;
      },
      closed: false,
      check() {
        if (closed || peer.closed) {
          throw new Error("Test editor disposed");
        }
      },
    };
    let client;
    let view;
    try {
      view = createView({
        platform,
        peer,
        specs,
        canvas,
        join: (a) => join(peer, a),
      });
      // The note list arrives once the app's collection is there to see it.
      copy(server.root, device.root, server);
      copy(server.users.get(subject), device.user, server);
      for (const [id, doc] of server.docs) {
        const state = specs.get(id)?.state;
        if (state === "missing" || state === "partial") {
          device.held.add(id);
          if (state === "partial") {
            Y.applyUpdate(device.entry(id).doc, rest.get(id), server);
          }
        } else {
          copy(doc, device.entry(id).doc, server);
        }
      }
      client = await createProfile({ build, platform, peer });
    } catch (error) {
      view?.dispose();
      device.dispose();
      body?.remove();
      throw error;
    }
    peer.attach = (runtime, host) => view.attach(runtime, host);
    peer.detach = () => view.detach();
    peer.reopen = () => view.reopen();
    peer.service = (identifier) => view.service(identifier);

    function dispose() {
      if (peer.closed) return;
      peer.closed = true;
      client.close();
      device.online = false;
      connectivity(peer);
      view.dispose();
      peers.delete(peer);
      device.dispose();
      body?.remove();
    }
    peer.dispose = dispose;
    peers.add(peer);
    return createEditor({ peer, client, view, server, connectivity });
  }

  function dispose() {
    if (closed) return;
    closed = true;
    // A copy: each one leaves the set.
    for (const peer of Array.from(peers)) peer.dispose();
    server.root.destroy();
    server.docs.forEach((doc) => doc.destroy());
    server.users.forEach((doc) => doc.destroy());
    implicitIds.clear();
    shares.release();
    shared?.release();
  }

  return {
    editor,
    sync,
    dispose,
    /** The shared modules of plugins, one copy for the host and every plugin. */
    modules,
    /** What `ctx.net.fetch` reaches, from `options.http` or a new one. */
    http,
    /** The answers of `ctx.search`. */
    search: search.fixture,
    /** The AFFiNE version and script hashes of the host under test. */
    host: Object.freeze(structuredClone(build.info)),
    /** As `options.ai`, if given. */
    ai,
  };
}
