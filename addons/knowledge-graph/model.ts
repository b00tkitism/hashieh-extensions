import type {
  Block,
  DocHandle,
  PluginContext,
  Reference,
  Workspace,
} from "@hashieh-ext/api";
import { tagMatches } from "../../shared/tags";
import { inlineReferences, textRuns } from "../../shared/references";

export type Note = {
  id: string;
  title: string;
  metadataTitle: string;
  tags: Set<string>;
  targets: Set<string>;
  wiki: Set<string>;
  refs: Set<string>;
  blocks: string[];
  missing: boolean;
};
export type Edge = { from: string; to: string };
export type Graph = {
  notes: Note[];
  edges: Edge[];
  neighbors: Map<string, Set<string>>;
};
const fold = (s: string) => s.normalize("NFC").toLowerCase().trim();

export function summarize(
  ws: string,
  id: string,
  title: string | undefined,
  blocks?: Block[],
  handle?: Pick<DocHandle, "textRuns">,
): Note {
  const metadataTitle = title?.trim() ?? "";
  const targets = new Set<string>(),
    wiki = new Set<string>(),
    refs = new Set<string>(),
    tags = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === "string" && value && value !== id) {
      targets.add(value);
    }
  };
  const link = (url: string) => {
    try {
      const path = new URL(url, "https://local.invalid").pathname.split("/");
      if (
        path[1] === "workspace" &&
        decodeURIComponent(path[2]) === ws &&
        path[3]
      ) {
        add(decodeURIComponent(path[3]));
      }
    } catch {
      /* malformed pasted URL */
    }
  };
  for (const { id: key, text, props, flavour, textRuns: snapshot } of blocks ??
    []) {
    if (flavour === "affine:code") {
      continue;
    }
    if (flavour === "affine:page" && !title?.trim()) {
      title = text;
    }
    if (flavour === "ir.abnoos.linked:transclusion") {
      if (props.sourceDoc) {
        add(props.sourceDoc);
      } else if (typeof props.expression === "string") {
        refs.add(props.expression);
      }
      continue; // Its fallback text belongs to the source document.
    }
    if (flavour.startsWith("affine:embed-") || flavour === "affine:ref") {
      add(props.pageId ?? props.docId);
    }
    if (typeof props.url === "string") {
      link(props.url);
    }
    for (const m of tagMatches(text)) {
      tags.add(fold(m[1]));
    }
    for (const m of text.matchAll(/\[\[([^\]\n|#]+)(?:[#|][^\]\n]*)?\]\]/gu)) {
      wiki.add(fold(m[1]));
    }
    for (const m of text.matchAll(/\/workspace\/[^/\s]+\/[\w%-]+/g)) {
      link(m[0]);
    }
    if (!text) {
      continue;
    }
    const runs =
      snapshot ?? (handle && "text" in props ? textRuns(handle, key) : []);
    for (const { attributes } of runs) {
      const ref = attributes?.reference;
      if (ref && typeof ref === "object" && !Array.isArray(ref)) {
        add(ref.pageId);
      }
      if (typeof attributes?.link === "string") {
        link(attributes.link);
      }
    }
    for (const { id, doc } of inlineReferences(text, runs)) {
      if (doc) {
        add(doc);
      } else {
        refs.add(id);
      }
    }
  }
  return {
    id,
    title: title?.trim() || "Untitled",
    metadataTitle,
    tags,
    targets,
    wiki,
    refs,
    blocks: blocks?.map((b) => b.id) ?? [],
    missing: !blocks,
  };
}

const addLinks = (note: Note, items: Reference[]): Note => ({
  ...note,
  targets: new Set([
    ...note.targets,
    ...items.map(({ targetDocId }) => targetDocId),
  ]),
});

// Resolve by unique title or block ID only. Duplicated documents may share both.
export function connect(notes: Note[]): Graph {
  const neighbors = new Map(notes.map((n) => [n.id, new Set<string>()]));
  const titles = new Map<string, string>(),
    owners = new Map<string, string>();
  const remember = (map: Map<string, string>, key: string, id: string) =>
    map.set(key, map.has(key) ? "" : id);
  const wanted = new Set(notes.flatMap((n) => [...n.refs]));
  for (const n of notes) {
    remember(titles, fold(n.title), n.id);
    if (wanted.size) {
      for (const key of n.blocks) {
        if (wanted.has(key)) {
          remember(owners, key, n.id);
        }
      }
    }
  }
  const edges: Edge[] = [];
  for (const n of notes) {
    const targets = new Set(n.targets);
    for (const title of n.wiki) {
      targets.add(titles.get(title) ?? "");
    }
    for (const ref of n.refs) {
      targets.add(owners.get(ref) ?? "");
    }
    for (const to of targets) {
      if (!to || to === n.id || !neighbors.has(to)) {
        continue;
      }
      edges.push({ from: n.id, to });
      neighbors.get(n.id)!.add(to);
      neighbors.get(to)!.add(n.id);
    }
  }
  return { notes, edges, neighbors };
}

export function filter(
  graph: Graph,
  search: string,
  mode: string,
  current?: string,
) {
  const terms = fold(search).split(/\s+/).filter(Boolean);
  const notes = graph.notes.filter((n) => {
    const neighbors = graph.neighbors.get(n.id)!;
    if (mode === "local" && n.id !== current && !neighbors.has(current ?? "")) {
      return false;
    }
    if (mode === "linked" && !neighbors.size) {
      return false;
    }
    if (mode === "isolated" && neighbors.size) {
      return false;
    }
    return terms.every((q) =>
      q.startsWith("#")
        ? [...n.tags].some((t) => t.includes(q.slice(1)))
        : fold(n.title).includes(q),
    );
  });
  const ids = new Set(notes.map((n) => n.id));
  const edges = graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  return { notes, edges };
}

// The cache lives only for this workspace. Changes while closed enqueue IDs
// without loading documents. Stop scheduling work as soon as the last panel closes.
export function watchGraph(ctx: PluginContext, ws: Workspace) {
  const notes = new Map<string, Note>(),
    dirty = new Set<string>();
  const invalidated = new Set<string>();
  const retries = new Map<string, number>();
  // Links from AFFiNE's index, by note. They show before a note is read, and
  // include table and database cells, whose links a scan does not see.
  let linked: Map<string, Reference[]> | undefined;
  let linkedText: string | undefined;
  let looking: AbortController | undefined;
  type Listener = (data: Graph, remaining: number) => void;
  let listener: Listener | undefined,
    scanning = false,
    listChanged = false,
    disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading: AbortController | undefined;
  const active = () => listener && !disposed && !ctx.signal.aborted;
  const schedule = () => {
    if (active() && !scanning && !timer) {
      timer = setTimeout(() => {
        timer = undefined;
        void scan().catch(ctx.log.error);
      }, 100);
    }
  };
  const events = ctx.docs.onDidChange(ws, (event) => {
    dirty.add(event.docId);
    if (scanning) {
      invalidated.add(event.docId);
    }
    // A whole-document invalidation may be a trash, restore or deletion.
    // Reconcile membership before publishing results from an older batch.
    if (
      !event.added?.length &&
      !event.changed?.length &&
      !event.removed?.length
    ) {
      listChanged = true;
    }
    schedule();
  });
  let indexed: { dispose(): void } | undefined;
  try {
    indexed = ctx.search?.onDidChangeIndex?.(ws, ({ indexing }) => {
      if (!indexing && active()) {
        void lookUp();
      }
    });
  } catch (error) {
    // Without search, the scan alone finds the links.
    ctx.log.warn("Could not follow the search index", error);
  }
  async function lookUp() {
    // Hosts before SDK feature "search-index" only have the scan.
    if (!ctx.docs.references) {
      return;
    }
    looking?.abort();
    const { signal } = (looking = new AbortController());
    const found = new Map<string, Reference[]>();
    try {
      let cursor: string | undefined;
      do {
        const page = await ctx.docs.references(ws, {
          limit: 1000,
          cursor,
          signal,
        });
        for (const item of page.items) {
          const items = found.get(item.docId);
          items ? items.push(item) : found.set(item.docId, [item]);
        }
        ({ cursor } = page);
      } while (cursor);
      signal.throwIfAborted();
      const text = JSON.stringify([...found]);
      if (text !== linkedText) {
        linked = found;
        linkedText = text;
        publish();
      }
    } catch (error) {
      // The scan still finds the links in text and embeds.
      if (!signal.aborted) {
        ctx.log.warn("Could not look up links in the index", error);
      }
    }
  }
  function withLinks() {
    const all = [...notes.values()].map((note) => {
      // What was read is newer than the index, except for cells.
      const cells = linked
        ?.get(note.id)
        ?.filter(({ kind }) => kind === "cell" || note.missing);
      return cells?.length ? addLinks(note, cells) : note;
    });
    for (const id of linked ? dirty : []) {
      if (!notes.has(id)) {
        const note = summarize(ws.id, id, ctx.docs.title(ws, id), []);
        all.push(addLinks(note, linked?.get(id) ?? []));
      }
    }
    return all;
  }
  function publish() {
    if (active() && !reading?.signal.aborted) {
      // A storage update also sends a whole-document invalidation.
      // Reconcile before publishing without abandoning unrelated reads.
      if (listChanged) {
        reconcile();
      }
      listener?.(connect(withLinks()), dirty.size);
    }
  }
  function reconcile() {
    listChanged = false;
    const ids = new Set(ctx.docs.list(ws));
    for (const key of notes.keys()) {
      if (!ids.has(key)) {
        notes.delete(key);
      }
    }
    for (const id of dirty) {
      if (!ids.has(id)) {
        dirty.delete(id);
        retries.delete(id);
      }
    }
    for (const id of ids) {
      const note = notes.get(id);
      // The visible title can come from an affine:page block while the
      // workspace metadata is empty. Compare like sources on invalidation.
      if (
        !note ||
        note.metadataTitle !== (ctx.docs.title(ws, id)?.trim() ?? "")
      ) {
        dirty.add(id);
      }
    }
  }
  function retry(id: string) {
    const count = (retries.get(id) ?? 0) + 1;
    if (count < 3) {
      retries.set(id, count);
      return;
    }
    // Keep unstable documents visible as unavailable until the next
    // invalidation, manual refresh or reopen.
    notes.set(id, summarize(ws.id, id, ctx.docs.title(ws, id)));
    retries.delete(id);
    dirty.delete(id);
  }
  async function scan() {
    if (scanning || !active()) {
      return;
    }
    scanning = true;
    const request = new AbortController();
    reading = request;
    let failed = false;
    invalidated.clear();
    try {
      reconcile();
      publish();
      if (!dirty.size || !active() || request.signal.aborted) {
        return;
      }
      let last = performance.now();
      await ctx.diagnostics.measure("graph.scan", async () => {
        const remaining = new Set(dirty);
        const snapshots = ctx.docs.scan(ws, {
          ids: [...remaining],
          textRuns: true,
          signal: request.signal,
        });
        for await (const result of snapshots) {
          if (!active() || request.signal.aborted) {
            return;
          }
          const { id, status } = result;
          if (!remaining.delete(id) || !dirty.has(id)) {
            continue;
          }
          if (status === "changed" || invalidated.has(id)) {
            retry(id);
          } else {
            const blocks = status === "ready" ? result.blocks : undefined;
            notes.set(id, summarize(ws.id, id, ctx.docs.title(ws, id), blocks));
            retries.delete(id);
            dirty.delete(id);
          }
          if (performance.now() - last > 450) {
            publish();
            last = performance.now();
          }
        }
        if (active() && !request.signal.aborted) {
          for (const id of remaining) {
            if (dirty.has(id)) {
              retry(id);
            }
          }
        }
      });
      publish();
    } catch (error) {
      if (!request.signal.aborted && active()) {
        failed = true;
        throw error;
      }
    } finally {
      reading = undefined;
      scanning = false;
      invalidated.clear();
      if (!failed && (dirty.size || listChanged || request.signal.aborted)) {
        schedule();
      }
    }
  }
  return {
    show(update: Listener) {
      listener = update;
      for (const note of notes.values()) {
        if (note.missing) {
          dirty.add(note.id);
        }
      }
      void scan().catch(ctx.log.error);
      void lookUp();
      return () => {
        if (listener === update) {
          listener = undefined;
          looking?.abort();
          reading?.abort();
          clearTimeout(timer);
          timer = undefined;
        }
      };
    },
    refresh() {
      reading?.abort();
      retries.clear();
      for (const id of ctx.docs.list(ws)) {
        dirty.add(id);
      }
      schedule();
      void lookUp();
    },
    dispose() {
      disposed = true;
      looking?.abort();
      reading?.abort();
      clearTimeout(timer);
      events.dispose();
      indexed?.dispose();
      linked = undefined;
      listener = undefined;
      notes.clear();
      dirty.clear();
      retries.clear();
      invalidated.clear();
    },
  };
}
