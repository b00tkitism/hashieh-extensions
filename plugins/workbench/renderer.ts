import type { DocHandle, Json, PluginContext } from "@affine-ext/api";
import type { BlockIndex } from "../block-index/renderer";
import { active, table, title } from "../../shared/ui";
import { label, locate, source, target } from "../../shared/blocks";
import { action as button, actionsCSS } from "../../shared/actions";
import { tagMatches } from "../block-index/tags";

type Pin = { name: string; sql: string };
const latest = "SELECT text FROM blocks WHERE text != '' LIMIT 10";
const tags = `SELECT tag.value AS tag, count(*) AS blocks
  FROM blocks, json_each(blocks.tags) AS tag GROUP BY tag.value ORDER BY blocks DESC, tag`;

export function activate(ctx: PluginContext) {
  ctx.commands.present("blocks.inspect", (_, surface) =>
    surface === "mobile" ? "Block info" : undefined,
  );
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
    .hsh-tools .hsh-sections { display:grid; gap:12px; margin-top:8px; min-width:0 }
    .hsh-tools .hsh-sections section { padding:14px; border:1px solid var(--ext-line); border-radius:10px; min-width:0; overflow-wrap:anywhere }
    .hsh-tools .hsh-sections table { width:100% }
    .hsh-tools .hsh-sections section > div { max-height:32dvh; overflow:auto }
    .hsh-tools .hsh-controls .hsh-action { flex:1 }
    .hsh-tools .hsh-muted { margin-top:6px }
    .hsh-output table { width:100% }
    .hsh-examples { display:flex; flex-wrap:wrap; gap:4px; align-items:center; margin-bottom:8px; color:var(--ext-muted); font-size:12px }
    .hsh-examples button.hsh-action { font-size:12px; padding:2px 8px; min-height:28px; background:var(--ext-hover); border:none }
    .hsh-tools section h4 { font-size:14px; font-weight:500; margin:0 0 6px }
    .hsh-tools section button { margin:6px 6px 0 0; font-size:12px }
    .hsh-tools section table { font-size:12px }
    .hsh-block-info { display:grid; gap:12px }
    .hsh-block-info h4 { font-weight:500; font-size:12px; color:var(--ext-muted); margin:4px 0 0 }
    .hsh-block-info .hsh-preview { padding:6px 10px; border-inline-start:2px solid var(--ext-accent); margin:0; max-height:5em; overflow:auto }
    .hsh-block-info .hsh-preview-wrap { display:flex; gap:8px; align-items:center; justify-content:space-between }
    .hsh-block-info button.hsh-copy { padding:6px; flex:none; border:none; color:var(--ext-muted) }
    .hsh-block-info .hsh-backlinks { font-size:13px; color:var(--ext-muted) }
    .hsh-block-info .hsh-backlinks table { width:100% }
    .hsh-block-info .hsh-controls button.hsh-action { padding:2px 6px; border:none; color:var(--ext-muted) }
    .hsh-block-info .hsh-controls button:last-child:hover { color:var(--affine-v2-input-border-error,#c64a4a) }
    .hsh-block-info .hsh-controls { padding:6px 0; border-top:1px solid var(--ext-line) }
    .hsh-block-info .hsh-controls span { flex:1; min-width:90px; overflow-wrap:anywhere }
    .hsh-block-info button.hsh-action { font-size:13px }
    .hsh-tag-list p[role=link] { cursor:pointer; padding-inline:6px; border-radius:6px }
    .hsh-tag-list p[role=link]:is(:focus-visible,:hover) { background:var(--ext-hover) }
    .hsh-properties { display:grid; gap:12px }
    .hsh-properties label { display:grid; gap:4px }
    .hsh-properties .hsh-controls { justify-content:end }
    .hsh-properties [role=alert] { color:var(--affine-v2-input-border-error,#c64a4a) }
    .hsh-properties [role=alert]:empty { display:none }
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
  const edit = (doc: DocHandle, id: string, property?: string) => {
    ctx.ui.openPanel(property ? "Edit property" : "Add property", (el) => {
      const form = document.createElement("form");
      form.className = "hsh-properties";
      const field = (name: string, placeholder: string) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.className = "ext-field";
        input.placeholder = placeholder;
        label.append(name, input);
        form.append(label);
        return input;
      };
      const ext = doc.ext(id);
      const key = field("Property name", "e.g. Priority");
      key.value = property ?? "";
      key.readOnly = !!property;
      key.autofocus = !property;
      const value = field("Value", "Text, a number, true, false or JSON");
      value.autofocus = !!property;
      if (property) value.value = JSON.stringify(ext.get(property));
      const error = document.createElement("span");
      error.setAttribute("role", "alert");
      const save = button(
        "Save property",
        () => form.requestSubmit(),
        undefined,
        "hsh-primary",
      );
      form.append(error, save);
      form.onkeydown = (e) => {
        if (e.key !== "Enter" || e.isComposing) return;
        e.preventDefault();
        if (e.target === key) value.focus();
        else form.requestSubmit();
      };
      form.onsubmit = (e) => {
        e.preventDefault();
        const name = key.value.trim();
        if (!name) return key.focus();
        if (!property && ext.get(name) !== undefined) {
          error.textContent =
            "This property already exists. Edit it from the block instead.";
          return;
        }
        try {
          let data: Json = value.value;
          try {
            data = JSON.parse(value.value);
          } catch {
            if (/^\s*[[{"]/.test(value.value))
              throw Error("Check the JSON or enter plain text.");
          }
          doc.transact(() => ext.set(name, data));
          el.closest("dialog")?.close();
        } catch (e) {
          error.textContent = String(e);
        }
      };
      el.append(form);
      return { dispose: () => el.replaceChildren() };
    });
  };
  const selectProperty = async (arg?: Json) => {
    const at = target(ctx, arg);
    const doc = await active(ctx);
    const block = await source(ctx, doc, at, true);
    if (block) await edit(doc, block.id);
  };
  const inspect = async (arg?: Json) => {
    const at = target(ctx, arg);
    const doc = await active(ctx);
    const block = await source(ctx, doc, at, true);
    if (!block) return;
    const id = block.id;
    ctx.ui.openPanel(
      "Block properties and backlinks",
      (el) => {
        el.classList.add("hsh-block-info");
        const details = document.createElement("div");
        const out = document.createElement("div");
        const ref = document.createElement("p");
        ref.className = "hsh-preview";
        ref.textContent = label(block);
        out.className = "hsh-backlinks";
        const preview = document.createElement("div");
        preview.className = "hsh-preview-wrap";
        const copy = button(
          "",
          async () => {
            await navigator.clipboard.writeText(`((${id}))`);
            ctx.ui.notify("Block reference copied");
          },
          "copy",
          "hsh-copy",
        );
        copy.title = "Copy block reference";
        copy.setAttribute("aria-label", copy.title);
        preview.append(ref, copy);
        el.append(preview);
        title(el, "Properties");
        el.append(details);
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
          ref.textContent = label(doc.block(id)!);
          details.replaceChildren();
          for (const [name, value] of Object.entries(ext.entries())) {
            const row = document.createElement("div");
            row.className = "hsh-controls";
            const text = document.createElement("span");
            text.textContent = `${name}: ${typeof value === "string" ? value : JSON.stringify(value)}`;
            row.append(text);
            if (doc.canWrite)
              row.append(
                button("Edit", () => edit(doc, id, name)),
                button("Delete", async () => {
                  if (await ctx.ui.confirm(`Delete property "${name}"?`))
                    doc.transact(() => ext.delete(name));
                }),
              );
            details.append(row);
          }
          if (doc.canWrite)
            details.append(
              button("Add property", () => edit(doc, id), "inspect", "hsh-nav"),
            );
          const rows = await index.backlinks(id);
          if (ticket !== revision) return;
          out.replaceChildren();
          if (!rows.length) out.textContent = "No links to this block yet.";
          for (const row of rows) {
            const tr =
              out.querySelector("table") ?? document.createElement("table");
            if (!tr.isConnected) out.append(tr);
            const caption =
              row.flavour === "ir.abnoos.linked:transclusion"
                ? "Synced copy"
                : String(row.text || "")
                    .replace(/\(\([\w-]+(?:#[\w-]+)?\)\)/g, "")
                    .trim() || "Block reference";
            tr.insertRow()
              .insertCell()
              .append(
                button(
                  caption,
                  () => {
                    el.closest("dialog")?.close();
                    locate(ctx, String(row.doc), String(row.id));
                  },
                  "link",
                  "hsh-nav",
                ),
              );
          }
        };
        const update = () => void draw().catch(ctx.log.error);
        const change = index.onDidChange(update);
        const close = ctx.workspaces.onDidClose(() =>
          el.closest("dialog")?.close(),
        );
        update();
        return {
          dispose() {
            revision++;
            change.dispose();
            close.dispose();
            el.replaceChildren();
          },
        };
      },
      { blockId: id, width: 400 },
    );
  };
  async function pinQuery(sql: string) {
    const workspaceKey = key();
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
  }
  function browseTags(initial?: Json) {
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
            "SELECT b.doc,b.id,b.text FROM blocks b, json_each(b.tags) t WHERE t.value = ? ORDER BY b.text",
            [selected],
          );
          if (ticket !== revision) return;
          list.replaceChildren();
          title(
            list,
            `#${selected} · ${rows.length} ${rows.length === 1 ? "block" : "blocks"}`,
          );
          for (const row of rows) {
            const text = String(row.text);
            const p = document.createElement("p");
            p.tabIndex = 0;
            p.setAttribute("role", "link");
            p.onclick = () => {
              el.closest("dialog")?.close();
              locate(ctx, String(row.doc), String(row.id));
            };
            p.onkeydown = (e) => {
              if (e.key === "Enter") p.click();
            };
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
          tr.insertCell().append(
            button(name, () => select(name), "tags", "hsh-nav"),
          );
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
      const close = ctx.workspaces.onDidClose(() =>
        el.closest("dialog")?.close(),
      );
      const pin = button("Pin to dashboard", () => pinQuery(tags), "pin");
      el.append(filter, list, pin);
      if (typeof initial === "string" && initial) select(initial);
      else refresh();
      return {
        dispose() {
          revision++;
          change.dispose();
          close.dispose();
        },
      };
    });
  }
  function sqlPanel(initial?: string, arg?: Json, previous?: Json) {
    const at = target(ctx, arg);
    ctx.ui.openPanel(
      "Workspace SQL",
      (el) => {
        const input = document.createElement("textarea");
        const out = document.createElement("div");
        el.classList.add("hsh-query");
        out.className = "hsh-output";
        const controls = document.createElement("div");
        controls.className = "hsh-controls";
        const count = document.createElement("span");
        count.className = "hsh-muted";
        count.setAttribute("aria-live", "polite");
        input.setAttribute("aria-label", "SQL query");
        input.spellcheck = false;
        input.autofocus = true;
        input.value =
          initial ?? String(ctx.storage.device.get("sql") ?? latest);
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
        const examples = document.createElement("div");
        examples.className = "hsh-examples";
        examples.append("Examples");
        for (const [name, sql] of [
          ["Blocks", latest],
          ["Tags", tags],
          [
            "Tasks",
            "SELECT text FROM blocks WHERE flavour = 'affine:list' AND json_extract(props, '$.type') = 'todo' LIMIT 20",
          ],
        ])
          examples.append(
            button(name, () => {
              input.value = sql;
              input.focus();
              return query();
            }),
          );
        if (ctx.commands.has("linked.query"))
          void ctx.docs
            .current()
            .then((doc) => {
              if (
                !doc?.canWrite ||
                !el.isConnected ||
                ctx.workspaces.current?.activeDocId !== doc.id
              )
                return;
              count.before(
                button(
                  typeof previous === "string" ? "Save changes" : "Embed",
                  async () => {
                    await ctx.commands.execute(
                      "linked.query",
                      at ?? null,
                      input.value,
                      previous ?? null,
                    );
                    el.closest("dialog")?.close();
                  },
                  "embed",
                ),
              );
            })
            .catch(ctx.log.error);
        el.append(examples, input, controls, out);
        if (initial) void query().catch(ctx.log.error);
        return { dispose: () => el.replaceChildren() };
      },
      { width: 660 },
    );
  }
  function dashboard(el: HTMLElement) {
    const tools = document.createElement("div");
    tools.className = "hsh-tools";
    const summary = document.createElement("div");
    summary.className = "hsh-muted";
    const sections = document.createElement("div");
    sections.className = "hsh-sections";
    const shortcuts = document.createElement("div");
    shortcuts.className = "hsh-controls";
    shortcuts.append(
      button(
        "Query blocks",
        () => {
          el.closest("dialog")?.close();
          sqlPanel();
        },
        "query",
        "",
      ),
      button(
        "Browse tags",
        () => {
          el.closest("dialog")?.close();
          browseTags();
        },
        "tags",
        "",
      ),
    );
    tools.append(shortcuts, summary, sections);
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
            button(`Unpin ${name}`, () =>
              save(pins().filter((item) => item.name !== name)),
            ),
          );
          return group;
        }),
      );
      if (ticket === revision) {
        sections.replaceChildren(...views);
        if (!views.length) {
          const empty = document.createElement("div");
          empty.className = "ext-empty";
          empty.textContent = "Pin a query or tag to see live results here.";
          sections.append(empty);
        }
      }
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
  ctx.commands.register("blocks.sql", (arg, initial, previous) =>
    sqlPanel(typeof initial === "string" ? initial : undefined, arg, previous),
  );
  ctx.commands.register("blocks.tags", browseTags);
  ctx.commands.register("blocks.dashboard", () =>
    ctx.ui.openPanel("Live dashboard", dashboard, { width: 580 }),
  );
  ctx.ui.slots.register("blocks.dashboard", (el) => {
    const open = button(
      "Dashboard",
      () => {
        el.closest("dialog")?.close();
        return ctx.commands.execute("blocks.dashboard");
      },
      "query",
      "hsh-nav",
    );
    el.append(open);
    return {
      dispose() {
        open.remove();
      },
    };
  });
}
