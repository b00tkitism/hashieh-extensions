import type {
  Block,
  Change,
  Disposable,
  DocHandle,
  PluginContext,
  SearchHit,
  TaskControl,
  Workspace,
} from "@hashieh-ext/api";
import { blockLink } from "../../shared/links";
import { inlineReferences } from "../../shared/references";
import { tagMatches } from "../../shared/tags";
import { isBacklink } from "./backlinks";
import { registerBacklinkTool } from "./ai";
import type { BlockIndex } from "./exports";
import { savedSummaries, type Summary } from "./saved";

type Row = Block & { doc: string };
const transclusion = "ir.abnoos.linked:transclusion";
const backlinkBatch = 64;

// Keep identifiers, never the workspace's text, block trees or properties.
function update(summary: Summary, blocks: Block[], dirty?: Set<string>) {
  const { matches } = summary;
  if (dirty) {
    summary.ids = summary.ids.filter((id) => !dirty.has(id));
    for (const [key, ids] of matches) {
      const kept = ids.filter((id) => !dirty.has(id));
      if (kept.length) {
        matches.set(key, kept);
      } else {
        matches.delete(key);
      }
    }
  }
  for (const { id, text, props, flavour } of blocks) {
    summary.ids.push(id);
    const add = (key: string) => {
      const ids = matches.get(key);
      if (!ids) {
        matches.set(key, [id]);
      } else if (ids.at(-1) !== id) {
        ids.push(id);
      }
    };
    // Such as `#include`.
    if (flavour !== "affine:code" && text.includes("#")) {
      for (const m of tagMatches(text)) {
        add("#" + m[1]);
      }
    }
    if (flavour === transclusion && typeof props.expression === "string") {
      add("@" + props.expression);
      continue; // Its fallback text belongs to the source.
    }
    if (text.includes("((")) {
      for (const ref of inlineReferences(text)) {
        add("@" + ref.id);
      }
    }
    if (typeof props.blockId === "string") {
      add("@" + props.blockId);
    }
  }
}

