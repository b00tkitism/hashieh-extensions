import type { DocHandle, PluginContext } from "@affine-ext/api";
import type { BlockIndex } from "../block-index/renderer";
import { active, button, choose, table, title } from "../../shared/ui";

type Pin = { name: string; sql: string };
const latest = "SELECT doc, id, text FROM blocks LIMIT 10";
const tags = `SELECT tag.value AS tag, count(*) AS blocks
  FROM blocks, json_each(blocks.tags) AS tag GROUP BY tag.value ORDER BY blocks DESC, tag`;

export function activate(ctx: PluginContext) {
  const index = ctx.plugins.exports<BlockIndex>("ir.abnoos.block-index");
  const dashboards = new Set<() => void>();
  const refresh = () => dashboards.forEach((draw) => draw());
  const key = () => {
    const ws = ctx.workspaces.current;
    if (!ws) throw Error("Open a workspace first");
    return `dashboard:${ws.id}`;
  };
  const pins = () => (ctx.storage.device.get(key()) ?? []) as Pin[];
  function save(list: Pin[]) {
    ctx.storage.device.set(key(), list);
    refresh();
  }
  const edit = async (doc: DocHandle, id: string, property?: string) => {
    const name = property ?? (await ctx.ui.input("Property name"))?.trim();
    if (!name) return;
    const ext = doc.ext(id);
    const previous = ext.get(name);
    const value = await ctx.ui.input(
      "Value (JSON)",
      JSON.stringify(previous === undefined ? "" : previous),
    );
    if (value !== null) {
      const parsed = JSON.parse(value);
      doc.transact(() => ext.set(name, parsed));
    }
  };
  const selectProperty = async () => {
    const doc = await active(ctx);
    const block = await choose(ctx, doc, true);
    if (block) await edit(doc, block.id);
  };
  const inspect = async () => {
    const doc = await active(ctx);
    const block = await choose(ctx, doc, true);
    if (!block) return;
    const id = block.id;
    ctx.ui.openPanel("Block properties and backlinks", (el) => {
      const details = document.createElement("div");
      const out = document.createElement("div");
      const ref = document.createElement("code");
      ref.textContent = `((${id}))`;
      el.append(
        ref,
        button("Copy block reference", () => navigator.clipboard.writeText(ref.textContent!)),
        details,
      );
      title(el, "Backlinks");
      el.append(out);
      let revision = 0;
      const draw = async () => {
        const ticket = ++revision;
        if (!doc.block(id)) {
          details.textContent = "Block deleted";
          out.replaceChildren();
          return;
        }
        const ext = doc.ext(id);
        details.replaceChildren(button("Add property", () => edit(doc, id)));
        for (const [name, value] of Object.entries(ext.entries())) {
          const row = document.createElement("div");
          row.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;align-items:center";
          const text = document.createElement("code");
          text.textContent = `${name}: ${JSON.stringify(value)}`;
          row.append(
            text,
            button("Edit", () => edit(doc, id, name)),
            button("Delete", async () => {
              if (await ctx.ui.confirm(`Delete property "${name}"?`))
                doc.transact(() => ext.delete(name));
            }),
          );
          details.append(row);
        }
        const rows = await index.backlinks(id);
        if (ticket === revision)
          table(
            out,
            rows.map(({ doc, id, text }) => ({ doc, id, text })),
          );
      };
      const update = () => void draw().catch(ctx.log.error);
      const change = index.onDidChange(update);
      const close = ctx.workspaces.onDidClose(() => el.closest("dialog")?.close());
      update();
      return {
        dispose() {
          revision++;
          change.dispose();
          close.dispose();
          el.replaceChildren();
        },
      };
    });
  };
  function sqlPanel(initial?: string) {
    ctx.ui.openPanel("Workspace SQL", (el) => {
      const input = document.createElement("textarea");
      const out = document.createElement("div");
      input.setAttribute("aria-label", "SQL query");
      input.style.cssText = "width:min(68ch, 75vw);min-height:7em;font:14px monospace";
      input.value = initial ?? String(ctx.storage.device.get("sql") ?? latest);
      const query = async () => {
        const sql = input.value;
        const rows = await index.query(sql);
        if (input.value !== sql) return;
        table(out, rows);
        ctx.storage.device.set("sql", sql);
      };
      const pin = async () => {
        const workspaceKey = key();
        const sql = input.value;
        await index.query(sql);
        const name = (await ctx.ui.input("Dashboard query name"))?.trim();
        if (!name || workspaceKey !== key()) return;
        const list = pins();
        if (
          list.some((item) => item.name === name) &&
          !(await ctx.ui.confirm(`Replace "${name}"?`))
        )
          return;
        if (workspaceKey !== key()) return;
        save([...pins().filter((item) => item.name !== name), { name, sql }]);
        ctx.ui.notify(`Pinned ${name}`);
      };
      el.append(input, button("Run", query), button("Pin to dashboard", pin), out);
      if (initial) void query().catch(ctx.log.error);
      return { dispose: () => el.replaceChildren() };
    });
  }
  function dashboard(el: HTMLElement) {
    const summary = document.createElement("div");
    const sections = document.createElement("div");
    el.append(
      button("Query blocks", () => sqlPanel()),
      button("Browse tags", () => sqlPanel(tags)),
      summary,
      sections,
    );
    let revision = 0;
    const draw = async () => {
      const ticket = ++revision;
      if (!ctx.workspaces.current) {
        summary.textContent = "Open a workspace";
        sections.replaceChildren();
        return;
      }
      const list = pins();
      const [row] = await index.query(
        "SELECT count(*) AS blocks, count(DISTINCT doc) AS docs FROM blocks",
      );
      if (ticket !== revision) return;
      summary.textContent = `${row.docs} docs · ${row.blocks} blocks`;
      const views = await Promise.all(
        list.map(async ({ name, sql }) => {
          const group = document.createElement("section");
          const out = document.createElement("div");
          title(group, name);
          try {
            table(out, await index.query(sql));
          } catch (error) {
            out.textContent = String(error);
          }
          group.append(
            out,
            button("Open query", () => sqlPanel(sql)),
            button(`Unpin ${name}`, () => save(pins().filter((item) => item.name !== name))),
          );
          return group;
        }),
      );
      if (ticket === revision) sections.replaceChildren(...views);
    };
    const update = () => void draw().catch(ctx.log.error);
    dashboards.add(update);
    const events = [
      index.onDidChange(update),
      ctx.workspaces.onDidOpen(update),
      ctx.workspaces.onDidClose(update),
    ];
    update();
    return {
      dispose() {
        revision++;
        dashboards.delete(update);
        events.forEach((event) => event.dispose());
        el.replaceChildren();
      },
    };
  }
  ctx.commands.register("blocks.properties", selectProperty);
  ctx.commands.register("blocks.inspect", inspect);
  ctx.commands.register("blocks.sql", () => sqlPanel());
  ctx.commands.register("blocks.tags", () => sqlPanel(tags));
  ctx.commands.register("blocks.dashboard", () => ctx.ui.openPanel("Live dashboard", dashboard));
  ctx.ui.slots.register("blocks.dashboard", dashboard);
  ctx.ui.slots.register("blocks.panel", (el) => {
    title(el, "Block properties & backlinks");
    el.append(button("Edit property", selectProperty), button("Inspect block", inspect));
    return { dispose: () => el.replaceChildren() };
  });
}
