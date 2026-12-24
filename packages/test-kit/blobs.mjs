// The files of one editor and of the server, behind the engine that the host
// and the store call. Uploads and downloads follow the editor's connection.
import { failure, quotaError } from "./faults.mjs";

const still = {
  needUpload: false,
  needDownload: false,
  uploading: false,
  downloading: false,
  overSize: false,
};

export function createBlobs(device) {
  const local = new Map();
  const watchers = new Map();
  const uploaded = new Set();
  const failed = new Map();
  const { server } = device;

  const stateOf = (key) => {
    const has = local.has(key);
    const there = uploaded.has(key);
    return {
      ...still,
      needUpload: has && !there,
      needDownload: !has && server.blobs.has(key),
      confirmed: there,
      ...(failed.has(key) ? { errorMessage: failed.get(key) } : {}),
    };
  };
  const changed = (key) => {
    for (const fn of watchers.get(key) ?? []) fn(stateOf(key));
  };

  function send(key) {
    const blob = local.get(key);
    if (!blob) throw new Error(`Blob ${key} not found`);
    if (!device.online) throw new TypeError("Failed to fetch");
    const refusal = device.faults.upload ?? device.refused.server;
    if (refusal) {
      const message =
        refusal === "quota"
          ? "Storage is over capacity"
          : `Test failure: ${refusal}`;
      failed.set(key, message);
      changed(key);
      throw new Error(message);
    }
    failed.delete(key);
    server.blobs.set(key, blob);
    uploaded.add(key);
    changed(key);
  }

  const engine = {
    storage: {
      async list() {
        return [...local].map(([key, { data, mime }]) => ({
          key,
          size: data.length,
          mime,
        }));
      },
    },
    async get(key) {
      if (device.faults.read) throw failure(device.faults.read);
      let blob = local.get(key);
      if (!blob && device.online && !device.faults.download) {
        blob = server.blobs.get(key);
        if (blob) {
          local.set(key, blob);
          uploaded.add(key);
          changed(key);
        }
      }
      return blob && { key, data: new Uint8Array(blob.data), mime: blob.mime };
    },
    async set({ key, data, mime }) {
      if (device.faults.write) throw failure(device.faults.write);
      const known = local.get(key)?.data.length ?? 0;
      if (!device.fits(data.length - known)) throw quotaError();
      local.set(key, { data: new Uint8Array(data), mime });
      changed(key);
      // As in the app, saving does not wait for the upload.
      queueMicrotask(() => {
        if (device.closed || !local.has(key) || uploaded.has(key)) return;
        try {
          send(key);
        } catch {
          // The state of the file says why. It stays until a retry or sync.
        }
      });
    },
    async upload(key, force) {
      if (!force && uploaded.has(key)) return true;
      send(key);
      return true;
    },
    blobState$(key) {
      return {
        subscribe(next) {
          const fn =
            typeof next === "function" ? next : (state) => next.next?.(state);
          const set = watchers.get(key) ?? new Set();
          watchers.set(key, set.add(fn));
          fn(stateOf(key));
          return { unsubscribe: () => set.delete(fn) };
        },
      };
    },
  };

  return {
    engine,
    /** The app's collection of notes reads and writes files through this. */
    source: {
      name: "test",
      readonly: false,
      async get(key) {
        const found = await engine.get(key);
        return found ? new Blob([found.data], { type: found.mime }) : null;
      },
      async set(key, blob) {
        await engine.set({
          key,
          data: new Uint8Array(await blob.arrayBuffer()),
          mime: blob.type,
        });
        return key;
      },
      async delete() {},
      async list() {
        return [...local.keys()];
      },
      blobState$: (key) => engine.blobState$(key),
      upload: (key) => engine.upload(key),
    },
    get size() {
      let size = 0;
      for (const { data } of local.values()) size += data.length;
      return size;
    },
    /** What the next sync uploads. */
    sync() {
      for (const key of local.keys()) {
        if (uploaded.has(key)) continue;
        try {
          send(key);
        } catch {
          // Shown in the state of the file.
        }
      }
    },
    clear() {
      const keys = [...local.keys()];
      local.clear();
      uploaded.clear();
      failed.clear();
      keys.forEach(changed);
    },
  };
}
