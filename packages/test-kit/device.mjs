// What one editor keeps on its device, and the engine of the app's workspace
// over it. The host reads closed notes from here exactly as in the app.
import { EventEmitter } from "node:events";
import * as Y from "yjs";

import { createBlobs } from "./blobs.mjs";
import { errorName, failure } from "./faults.mjs";

/** Whether a document holds anything, also updates that wait for others. */
export const hasData = (doc) =>
  doc.store.clients.size > 0 || !!doc.store.pendingStructs;

export function createDevice(server) {
  const events = new EventEmitter();
  const stored = new Map();
  const updated = new Set();
  const synced = new Set();
  const saved = new Set();
  let clock = 0;
  let quota = Infinity;
  let state;

  const device = {
    server,
    root: new Y.Doc(),
    user: new Y.Doc({ guid: "userdata" }),
    stored,
    /** Notes whose content has not reached this device. */
    held: new Set(),
    refused: {},
    faults: {},
    syncFailure: undefined,
    online: true,
    closed: false,
    databaseSize: () => 0,

    /** The stored copy of a note. */
    entry(id) {
      let entry = stored.get(id);
      if (!entry) {
        const doc = new Y.Doc({ guid: id });
        entry = { doc, time: undefined };
        stored.set(id, entry);
        doc.on("update", (_update, origin) => {
          entry.time = new Date(++clock);
          const from = origin === server ? "sync:server" : "device";
          for (const fn of updated) fn({ docId: id }, from);
          // A note can outgrow the disk while it is edited.
          if (!device.fits(0)) report();
        });
      }
      return entry;
    },

    /** Keep a loaded note and its stored copy the same. */
    connect(spaceDoc) {
      const entry = device.entry(spaceDoc.guid);
      Y.applyUpdate(spaceDoc, Y.encodeStateAsUpdate(entry.doc), entry);
      // What the note had before it was connected.
      if (hasData(spaceDoc)) {
        Y.applyUpdate(entry.doc, Y.encodeStateAsUpdate(spaceDoc), spaceDoc);
      }
      const up = (update, origin) => {
        if (origin !== entry) Y.applyUpdate(entry.doc, update, spaceDoc);
      };
      const down = (update, origin) => {
        if (origin !== spaceDoc) Y.applyUpdate(spaceDoc, update, entry);
      };
      spaceDoc.on("update", up);
      entry.doc.on("update", down);
      spaceDoc.on("destroy", () => {
        spaceDoc.off("update", up);
        entry.doc.off("update", down);
      });
    },

    documentSize() {
      let size = 0;
      for (const { doc } of stored.values())
        size += Y.encodeStateAsUpdate(doc).length;
      return size;
    },
    used() {
      return device.documentSize() + device.blobs.size + device.databaseSize();
    },
    fits(extra) {
      return quota === Infinity || device.used() + extra <= quota;
    },
    setQuota(bytes) {
      quota = bytes ?? Infinity;
      report();
    },

    /** What `watchDelivery` and the sync state of every note show. */
    report({ done = false } = {}) {
      report({ done });
    },
    /** Resolve the barriers of this editor: what it wrote is on the server. */
    acknowledge() {
      for (const finish of synced) finish();
      report({ done: true });
    },
    /** This device can save again. */
    resume() {
      for (const finish of saved) finish();
    },

    /**
     * The browser deletes what it stored for the site. What the account keeps
     * on the server, `user`, is loaded again.
     */
    evict(user) {
      for (const { doc } of stored.values()) doc.destroy();
      stored.clear();
      device.blobs.clear();
      device.user.destroy();
      device.user = new Y.Doc({ guid: "userdata" });
      Y.applyUpdate(device.user, Y.encodeStateAsUpdate(user), server);
    },

    dispose() {
      device.closed = true;
      for (const { doc } of stored.values()) doc.destroy();
      device.root.destroy();
      device.user.destroy();
    },
  };
  device.blobs = createBlobs(device);

  const localProblem = () => {
    const code = device.faults.write ?? device.refused.local;
    return code ?? (device.fits(0) ? undefined : "quota");
  };

  function report({ done = false } = {}) {
    const { online } = device;
    const local = localProblem();
    const remote = device.refused.server;
    const message = device.syncFailure;
    state = {
      ready: true,
      loaded: true,
      updating: !!local,
      synced: done && online && !local && !remote && !message,
      syncing: online && !done && !remote && !message,
      syncRetrying: !online || !!message,
      syncErrorMessage: online
        ? (message ?? (remote ? `Test failure: ${remote}` : null))
        : "Offline",
      syncErrorName: online && remote ? errorName(remote) : null,
      syncRemoved: false,
      localError: local
        ? { name: errorName(local), message: `Test failure: ${local}` }
        : null,
    };
    events.emit("sync", state);
  }
  report({ done: true });
  device.localProblem = localProblem;

  const wait = (set, signal) =>
    new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      function finish() {
        set.delete(finish);
        signal?.removeEventListener("abort", finish);
        if (signal?.aborted) reject(signal.reason);
        else resolve();
      }
      set.add(finish);
      signal?.addEventListener("abort", finish, { once: true });
    });

  const read = () => {
    if (device.faults.read) throw failure(device.faults.read);
  };

  device.engine = {
    doc: {
      async waitForDocLoaded() {},
      // Notes are listed as soon as this device makes them.
      isCreatingDoc: () => false,
      docState$: () => ({
        subscribe(next) {
          events.on("sync", next);
          next(state);
          return { unsubscribe: () => events.off("sync", next) };
        },
      }),
      localState(id) {
        const entry = stored.get(id);
        return {
          ready:
            !!entry &&
            entry.doc.store.clients.size > 0 &&
            !entry.doc.store.pendingStructs,
          loaded: true,
          updating: !!localProblem(),
        };
      },
      waitForSynced: (_id, signal) => wait(synced, signal),
      async waitForUpdated(_id, signal) {
        if (localProblem()) await wait(saved, signal);
      },
      addPriority: () => () => {},
      storage: {
        async getDoc(id) {
          read();
          const entry = stored.get(id);
          return entry && hasData(entry.doc)
            ? { bin: Y.encodeStateAsUpdate(entry.doc), timestamp: entry.time }
            : null;
        },
        async pushDocUpdate({ docId, bin }, origin) {
          if (localProblem()) throw failure(localProblem());
          const entry = device.entry(docId);
          Y.applyUpdate(entry.doc, bin, origin);
          return { docId, timestamp: entry.time };
        },
        async getDocTimestamp(id) {
          const time = stored.get(id)?.time;
          return time ? { docId: id, timestamp: time } : null;
        },
        async getDocTimestamps() {
          const times = {};
          for (const [id, { time }] of stored) {
            if (time) times[id] = time;
          }
          return times;
        },
        subscribeDocUpdate(fn) {
          updated.add(fn);
          return () => updated.delete(fn);
        },
      },
    },
    blob: device.blobs.engine,
    awareness: { connectAwareness() {} },
  };
  return device;
}