function workspaceIndex(
  ctx: PluginContext,
  ws: Workspace,
  notify: (id: string) => void,
) {
  const summaries = new Map<string, Summary>();
  // The version of a note that its summary is about, unless it changed since.
  const versions = new Map<string, string>();
  const dirty = new Map<string, Set<string> | undefined>();
  // The recent documents also cover edits that AFFiNE search hasn't indexed yet.
  const recent = new Set<string>();
  const locations = new Map<string, string>();
  const lifetime = new AbortController();
  const saved = savedSummaries(ctx, lifetime.signal);
  let loading: Promise<void> | undefined;
  let started = false,
    closed = false,
    scan: Promise<void> | undefined;
  const check = () => {
    if (closed) {
      throw Error("Workspace changed");
    }
  };
  function remember(id: string, doc: string) {
    if (locations.size >= 512) {
      locations.clear();
    }
    locations.set(id, doc);
  }
  const change = ctx.docs.onDidChange(ws, (event: Change) => {
    const { docId, added, changed, removed } = event;
    recent.delete(docId);
    recent.add(docId);
    if (recent.size > 6) {
      recent.delete(recent.values().next().value!);
    }
    const ids = [...added, ...changed, ...removed];
    if (ids.length) {
      versions.delete(docId);
    }
    if (started) {
      if (!ids.length || !summaries.has(docId)) {
        dirty.set(docId, undefined);
      } else {
        if (!dirty.has(docId)) {
          dirty.set(docId, new Set());
        }
        for (const id of ids) {
          dirty.get(docId)?.add(id);
        }
      }
    }
    for (const id of removed) {
      locations.delete(id);
    }
    for (const id of added) {
      remember(id, docId);
    }
    notify(docId);
  });
  async function read(doc: string, ids?: string[], rich = false) {
    check();
    const blocks = await ctx.docs.readBlocks(
      ws,
      doc,
      ids,
      rich ? { textRuns: true } : undefined,
    );
    check();
    return blocks;
  }
  async function refresh(doc: string) {
    const ids = dirty.get(doc);
    dirty.delete(doc);
    try {
      const blocks = await read(doc, ids && [...ids]);
      if (dirty.has(doc)) {
        // A newer change may touch a different paragraph. Reconcile both.
        dirty.set(doc, undefined);
        return;
      }
      if (!blocks) {
        forget(doc);
        return;
      }
      const old = ids && summaries.get(doc);
      const summary = old || { ids: [], matches: new Map() };
      update(summary, blocks, ids);
      summaries.set(doc, summary);
    } catch (error) {
      check();
      forget(doc);
      ctx.log.warn("Could not read note", doc, error);
    }
  }
  function forget(doc: string) {
    if (versions.delete(doc)) {
      saved.remove(doc);
    }
    summaries.delete(doc);
  }
  async function load() {
    const notes = await saved.load(new Set(ctx.docs.list(ws)));
    check();
    for (const [doc, { summary, version }] of notes) {
      summaries.set(doc, summary);
      versions.set(doc, version);
    }
  }
  async function drain(task: TaskControl) {
    await (loading ??= load());
    // A user may keep typing throughout a scan. Bound the work per request
    // and leave any unstable documents queued for the next query.
    for (let pass = 0; dirty.size && pass < 3; pass++) {
      check();
      const full: string[] = [];
      const partial: string[] = [];
      for (const [doc, ids] of dirty) {
        if (ids) {
          partial.push(doc);
        } else {
          full.push(doc);
        }
      }
      // Full scans stream local snapshots. Retain the targeted path for
      // paragraph edits so typing never causes a full document read.
      if (full.length) {
        const remaining = new Set(full);
        const since: Record<string, string> = {};
        for (const id of full) {
          dirty.delete(id);
          const version = versions.get(id);
          if (version) {
            since[id] = version;
          }
        }
        let complete = false;
        try {
          const snapshots = ctx.docs.scan(ws, {
            ids: full,
            since,
            signal: lifetime.signal,
          });
          for await (const result of snapshots) {
            check();
            const { id, status } = result;
            remaining.delete(id);
            if (status === "changed" || dirty.has(id)) {
              dirty.set(id, undefined);
              continue;
            }
            if (status === "ready") {
              const summary: Summary = { ids: [], matches: new Map() };
              update(summary, result.blocks);
              summaries.set(id, summary);
              if (result.version) {
                versions.set(id, result.version);
                saved.put(id, summary, result.version);
              } else {
                versions.delete(id);
              }
            } else {
              forget(id);
              if (status === "error") {
                ctx.log.warn("Could not read note", id, result.message);
              }
            }
          }
          complete = true;
        } finally {
          // The host omits documents already in Trash when the scan starts,
          // and those that still have the version it was given.
          if (!closed && remaining.size) {
            const live = new Set(ctx.docs.list(ws));
            for (const id of remaining) {
              if (!live.has(id)) {
                dirty.delete(id);
                forget(id);
              } else if (!complete || !since[id]) {
                dirty.set(id, undefined);
              }
            }
          }
        }
      }
      for (let i = 0; i < partial.length; i += 4) {
        await Promise.all(partial.slice(i, i + 4).map(refresh));
        if (task.shouldYield()) {
          await task.yield();
        }
      }
    }
    for (const id of dirty.keys()) {
      forget(id);
      dirty.set(id, undefined);
    }
    saved.flush();
  }
  async function ready() {
    check();
    if (!started) {
      started = true;
      for (const id of ctx.docs.list(ws)) {
        dirty.set(id, undefined);
      }
    }
    if (dirty.size || scan) {
      scan ??= ctx.tasks
        .run("index.scan", (_, task) => drain(task), {
          priority: "user",
          signal: lifetime.signal,
        })
        .finally(() => {
          scan = undefined;
        });
      await scan;
      check();
    }
  }
  async function get(id: string, hint?: string): Promise<Row | undefined> {
    const tried = new Set<string>();
    async function from(doc?: string) {
      if (!doc || tried.has(doc)) {
        return;
      }
      tried.add(doc);
      const block = (await read(doc, [id]))?.[0];
      if (!block) {
        return;
      }
      remember(id, doc);
      return { ...block, doc };
    }
    if (hint) {
      return from(hint);
    }
    const known =
      (await from(locations.get(id))) ??
      (await from(ctx.workspaces.current?.activeDocId));
    if (known) {
      return known;
    }
    await ready();
    for (const [doc, summary] of summaries) {
      if (!summary.ids.includes(id)) {
        continue;
      }
      const row = await from(doc);
      if (row) {
        return row;
      }
    }
  }
  async function search(term: string, exclude?: string) {
    const active = ctx.workspaces.current?.activeDocId;
    if (/[?&]blockIds=/.test(term)) {
      // It names one note. The same block ID in a copy of that note is not it.
      const link = blockLink(ctx.docs, term);
      if (link?.workspace !== ws.id || (link.block === exclude && link.doc === active)) {
        return [];
      }
      const row = await get(link.block, link.doc);
      return row ? [row] : [];
    }
    const ref = term.match(/^\(\(([\w-]+)(?:#[\w-]+)?\)\)$/)?.[1];
    if (ref) {
      const row = ref !== exclude && (await get(ref));
      return row ? [row] : [];
    }
    const lower = term.toLocaleLowerCase();
    const results: Row[] = [];
    const seen = new Set<string>();
    const candidates = async (doc: string) => {
      if (seen.has(doc)) {
        return;
      }
      seen.add(doc);
      for (const b of (await read(doc)) ?? []) {
        if (b.id === exclude && doc === active) {
          continue;
        }
        if (
          b.id !== term &&
          (!b.text || !b.text.toLocaleLowerCase().includes(lower))
        ) {
          continue;
        }
        if (!term && !["affine:paragraph", "affine:list"].includes(b.flavour)) {
          continue;
        }
        results.push({ ...b, doc });
      }
    };
    if (active) {
      await candidates(active);
    }
    if (term && results.length < 7) {
      for (const doc of [...recent].reverse()) {
        await candidates(doc);
        if (results.length >= 7) {
          break;
        }
      }
      if (results.length < 7) {
        const page = await ctx.search.query(ws, term, {
          prefer: "local",
          signal: lifetime.signal,
        });
        // Hosts before SDK feature "search-index" return the list itself.
        const items = page.items ?? (page as unknown as SearchHit[]);
        check();
        for (const { docId } of items) {
          if (seen.size >= 16 || results.length >= 7) {
            break;
          }
          await candidates(docId);
        }
      }
      if (
        !results.length &&
        term !== exclude &&
        (locations.has(term) ||
          [...summaries.values()].some((s) => s.ids.includes(term)))
      ) {
        const row = await get(term);
        if (row) {
          results.push(row);
        }
      }
    }
    results.sort(
      (a, b) =>
        Number(b.id === term) - Number(a.id === term) ||
        Number(b.doc === active) - Number(a.doc === active) ||
        a.text.length - b.text.length,
    );
    for (const row of results.slice(0, 7)) {
      remember(row.id, row.doc);
    }
    return results.slice(0, 7);
  }
  async function backlinks(
    id: string,
    limit: number,
    offset: number,
    target: string,
  ) {
    await ready();
    if (limit <= 0 || !summaries.get(target)?.ids.includes(id)) {
      return [];
    }
    const result: Row[] = [];
    let unique: boolean | undefined;
    const pointsHere = (doc: unknown) => {
      if (doc) {
        return doc === target;
      }
      // An old plain reference has no document hint. Don't attribute it
      // to multiple notes when the target has been duplicated.
      if (unique === undefined) {
        unique = true;
        for (const [other, summary] of summaries) {
          if (other !== target && summary.ids.includes(id)) {
            unique = false;
            break;
          }
        }
      }
      return unique;
    };
    for (const [doc, summary] of summaries) {
      const ids = summary.matches.get("@" + id);
      if (!ids) {
        continue;
      }
      let handle: DocHandle | undefined;
      for (let start = 0; start < ids.length; start += backlinkBatch) {
        const batch = ids.slice(start, start + backlinkBatch);
        const blocks = await read(doc, batch, true);
        if (!blocks) {
          break;
        }
        // Earlier 1.2 hosts flatten Y.Text marks. Only request a handle
        // for candidate notes that actually need them.
        if (
          !handle &&
          blocks.some(
            (b) =>
              !b.textRuns &&
              b.flavour !== transclusion &&
              "text" in b.props &&
              b.text.includes("(("),
          )
        ) {
          try {
            handle = await ctx.docs.get(ws, doc);
          } catch (error) {
            check();
            ctx.log.warn("Could not read backlink marks", doc, error);
            break;
          }
          check();
        }
        for (const block of blocks) {
          if (!isBacklink(block, id, pointsHere, handle)) {
            continue;
          }
          if (offset > 0) {
            offset--;
            continue;
          }
          result.push({ ...block, doc });
          if (result.length >= limit) {
            return result;
          }
        }
      }
    }
    return result;
  }
  async function matches(key: string, limit: number, offset = 0) {
    await ready();
    const result: Row[] = [];
    for (const [doc, summary] of summaries) {
      const ids = summary.matches.get(key);
      if (!ids) {
        continue;
      }
      if (offset >= ids.length) {
        offset -= ids.length;
        continue;
      }
      const blocks = await read(
        doc,
        ids.slice(offset, offset + limit - result.length),
      );
      offset = 0;
      for (const block of blocks ?? []) {
        remember(block.id, doc);
        result.push({ ...block, doc });
      }
      if (result.length >= limit) {
        break;
      }
    }
    return result;
  }
  async function tags() {
    await ready();
    const counts = new Map<string, number>();
    for (const { matches } of summaries.values()) {
      for (const [key, ids] of matches) {
        if (key.startsWith("#")) {
          counts.set(key, (counts.get(key) ?? 0) + ids.length);
        }
      }
    }
    return [...counts]
      .map(([key, blocks]) => ({ tag: key.slice(1), blocks }))
      .sort((a, b) => b.blocks - a.blocks || a.tag.localeCompare(b.tag));
  }
  return {
    get,
    read,
    search,
    tags,
    matches,
    backlinks,
    close() {
      closed = true;
      lifetime.abort(Error("Workspace changed"));
      change.dispose();
      dirty.clear();
      summaries.clear();
      versions.clear();
      locations.clear();
      recent.clear();
    },
  };
}

export function activate(ctx: PluginContext): BlockIndex {
  registerBacklinkTool(ctx);
  const listeners = new Set<(doc: string) => void>();
  let current: ReturnType<typeof workspaceIndex> | undefined;
  function open(ws: Workspace) {
    current?.close();
    current = workspaceIndex(ctx, ws, (doc) => {
      for (const listener of listeners) {
        try {
          listener(doc);
        } catch (e) {
          ctx.log.error(e);
        }
      }
    });
  }
  function close() {
    current?.close();
    current = undefined;
  }
  function index() {
    if (!current) {
      throw Error("Open a workspace first");
    }
    return current;
  }
  if (ctx.workspaces.current) {
    open(ctx.workspaces.current);
  }
  ctx.workspaces.onDidOpen(open);
  ctx.workspaces.onDidClose(close);
  ctx.onDispose(() => {
    close();
    listeners.clear();
  });
  return {
    get: (id: string, doc?: string) => index().get(id, doc),
    blocks: (doc: string) => index().read(doc),
    search: (term: string, exclude?: string) => index().search(term, exclude),
    tags: () => index().tags(),
    tagged: (tag: string, limit = 50, offset = 0) =>
      index().matches("#" + tag, limit, offset),
    backlinks: (id: string, limit = 50, offset = 0, doc?: string) =>
      doc
        ? index().backlinks(id, limit, offset, doc)
        : index().matches("@" + id, limit, offset),
    onDidChange(fn: (doc: string) => void): Disposable {
      listeners.add(fn);
      return ctx.onDispose(() => listeners.delete(fn));
    },
  };
}
export type { BlockIndex };
