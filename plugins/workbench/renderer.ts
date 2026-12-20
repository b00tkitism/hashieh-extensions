import type { DocHandle, Json, PluginContext } from "@affine-ext/api";
import type { BlockIndex } from "../block-index/renderer";
import { active, title } from "../../shared/ui";
import { label, locate, source, target } from "../../shared/blocks";
import { action as button, actionsCSS } from "../../shared/actions";
import { tagMatches } from "../block-index/tags";

export function activate(ctx: PluginContext) {
  ctx.commands.present("blocks.inspect", (_, surface) =>
    surface === "mobile" ? "Block info" : undefined,
  );
  ctx.ui.injectStyle(
    actionsCSS +
      `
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
    return `pinned-tags:${ws.id}`;
  };
  const pins = () => (ctx.storage.device.get(key()) ?? []) as string[];
  function toggle(tag: string) {
    const list = pins();
    ctx.storage.device.set(
      key(),
      list.includes(tag)
        ? list.filter((value) => value !== tag)
        : [...list, tag],
    );
    refresh();
  }
  const writable = (doc: DocHandle, id: string) =>
    !ctx.signal.aborted &&
    ctx.workspaces.current?.activeDocId === doc.id &&
    doc.canWrite &&
    !!doc.block(id);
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
      const original = property ? JSON.stringify(ext.get(property)) : undefined;
      value.value = original ?? "";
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
        const name = property ?? key.value.trim();
        if (!name) return key.focus();
        try {
          if (!writable(doc, id)) {
            error.textContent =
              "This block is unavailable for editing. Copy your draft before closing.";
            return;
          }
          const current = ext.get(name);
          if (!property && current !== undefined) {
            error.textContent =
              "This property already exists. Edit it from the block instead.";
            return;
          }
          if (
            property &&
            (current === undefined || JSON.stringify(current) !== original)
          ) {
            error.textContent =
              "This property changed. Copy your draft and reopen the property.";
            return;
          }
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
        out.textContent = "Looking for backlinks…";
        let revision = 0,
          limit = 50;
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
                  if (!(await ctx.ui.confirm(`Delete property "${name}"?`))) {
                    return;
                  }
                  if (
                    !writable(doc, id) ||
                    JSON.stringify(ext.get(name)) !== JSON.stringify(value)
                  ) {
                    ctx.ui.notify(
                      "This property changed. Check its current value before deleting.",
                    );
                    return;
                  }
                  doc.transact(() => ext.delete(name));
                }),
              );
            details.append(row);
          }
          if (doc.canWrite)
            details.append(
              button("Add property", () => edit(doc, id), "inspect", "hsh-nav"),
            );
          const rows = await index.backlinks(id, limit + 1, 0, doc.id);
          if (ticket !== revision) return;
          out.replaceChildren();
          if (!rows.length) out.textContent = "No links to this block yet.";
          for (const row of rows.slice(0, limit)) {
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
          if (rows.length > limit)
            out.append(
              button("Show more", () => {
                limit += 50;
                update();
              }),
            );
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
      list.textContent = "Finding tags…";
      const back = button("All tags", () => select(""), "back");
      const actions = document.createElement("div");
      actions.className = "hsh-controls";
      let selected = "",
        revision = 0,
        limit = 50;
      const select = (tag: string) => {
        selected = tag;
        limit = 50;
        actions.replaceChildren();
        if (tag) {
          filter.replaceWith(back);
          const label = () =>
            pins().includes(tag) ? "Unpin" : "Pin to dashboard";
          const pin = button(
            label(),
            () => {
              toggle(tag);
              pin.lastChild!.textContent = label();
            },
            "pin",
          );
          actions.append(pin);
          if (ctx.commands.has("linked.collection")) {
            void ctx.docs
              .current()
              .then((doc) => {
                if (!doc?.canWrite || selected !== tag || !el.isConnected)
                  return;
                actions.append(
                  button(
                    "Embed",
                    async () => {
                      if (
                        !doc.canWrite ||
                        ctx.workspaces.current?.activeDocId !== doc.id
                      )
                        return;
                      await ctx.commands.execute(
                        "linked.collection",
                        null,
                        tag,
                      );
                      el.closest("dialog")?.close();
                    },
                    "embed",
                  ),
                );
              })
              .catch(ctx.log.error);
          }
          back.focus();
        } else {
          back.replaceWith(filter);
          filter.focus();
        }
        list.scrollTop = 0;
        refresh();
      };
      const draw = async () => {
        const ticket = ++revision;
        if (selected) {
          const rows = await index.tagged(selected, limit + 1);
          if (ticket !== revision) return;
          list.replaceChildren();
          title(
            list,
            `#${selected} · ${rows.length > limit ? limit + "+" : rows.length} ${rows.length === 1 ? "block" : "blocks"}`,
          );
          for (const row of rows.slice(0, limit)) {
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
          if (rows.length > limit) list.append(more());
          return;
        }
        const rows = await index.tags();
        if (ticket !== revision) return;
        const grid = document.createElement("table");
        grid.setAttribute("aria-label", "Tags and block counts");
        const term = filter.value.trim().replace(/^#/, "").toLocaleLowerCase();
        const matching = rows.filter((r) =>
          r.tag.toLocaleLowerCase().includes(term),
        );
        for (const { tag, blocks } of matching.slice(0, limit)) {
          const name = String(tag);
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
        if (matching.length > limit) list.append(more());
      };
      const more = () =>
        button("Show more", () => {
          limit += 50;
          refresh();
        });
      const refresh = () => void draw().catch(ctx.log.error);
      filter.oninput = () => {
        limit = 50;
        refresh();
      };
      const change = index.onDidChange(refresh);
      const close = ctx.workspaces.onDidClose(() =>
        el.closest("dialog")?.close(),
      );
      el.append(filter, list, actions);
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
  function dashboard(el: HTMLElement) {
    const tools = document.createElement("div");
    tools.className = "hsh-tools";
    const sections = document.createElement("div");
    sections.className = "hsh-sections";
    const browse = (tag?: string) => {
      el.closest("dialog")?.close();
      browseTags(tag);
    };
    tools.append(
      button("Browse tags", () => browse(), "tags", "hsh-nav"),
      sections,
    );
    el.append(tools);
    let revision = 0;
    const draw = async () => {
      const ticket = ++revision;
      const list = pins();
      if (!list.length) {
        sections.className = "ext-empty";
        sections.textContent =
          "Open a tag and pin it here to follow matching blocks.";
        return;
      }
      const views = await Promise.all(
        list.map(async (tag) => {
          const group = document.createElement("section");
          const header = document.createElement("div");
          header.className = "hsh-controls";
          header.append(
            button("#" + tag, () => browse(tag), "tags", "hsh-nav"),
            button("Unpin", () => toggle(tag), "pin"),
          );
          group.append(header);
          const rows = await index.tagged(tag, 4);
          if (!rows.length) group.append("No tagged blocks yet");
          for (const row of rows)
            group.append(
              button(
                row.text.slice(0, 130),
                () => {
                  el.closest("dialog")?.close();
                  locate(ctx, row.doc, row.id);
                },
                "link",
                "hsh-nav",
              ),
            );
          return group;
        }),
      );
      if (ticket !== revision) return;
      sections.className = "hsh-sections";
      sections.replaceChildren(...views);
    };
    const redraw = () => void draw().catch(ctx.log.error);
    dashboards.add(redraw);
    const change = index.onDidChange(redraw);
    const close = ctx.workspaces.onDidClose(() =>
      el.closest("dialog")?.close(),
    );
    redraw();
    return {
      dispose() {
        revision++;
        dashboards.delete(redraw);
        change.dispose();
        close.dispose();
        el.replaceChildren();
      },
    };
  }
  ctx.commands.register("blocks.properties", selectProperty);
  ctx.commands.register("blocks.inspect", inspect);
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
      "tags",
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
