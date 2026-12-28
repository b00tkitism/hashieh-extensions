import type { LocalChange, LocalCollection, PluginContext } from "@hashieh-ext/api";

/** Which blocks a note has, and by tag or reference which ones match. */
export type Summary = { ids: string[]; matches: Map<string, string[]> };
export type Saved = { summary: Summary; version: string };

// Raise this when the same blocks give another summary.
const format = 2;
const batch = 200;

/**
 * Summaries on this device, so that a later start only reads the notes that
 * changed. Without this the index still works, and reads every note once.
 */
export function savedSummaries(ctx: PluginContext, signal: AbortSignal) {
  const supported = ctx.env.supports("doc-reads");
  let collection: Promise<LocalCollection> | undefined;
  const ignore = (error: unknown) => {
    if (!signal.aborted) {
      ctx.log.warn("Could not use the saved index", error);
    }
  };
  let changes: LocalChange[] = [];
  let writing = Promise.resolve();
  function flush() {
    const work = changes;
    changes = [];
    if (collection && work.length) {
      const target = collection;
      writing = writing
        .then(async () => void (await (await target).commit(work)))
        .catch(ignore);
    }
  }
  function add(change: LocalChange) {
    if (supported && changes.push(change) >= batch) {
      flush();
    }
  }
  return {
    async load(notes: ReadonlySet<string>) {
      const found = new Map<string, Saved>();
      try {
        if (supported) {
          collection = ctx.storage.local.open("summaries");
        }
        const entries = (await (await collection)?.entries()) ?? [];
        for (const { key, value } of entries) {
          const saved = value as {
            format: number;
            version: string;
            ids: string[];
            matches: [string, string[]][];
          };
          if (saved.format === format && notes.has(key)) {
            const { ids, matches, version } = saved;
            found.set(key, {
              version,
              summary: { ids, matches: new Map(matches) },
            });
          } else {
            add({ key, delete: true });
          }
        }
      } catch (error) {
        collection = undefined;
        ignore(error);
      }
      return found;
    },
    put(note: string, { ids, matches }: Summary, version: string) {
      const value = { format, version, ids, matches: [...matches] };
      add({ key: note, value });
    },
    remove(note: string) {
      add({ key: note, delete: true });
    },
    flush,
  };
}
