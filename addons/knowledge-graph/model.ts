import type {
  Block,
  DocHandle,
  PluginContext,
  Workspace,
} from "@affine-ext/api";
import { tagMatches } from "../../plugins/block-index/tags";
import { inlineReferences, textRuns } from "../../shared/references";

export type Note = {
  id: string;
  title: string;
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
  const targets = new Set<string>(),
    wiki = new Set<string>(),
    refs = new Set<string>(),
    tags = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === "string" && value && value !== id) targets.add(value);
  };
  const link = (url: string) => {
    try {
      const path = new URL(url, "https://local.invalid").pathname.split("/");
      if (
        path[1] === "workspace" &&
        decodeURIComponent(path[2]) === ws &&
        path[3]
      )
        add(decodeURIComponent(path[3]));
    } catch {
      /* malformed pasted URL */
    }
  };
  for (const { id: key, text, props, flavour, textRuns: snapshot } of blocks ??
    []) {
    if (flavour === "affine:code") continue;
    if (flavour === "affine:page" && !title?.trim()) title = text;
    if (flavour === "ir.abnoos.linked:transclusion") {
      if (props.sourceDoc) add(props.sourceDoc);
      else if (typeof props.expression === "string") refs.add(props.expression);
      continue; // Its fallback text belongs to the source document.
    }
    if (flavour.startsWith("affine:embed-") || flavour === "affine:ref") {
      add(props.pageId ?? props.docId);
    }
    if (typeof props.url === "string") link(props.url);
    for (const m of tagMatches(text)) tags.add(fold(m[1]));
    for (const m of text.matchAll(/\[\[([^\]\n|#]+)(?:[#|][^\]\n]*)?\]\]/gu))
      wiki.add(fold(m[1]));
    for (const m of text.matchAll(/\/workspace\/[^/\s]+\/[\w%-]+/g)) link(m[0]);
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
    tags,
    targets,
    wiki,
    refs,
    blocks: blocks?.map((b) => b.id) ?? [],
    missing: !blocks,
  };
}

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
    if (wanted.size)
      for (const key of n.blocks)
        if (wanted.has(key)) remember(owners, key, n.id);
  }
  const edges: Edge[] = [];
  for (const n of notes) {
    const targets = new Set(n.targets);
    for (const title of n.wiki) targets.add(titles.get(title) ?? "");
    for (const ref of n.refs) targets.add(owners.get(ref) ?? "");
    for (const to of targets) {
      if (!to || to === n.id || !neighbors.has(to)) continue;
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
    if (mode === "local" && n.id !== current && !neighbors.has(current ?? ""))
      return false;
    if (mode === "linked" && !neighbors.size) return false;
    if (mode === "isolated" && neighbors.size) return false;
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
  type Listener = (data: Graph, remaining: number) => void;
  let listener: Listener | undefined,
    scanning = false,
    listChanged = false,
    disposed = false;
  let timer: ReturnType<typeof setTimeout>;
  const active = () => listener && !disposed && !ctx.signal.aborted;
  const schedule = () => {
    if (active() && !scanning) {
      clearTimeout(timer);
      timer = setTimeout(() => void scan().catch(ctx.log.error), 100);
    }
  };
  const events = ctx.docs.onDidChange(ws, (event) => {
    dirty.add(event.docId);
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
  async function scan() {
    if (scanning || !active()) {
      return;
    }
    scanning = true;
    try {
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
        }
      }
      for (const id of ids) {
        const note = notes.get(id);
        if (
          !note ||
          note.title !== (ctx.docs.title(ws, id)?.trim() || "Untitled")
        ) {
          dirty.add(id);
        }
      }
      const publish = () => {
        if (!listChanged && active()) {
          listener?.(connect([...notes.values()]), dirty.size);
        }
      };
      publish();
      let last = performance.now(),
        slice = last;
      while (active() && !listChanged && dirty.size) {
        const batch = [];
        for (const id of dirty) {
          if (!ids.has(id)) {
            continue;
          }
          dirty.delete(id);
          batch.push(id);
          if (batch.length === 4) {
            break;
          }
        }
        if (!batch.length) {
          break;
        }
        await Promise.all(
          batch.map(async (id) => {
            const title = ctx.docs.title(ws, id);
            try {
              const blocks = await ctx.docs.readBlocks(ws, id, undefined, {
                textRuns: true,
              });
              if (disposed || dirty.has(id)) {
                return;
              }
              if (!active()) {
                dirty.add(id);
                return;
              }
              const needsHandle = blocks?.some(
                (b) =>
                  !b.textRuns &&
                  b.text &&
                  "text" in b.props &&
                  b.flavour !== "affine:code",
              );
              const doc = needsHandle ? await ctx.docs.get(ws, id) : undefined;
              if (!disposed && !dirty.has(id)) {
                notes.set(id, summarize(ws.id, id, title, blocks, doc));
              }
            } catch {
              if (!disposed && !dirty.has(id)) {
                notes.set(id, summarize(ws.id, id, title));
              }
            }
          }),
        );
        if (performance.now() - last > 450 && active()) {
          publish();
          last = performance.now();
        }
        if (performance.now() - slice > 10) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          slice = performance.now();
        }
      }
      publish();
    } finally {
      scanning = false;
      if (dirty.size || listChanged) {
        schedule();
      }
    }
  }
  return {
    show(update: Listener) {
      listener = update;
      for (const note of notes.values()) if (note.missing) dirty.add(note.id);
      void scan().catch(ctx.log.error);
      return () => {
        if (listener === update) listener = undefined;
      };
    },
    refresh() {
      for (const id of ctx.docs.list(ws)) dirty.add(id);
      schedule();
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      events.dispose();
      listener = undefined;
      notes.clear();
      dirty.clear();
    },
  };
}
