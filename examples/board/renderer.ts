// A board of the notes by a "Status" property. It shows how to read and change
// note metadata, keep saved views for everyone, follow changes from anywhere,
// offer only what the user may do, and clean up.
import type { PluginContext, ViewProps } from "@hashieh-ext/api";

export const STATUSES = ["", "To do", "Doing", "Done"];
const VIEW = "org.example.board.board";

export function activate(ctx: PluginContext) {
  ctx.ui.views.register(VIEW, (el, props) => board(ctx, el, props));
  ctx.commands.register("org.example.board.open", () =>
    ctx.ui.views.open(VIEW),
  );
  ctx.commands.register("org.example.board.reset", async () => {
    if (!(await ctx.permissions.request("workspace.write"))) return;
    if (ctx.storage.workspace.canWrite) ctx.storage.workspace.clear();
    else ctx.ui.notify("You cannot change what this workspace keeps");
  });
}

function add<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  text = "",
) {
  const node = parent.appendChild(document.createElement(tag));
  node.textContent = text;
  return node;
}

function board(ctx: PluginContext, el: HTMLElement, props: ViewProps) {
  const { view, workspaceId } = props;
  const ws = { id: workspaceId };
  const { storage } = ctx;
  let filter = props.params.filter ?? "";
  let property: string | undefined;
  let turn = 0;
  // Ask when the user wants to change something, not at startup.
  const mayChange = () => ctx.permissions.request("workspace.write");
  // Allowed by the user, but their role in the workspace says no.
  const readOnly = () =>
    ctx.permissions.has("workspace.write") && !storage.workspace.canWrite;

  const search = add(el, "input");
  search.type = "search";
  search.value = filter;
  search.setAttribute("aria-label", "Filter notes by title");
  search.oninput = () => view.setParams({ filter: search.value });
  const views = add(el, "div");
  views.setAttribute("role", "group");
  views.setAttribute("aria-label", "Saved views");
  const save = ctx.ui.controls.button("Save view", {
    async onClick() {
      const query = filter;
      if ((await mayChange()) && storage.workspace.canWrite) {
        storage.workspace.set(`view:${query || "All"}`, query);
      }
    },
  });
  const setUp = ctx.ui.controls.button("Add a Status property", {
    async onClick() {
      if (!(await mayChange())) return;
      try {
        // The key makes it the same property on every device and every click.
        const id = await ctx.properties.create(ws, {
          name: "Status",
          type: "text",
          key: "status",
        });
        storage.workspace.set("property", id);
        await draw();
      } catch (error) {
        // Only an admin can add the first one. The message says so.
        report(error as Error);
      }
    },
  });
  el.append(save, setUp);
  const message = add(el, "p");
  message.setAttribute("role", "status");

  const columns = add(el, "div");
  columns.style.cssText =
    "display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))";
  const lists = STATUSES.map((status) => {
    const section = add(columns, "section");
    add(section, "h3", status || "No status");
    return add(section, "ul");
  });
  // Cards stay between draws, so the focus stays where it is.
  const cards = new Map<string, ReturnType<typeof card>>();

  function card(id: string) {
    const item = document.createElement("li");
    const open = add(item, "button");
    open.onclick = () => ctx.docs.open(ws, id);
    const status = add(item, "select");
    for (const value of STATUSES) {
      add(status, "option", value || "No status").value = value;
    }
    status.onchange = async () => {
      // Read what the user picked before asking: while the question is open, a
      // change from anywhere draws the board again, with the old value.
      const key = property;
      const value = status.value;
      try {
        if (key && (await mayChange())) {
          const properties = { [key]: value };
          await ctx.docs.updateMeta(ws, id, { properties });
        }
      } catch (error) {
        report(error as Error);
      }
      redraw();
    };
    return { item, open, status };
  }

  async function draw() {
    const current = ++turn;
    const definitions = await ctx.properties.list(ws);
    if (current !== turn || view.signal.aborted) return;
    const saved = storage.workspace.get("property");
    property = definitions.find((item) => item.id === saved)?.id;
    setUp.hidden = !!property;
    setUp.disabled = readOnly();
    message.textContent = property
      ? ""
      : "Add the Status property to move notes between columns.";
    const notes = ctx.docs
      .meta(ws)
      .filter((note) =>
        note.title.toLowerCase().includes(filter.toLowerCase()),
      );
    const shown = new Set<string>();
    for (const note of notes) {
      const found = cards.get(note.id) ?? card(note.id);
      cards.set(note.id, found);
      shown.add(note.id);
      const title = note.title || "Untitled";
      const value = String((property && note.properties[property]) || "");
      const column = Math.max(STATUSES.indexOf(value), 0);
      found.open.textContent = title;
      found.status.setAttribute("aria-label", `Status of ${title}`);
      found.status.disabled = !property || readOnly();
      found.status.value = STATUSES[column];
      if (found.item.parentElement !== lists[column]) {
        const focused = found.item.contains(document.activeElement)
          ? (document.activeElement as HTMLElement)
          : undefined;
        lists[column].append(found.item);
        focused?.focus();
      }
    }
    for (const [id, found] of cards) {
      if (!shown.has(id)) {
        found.item.remove();
        cards.delete(id);
      }
    }
  }

  function drawViews() {
    save.disabled = readOnly();
    const entries = Object.entries(storage.workspace.entries()).filter(
      ([key]) => key.startsWith("view:"),
    );
    views.replaceChildren(
      ...entries.map(([key, value]) =>
        ctx.ui.controls.button(key.slice(5), {
          onClick: () => view.setParams({ filter: String(value) }),
        }),
      ),
    );
  }

  const report = (error: Error) => {
    if (!view.signal.aborted) message.textContent = error.message;
  };
  const redraw = () => void draw().catch(report);
  // Everything that can change what is shown, here or on another device.
  const watches = [
    ctx.docs.onDidChange(ws, redraw),
    ctx.properties.onDidChange(ws, redraw),
    storage.workspace.onDidChange(() => {
      drawViews();
      redraw();
    }),
  ];
  // A role change or a permission taken away in Settings. Older hosts lack it.
  if (ctx.env.supports("storage-writable")) {
    watches.push(
      storage.workspace.onDidChangeWritable(() => {
        drawViews();
        redraw();
      }),
    );
  }
  drawViews();
  redraw();
  return {
    update(next: ViewProps) {
      if (next.workspaceId !== workspaceId) return false;
      filter = next.params.filter ?? "";
      if (search.value !== filter) search.value = filter;
      redraw();
    },
    dispose() {
      turn++;
      watches.forEach((watch) => watch.dispose());
      el.replaceChildren();
    },
  };
}
