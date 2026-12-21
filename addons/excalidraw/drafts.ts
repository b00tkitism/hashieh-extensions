import type { PluginContext } from "@affine-ext/api";

type Scope = [string, string, string];
export type Draft = {
  id: string;
  name: string;
  updated: number;
  original?: { id: string; caption: string; sourceId: string; heads: string[] };
};

// The host's small device store is account-scoped. Keep the actual scene
// in IndexedDB so large drafts do not exhaust the localStorage quota.
export function draftScope(ctx: PluginContext, docId: string): Scope {
  const workspace = ctx.workspaces.current;
  if (!workspace || workspace.activeDocId !== docId) {
    throw Error("The document is no longer active.");
  }
  const device = ctx.storage.device;
  let account = device.get("draftScope");
  if (typeof account !== "string") {
    account = crypto.randomUUID();
    device.set("draftScope", account);
  }
  return [account, workspace.id, docId];
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ir.abnoos.excalidraw.drafts", 1);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts");
      request.result.createObjectStore("scenes");
    };
    request.onsuccess = () => resolve(request.result);
  });
}

export async function drafts(scope: Scope) {
  const db = await open();
  const key = (id: string) => [...scope, id];
  function run<T>(
    mode: IDBTransactionMode,
    operation: (
      drafts: IDBObjectStore,
      scenes: IDBObjectStore,
    ) => IDBRequest<T>,
  ) {
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(["drafts", "scenes"], mode);
      tx.onabort = () => reject(tx.error ?? Error("Draft write aborted"));
      try {
        const request = operation(
          tx.objectStore("drafts"),
          tx.objectStore("scenes"),
        );
        tx.oncomplete = () => resolve(request.result);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  }
  return {
    list: () =>
      run<Draft[]>("readonly", (items) =>
        items.getAll(IDBKeyRange.bound(scope, [...scope, []])),
      ),
    get: (id: string) =>
      run<string | undefined>("readonly", (_, scenes) => scenes.get(key(id))),
    save: (draft: Draft, scene: string) =>
      run("readwrite", (items, scenes) => {
        scenes.put(scene, key(draft.id));
        return items.put(draft, key(draft.id));
      }),
    remove: (id: string) =>
      run("readwrite", (items, scenes) => {
        scenes.delete(key(id));
        return items.delete(key(id));
      }),
    close: () => db.close(),
  };
}

export type Recovery = { scene: string; draft?: Draft };

// Each open editor owns a unique draft. A resumed draft stays recoverable
// until its successor is committed to disk, saved to the board or discarded.
export function autosave(
  ctx: PluginContext,
  doc: string,
  snapshot: () => { name: string; scene: string },
  report: (message: string) => void,
  original?: Draft["original"],
  resumed?: Draft,
) {
  const id = crypto.randomUUID();
  const store = drafts(draftScope(ctx, doc));
  const failure = () =>
    report("Local draft unavailable. Export your drawing before leaving.");
  void store.catch(failure);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  let previous = resumed?.id;
  let serial = 0;
  function flush() {
    if (finished || !timer) {
      return;
    }
    clearTimeout(timer);
    timer = undefined;
    const sequence = ++serial;
    try {
      const { name, scene } = snapshot();
      const draft = { id, name, original, updated: Date.now() };
      void store
        .then(async (db) => {
          await db.save(draft, scene);
          if (sequence === serial && !finished) {
            report("Draft saved locally");
            if (previous) {
              const old = previous;
              previous = undefined;
              await db.remove(old);
            }
          }
        })
        .catch(failure);
    } catch {
      failure();
    }
  }
  function changed() {
    if (!finished && !timer) {
      timer = setTimeout(flush, 450);
    }
  }
  // The editor stays open after a live autosave. Only subsequent changes
  // need a recovery copy, based on the newly committed preview.
  function saved(next: Draft["original"]) {
    original = next;
    clearTimeout(timer);
    timer = undefined;
    serial++;
    void store.then((db) => db.remove(id)).catch(failure);
  }
  function close(discard = false) {
    if (finished) {
      return;
    }
    if (!discard) {
      flush();
    }
    finished = true;
    clearTimeout(timer);
    // IDB orders overlapping read/write transactions. Delete after queued
    // writes so a late completion cannot resurrect a discarded drawing.
    void store
      .then(async (db) => {
        try {
          if (discard) {
            await Promise.all([db.remove(id), previous && db.remove(previous)]);
          }
        } finally {
          db.close();
        }
      })
      .catch(failure);
  }
  return { changed, flush, saved, close };
}
