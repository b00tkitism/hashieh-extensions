import type { LocalChange, PluginContext } from "@hashieh-ext/api";

type Metadata = {
  id: string;
  name: string;
  updated: number;
  original?: { id: string; caption: string; sourceId: string; heads: string[] };
};
export type Draft = Metadata & { revision: string | null };
export type Recovery = { scene: string; draft?: Draft };

export const drawingName = (name: string) =>
  `${name.trim() || "Whiteboard"}.excalidraw`;

function collection(ctx: PluginContext, doc: string) {
  const workspace = ctx.workspaces.current;
  if (!workspace || workspace.activeDocId !== doc) {
    throw Error("The document is no longer active.");
  }
  return `drafts:${doc}`;
}

// Pre-1.5 drafts have an opaque, account-scoped device key. Never generate
// another key or write new scenes into the previous database. Retire a draft
// only after saving its successor, saving the board or explicit discard.
function legacy(ctx: PluginContext, doc: string) {
  const account = ctx.storage.device.get("draftScope");
  if (typeof account !== "string" || !account) {
    return;
  }
  const prefix = [account, ctx.workspaces.current!.id, doc];
  return async function read(draft?: Draft, remove = false) {
    return new Promise<{ list?: Metadata[]; scene?: string }>(
      (resolve, reject) => {
        const request = indexedDB.open("ir.abnoos.excalidraw.drafts", 1);
        request.onupgradeneeded = () => {
          // The device key may outlive the database.
          request.transaction?.abort();
          resolve({});
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          try {
            const tx = db.transaction(
              ["drafts", "scenes"],
              remove ? "readwrite" : "readonly",
            );
            tx.onabort = () =>
              reject(tx.error ?? Error("Draft changed. Reopen Whiteboards."));
            const items = tx.objectStore("drafts");
            if (!draft) {
              const list = items.getAll(
                IDBKeyRange.bound(prefix, [...prefix, []]),
              );
              tx.oncomplete = () => resolve({ list: list.result });
              return;
            }
            const key = [...prefix, draft.id];
            const item = items.get(key);
            item.onsuccess = () => {
              if (remove && !item.result) {
                return; // A second recovery may have retired this draft.
              }
              if (item.result?.updated !== draft.updated) {
                tx.abort();
              }
            };
            const scenes = tx.objectStore("scenes");
            if (remove) {
              items.delete(key);
              scenes.delete(key);
              tx.oncomplete = () => resolve({});
            } else {
              const scene = scenes.get(key);
              tx.oncomplete = () => resolve({ scene: scene.result });
            }
          } catch (reason) {
            reject(reason);
          } finally {
            db.close();
          }
        };
      },
    );
  };
}

function removeBatch(id: string, expected?: string): LocalChange[] {
  return [
    { key: `meta:${id}`, delete: true, expected },
    { key: `scene:${id}`, delete: true },
  ];
}

export async function drafts(ctx: PluginContext, doc: string) {
  const name = collection(ctx, doc);
  const previous = legacy(ctx, doc);
  const db = await ctx.storage.local.open(name);
  return {
    async list() {
      const result: Draft[] = [];
      const saved = await db.entries({ prefix: "meta:" });
      for (const { key, revision, value } of saved) {
        const item = value as Metadata;
        if (key === `meta:${item?.id}`) {
          result.push({ ...item, revision });
        }
      }
      if (previous) {
        for (const draft of (await previous()).list ?? []) {
          result.push({ ...draft, revision: null });
        }
      }
      return result;
    },
    async get(draft: Draft) {
      if (draft.revision === null) {
        return (await previous?.(draft))?.scene;
      }
      const keys = [`meta:${draft.id}`, `scene:${draft.id}`];
      const items = await db.entries({ keys });
      const [meta, item] = keys.map((key) =>
        items.find((entry) => entry.key === key),
      );
      if (meta?.revision !== draft.revision) {
        throw Error("Draft changed. Reopen Whiteboards.");
      }
      return typeof item?.value === "string" ? item.value : undefined;
    },
    async remove(draft: Draft) {
      if (draft.revision === null) {
        await previous?.(draft, true);
      } else {
        await db.commit(removeBatch(draft.id, draft.revision));
      }
    },
  };
}

