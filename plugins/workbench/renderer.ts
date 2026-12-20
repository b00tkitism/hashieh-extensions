import type { DocHandle, PluginContext } from "@affine-ext/api";
import type { BlockIndex } from "../block-index/renderer";
import { active, choose, table, title } from "../../shared/ui";
import { action as button, actionsCSS } from "../../shared/actions";
import { tagMatches } from "../block-index/tags";

type Pin = { name: string; sql: string };
const latest = "SELECT doc, id, text FROM blocks LIMIT 10";
const tags = `SELECT tag.value AS tag, count(*) AS blocks
  FROM blocks, json_each(blocks.tags) AS tag GROUP BY tag.value ORDER BY blocks DESC, tag`;

export function activate(ctx: PluginContext) {
  ctx.ui.injectStyle(
    actionsCSS +
      `
    .hsh-query textarea {
      display:block; font:13px/1.6 var(--affine-font-code-family,monospace);
      width:100%; min-height:100px; padding:12px; resize:vertical; outline:none;
      background:var(--affine-v2-layer-background-codeBlock,#8881); border-radius:8px;
      border:1px solid var(--ext-line);
    }
    .hsh-query textarea:focus { border-color:var(--ext-accent) }
    .hsh-query .hsh-controls { margin-top:12px }
    .hsh-query .hsh-muted { margin-inline-start:auto }
    .hsh-output:not(:empty) { margin-top:16px; border:1px solid var(--ext-line); border-radius:8px; overflow:auto }
    .hsh-output th { background:var(--affine-v2-layer-background-secondary,#8881); font-weight:500; color:var(--ext-muted) }
    .hsh-output tr:last-child td { border-bottom:0 }
    .hsh-output:not(:has(table)) { border:0; color:var(--ext-muted); font-size:13px }
    .hsh-output[role=alert] { color:var(--affine-v2-input-border-error,#c33) }
    .hsh-tag-list { max-height:46dvh; overflow:auto; margin:12px 0 }
    .hsh-tag-list table { width:100%; border-collapse:collapse; text-align:start; font-size:14px }
    .hsh-tag-list tr:not(:last-child) { border-bottom:1px solid var(--ext-line) }
    .hsh-tag-list td { padding:3px 0; overflow-wrap:anywhere }
    .hsh-tag-list td:last-child { text-align:end; color:var(--ext-muted); padding-inline-end:8px; font-size:13px }
    .hsh-tag-list .hsh-nav svg { color:var(--affine-v2-icon-fileIconColors-blue,#1e96eb); width:17px }
    .hsh-tag-list p { padding:10px 0; white-space:pre-wrap }
    .hsh-tag-list p + p { border-top:1px solid var(--ext-line) }
    .hsh-tag-list mark { color:var(--affine-v2-text-highlight-fg-blue,#003c67); background:var(--affine-v2-text-highlight-bg-blue,#daf0ff); border-radius:3px }
    .hsh-tools section { padding:8px; border-top:1px solid var(--affine-v2-layer-insideBorder-border,#8884); overflow-wrap:anywhere }
    .hsh-tools section h4 { font-size:14px; font-weight:500; margin:0 0 6px }
    .hsh-tools section button { margin:6px 6px 0 0; font-size:12px }
    .hsh-tools section table { font-size:12px }
  `,
  );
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
  async function pinQuery(sql: string) {
    const workspaceKey = key();
    await index.query(sql);
    const name = (await ctx.ui.input("Dashboard query name"))?.trim();
    if (!name || workspaceKey !== key()) return;
    const list = pins();
    if (list.some((item) => item.name === name) && !(await ctx.ui.confirm(`Replace "${name}"?`)))
      return;
    if (workspaceKey !== key()) return;
    save([...pins().filter((item) => item.name !== name), { name, sql }]);
    ctx.ui.notify(`Pinned ${name}`);
  }
  function browseTags() {
    ctx.ui.openPanel("Browse tags", (el) => {
      const filter = document.createElement("input");
      filter.className = "ext-field";
      filter.autofocus = true;
      filter.type = "search";
      filter.placeholder = "Find a tag…";
      filter.setAttribute("aria-label", "Find a tag");
      const list = document.createElement("div");
      list.className = "hsh-tag-list";
      const back = button("All tags", () => select(""), "back");
      let selected = "",
        revision = 0;
      const select = (tag: string) => {
        selected = tag;
        if (tag) {
          filter.replaceWith(back);
          pin.remove();
          back.focus();
        } else {
          back.replaceWith(filter);
          el.append(pin);
          filter.focus();
        }
        list.scrollTop = 0;
        refresh();
      };
      const draw = async () => {
        const ticket = ++revision;
        if (selected) {
          const rows = await index.query(
            "SELECT b.text FROM blocks b, json_each(b.tags) t WHERE t.value = ? ORDER BY b.text",
            [selected],
          );
          if (ticket !== revision) return;
          list.replaceChildren();
          title(list, `#${selected} · ${rows.length} ${rows.length === 1 ? "block" : "blocks"}`);
          for (const row of rows) {
            const text = String(row.text);
            const p = document.createElement("p");
            let start = 0;
            for (const match of tagMatches(text)) {
              if (match[1] !== selected) continue;
              const end = match.index + match[0].length;
              const mark = document.createElement("mark");
              mark.textContent = "#" + selected;
              p.append(text.slice(start, end - mark.textContent.length), mark);
              start = end;
            }
            p.append(text.slice(start));
            list.append(p);
          }
          return;
        }
        const rows = await index.query(tags);
        if (ticket !== revision) return;
        const grid = document.createElement("table");
        grid.setAttribute("aria-label", "Tags and block counts");
        const term = filter.value.trim().replace(/^#/, "").toLocaleLowerCase();
        for (const { tag, blocks } of rows) {
          const name = String(tag);
          if (!name.toLocaleLowerCase().includes(term)) continue;
          const tr = grid.insertRow();
          tr.insertCell().append(button(name, () => select(name), "tags", "hsh-nav"));
          tr.insertCell().textContent = String(blocks);
        }
        list.replaceChildren(
          grid.rows.length
            ? grid
            : term
              ? "No matching tags"
              : "Type #research in a paragraph to add your first tag.",
        );
      };
      const refresh = () => void draw().catch(ctx.log.error);
      filter.oninput = refresh;
      const change = index.onDidChange(refresh);
      const close = ctx.workspaces.onDidClose(() => el.closest("dialog")?.close());
      const pin = button("Pin to dashboard", () => pinQuery(tags), "pin");
      el.append(filter, list, pin);
      refresh();
      return {
        dispose() {
          revision++;
          change.dispose();
          close.dispose();
        },
      };
    });
  }
  function sqlPanel(initial?: string) {
    ctx.ui.openPanel("Workspace SQL", (el) => {
      const input = document.createElement("textarea");
      const out = document.createElement("div");
      el.classList.add("hsh-query");
      el.closest("dialog")?.style.setProperty("--panel-width", "660px");
      out.className = "hsh-output";
      const controls = document.createElement("div");
      controls.className = "hsh-controls";
      const count = document.createElement("span");
      count.className = "hsh-muted";
      count.setAttribute("aria-live", "polite");
      input.setAttribute("aria-label", "SQL query");
      input.spellcheck = false;
      input.autofocus = true;
      input.value = initial ?? String(ctx.storage.device.get("sql") ?? latest);
      const query = async () => {
        const sql = input.value;
        try {
          const rows = await index.query(sql);
          if (input.value !== sql) return;
          out.removeAttribute("role");
          table(out, rows);
          count.textContent = `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
          ctx.storage.device.set("sql", sql);
        } catch (error) {
          out.setAttribute("role", "alert");
          out.textContent = String(error);
          count.textContent = "";
        }
      };
      input.onkeydown = (event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          void query();
        }
      };
      controls.append(
        button("Run", query, "run", "hsh-primary"),
        button("Pin to dashboard", () => pinQuery(input.value), "pin"),
        count,
      );
      el.append(input, controls, out);
      if (initial) void query().catch(ctx.log.error);
      return { dispose: () => el.replaceChildren() };
    });
  }
  function dashboard(el: HTMLElement) {
    const tools = document.createElement("div");
    tools.className = "hsh-tools";
    const summary = document.createElement("div");
    summary.className = "hsh-muted";
    const sections = document.createElement("div");
    tools.append(
      button("Query blocks", () => sqlPanel(), "query", "hsh-nav"),
      button("Browse tags", browseTags, "tags", "hsh-nav"),
      summary,
      sections,
    );
    el.append(tools);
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
  ctx.commands.register("blocks.tags", browseTags);
  ctx.commands.register("blocks.dashboard", () => ctx.ui.openPanel("Live dashboard", dashboard));
  ctx.ui.slots.register("blocks.dashboard", dashboard);
  ctx.ui.slots.register("blocks.panel", (el) => {
    title(el, "Block properties & backlinks");
    el.append(button("Edit property", selectProperty), button("Inspect block", inspect));
    return { dispose: () => el.replaceChildren() };
  });
}
