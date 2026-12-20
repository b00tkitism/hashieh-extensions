import type { PluginContext, Workspace, Disposable, Change } from "@affine-ext/api";
import { readOnly, schema, tags, type Engine, type Row } from "./database";
import type * as Node from "./node";
type Context = PluginContext<typeof Node>;
function web(ctx: Context): Engine {
  const worker = ctx.createWorker("dist/worker.js");
  const pending = new Map<
    number,
    { resolve: (rows: Row[]) => void; reject: (error: Error) => void }
  >();
  const rejectAll = (message: string) => {
    for (const p of pending.values()) p.reject(Error(message));
    pending.clear();
  };
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.seq);
    pending.delete(data.seq);
    if (data.error) p?.reject(Error(data.error));
    else p?.resolve(data.rows);
  };
  worker.onerror = (e) => rejectAll(e.message);
  ctx.onDispose(() => rejectAll("Index stopped"));
  let seq = 0;
  return (sql, params = []) =>
    new Promise((resolve, reject) => {
      pending.set(++seq, { resolve, reject });
      worker.postMessage({ seq, sql, params, wasm: ctx.assetUrl("assets/wa-sqlite.wasm") });
    });
}
export function activate(ctx: Context) {
  const native = ctx.node;
  const run: Engine = native ? (sql, params = []) => native.call("run", sql, params) : web(ctx);
  const listeners = new Set<(doc: string) => void>();
  const pending = new Map<string, Set<string> | null>();
  let changes: Disposable | undefined;
  let generation = 0,
    queue = run(schema).then(() => {});
  const schedule = (task: () => Promise<void>) => {
    queue = queue.then(task).catch((e) => ctx.log.error("Block index", e));
  };
  function close() {
    generation++;
    changes?.dispose();
    pending.clear();
    schedule(async () => {
      await run("DELETE FROM blocks");
    });
  }
  function open(ws: Workspace) {
    close();
    const token = generation;
    function index(id: string, change?: Change) {
      const dirty = change && [...change.added, ...change.changed, ...change.removed];
      if (pending.has(id)) {
        if (!dirty?.length) pending.set(id, null);
        else for (const key of dirty) pending.get(id)?.add(key);
        return;
      }
      pending.set(id, dirty?.length ? new Set(dirty) : null);
      schedule(async () => {
        if (token !== generation) return;
        const keys = pending.get(id);
        pending.delete(id);
        const exists = ctx.docs.list(ws).includes(id);
        const doc = exists ? await ctx.docs.get(ws, id) : undefined;
        const blocks = doc
          ? keys
            ? Array.from(keys, (key) => doc.block(key)).filter((b) => !!b)
            : doc.blocks()
          : [];
        if (token !== generation) return;
        await run("BEGIN");
        try {
          if (!doc || !keys) await run("DELETE FROM blocks WHERE doc=?", [id]);
          else
            for (const key of keys) await run("DELETE FROM blocks WHERE doc=? AND id=?", [id, key]);
          for (const b of blocks) {
            await run("INSERT INTO blocks VALUES(?,?,?,?,?,?,?)", [
              id,
              b.id,
              b.flavour,
              b.text,
              JSON.stringify(b.props),
              JSON.stringify(b.children),
              JSON.stringify(tags(b.text)),
            ]);
          }
          await run("COMMIT");
        } catch (e) {
          await run("ROLLBACK");
          throw e;
        }
        for (const listener of listeners)
          try {
            listener(id);
          } catch (err) {
            ctx.log.error(err);
          }
      });
    }
    changes = ctx.docs.onDidChange(ws, (e) => index(e.docId, e));
    for (const id of ctx.docs.list(ws)) index(id);
  }
  if (ctx.workspaces.current) open(ctx.workspaces.current);
  ctx.workspaces.onDidOpen(open);
  ctx.workspaces.onDidClose(close);
  ctx.onDispose(() => {
    generation++;
    listeners.clear();
  });
  async function query(sql: string, params: (string | number)[] = []) {
    const token = generation;
    await queue;
    if (token !== generation) throw Error("Workspace changed");
    return run(readOnly(sql), params);
  }
  return {
    query,
    backlinks: (block: string) =>
      query(
        "SELECT * FROM blocks WHERE instr(text,?) OR instr(props,?) OR instr(text,?) OR json_extract(props,'$.expression')=?",
        [`((${block}))`, `"blockId":"${block}"`, `((${block}#`, block],
      ),
    onDidChange(fn: (doc: string) => void) {
      listeners.add(fn);
      return ctx.onDispose(() => listeners.delete(fn));
    },
  };
}
export type BlockIndex = ReturnType<typeof activate>;