// Each editor owns a different pair of keys, even when two windows recover
// the same draft. Never read or serialize the scene on every pointer event.
export function autosave(
  ctx: PluginContext,
  doc: string,
  snapshot: () => { name: string; scene: string },
  report: (message: string) => void,
  original?: Draft["original"],
  resumed?: Draft,
) {
  const id = crypto.randomUUID();
  const name = collection(ctx, doc);
  const workspaceId = ctx.workspaces.current?.id;
  const old = resumed?.revision === null ? legacy(ctx, doc) : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  let pending = false;
  let serial = 0;
  let writing: Promise<void> | undefined;
  let requested = false;
  const failure = () =>
    report("Local draft unavailable. Export your drawing before leaving.");
  function capture(): LocalChange[] | undefined {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) {
      return;
    }
    const data = snapshot();
    const meta: Metadata = {
      id,
      name: data.name,
      updated: Date.now(),
      original,
    };
    pending = false;
    return [
      { key: `meta:${id}`, value: meta },
      { key: `scene:${id}`, value: data.scene },
    ];
  }
  const writer = ctx.storage.local.writer(name, capture);
  let retiring: Promise<void> | undefined;
  async function removeOriginal(draft: Draft) {
    if (draft.revision === null) {
      await old?.(draft, true);
    } else {
      try {
        await writer.commit(removeBatch(draft.id, draft.revision));
      } catch (reason) {
        // Two editors may have recovered the same snapshot. The second
        // deletion is complete if the first already removed the metadata.
        if (finished || ctx.workspaces.current?.id !== workspaceId) {
          throw reason;
        }
        const db = await ctx.storage.local.open(name);
        if (await db.get(`meta:${draft.id}`)) {
          throw reason;
        }
      }
    }
  }
  function retire() {
    if (!resumed) {
      return;
    }
    retiring ??= removeOriginal(resumed)
      .then(() => {
        resumed = undefined;
      })
      .finally(() => {
        retiring = undefined;
      });
    return retiring;
  }
  const cleanupFailure = () =>
    report("An older draft may still appear in Whiteboards.");
  function flush() {
    if (finished || !pending) {
      return;
    }
    // At most one serialized scene waits on storage. New edits stay in the
    // editor until the writer is available; disposal still captures them.
    if (writing) {
      requested = true;
      return;
    }
    const sequence = ++serial;
    try {
      const batch = capture()!;
      writing = writer
        .commit(batch)
        .then(async () => {
          if (sequence !== serial || finished) {
            return;
          }
          try {
            await retire();
          } catch {
            if (sequence === serial && !finished) {
              cleanupFailure();
            }
            return;
          }
          if (sequence === serial && !finished && !pending) {
            report("Draft saved locally");
          }
        })
        .catch(() => {
          if (sequence === serial && !finished) {
            pending = true;
            failure();
          }
        })
        .finally(() => {
          writing = undefined;
          if (requested) {
            requested = false;
            flush();
          }
        });
    } catch {
      pending = true;
      failure();
    }
  }
  function changed() {
    if (!finished && !timer) {
      pending = true;
      timer = setTimeout(flush, 450);
    }
  }
  // Only offer to leave with a recovery draft after the latest snapshot
  // actually reached the device. Do not retry quota failures in a loop.
  async function checkpoint() {
    if (finished) {
      return false;
    }
    changed();
    flush();
    while (writing) {
      await writing;
    }
    return !pending && !finished;
  }
  function saved(next: Draft["original"]) {
    original = next;
    clearTimeout(timer);
    timer = undefined;
    pending = false;
    requested = false;
    serial++;
    void writer.commit(removeBatch(id)).catch(cleanupFailure);
    void retire()?.catch(cleanupFailure);
  }
  function close(discard = false) {
    if (finished) {
      return;
    }
    if (discard) {
      saved(undefined);
    }
    finished = true;
    writer.dispose();
  }
  return { changed, flush, checkpoint, saved, close };
}
