import type { PluginContext } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  // A page of its own, with an address: Reload, Back and copied links work.
  ctx.ui.views.register("__ID__.notes", (el, props) => {
    const { view, workspaceId } = props;
    const ws = { id: workspaceId };
    let params = props.params;
    const field = el.appendChild(document.createElement("input"));
    field.type = "search";
    field.setAttribute("aria-label", "Filter by title");
    field.value = params.filter ?? "";
    const list = el.appendChild(document.createElement("ul"));
    const draw = () => {
      const filter = (params.filter ?? "").toLowerCase();
      const items = ctx.docs.list(ws).flatMap((id) => {
        const title = ctx.docs.title(ws, id) || "Untitled";
        if (!title.toLowerCase().includes(filter)) return [];
        const item = document.createElement("li");
        const open = item.appendChild(document.createElement("button"));
        open.textContent = title;
        open.onclick = () => ctx.docs.open(ws, id);
        return [item];
      });
      list.replaceChildren(...items);
      view.setTitle(filter ? `Notes: ${filter}` : "");
    };
    field.oninput = () => view.setParams({ filter: field.value });
    const watch = ctx.docs.onDidChange(ws, draw);
    draw();
    return {
      // Only the list changes, so the field keeps the focus and the caret.
      update(next) {
        if (next.workspaceId !== workspaceId) return false;
        params = next.params;
        // Writing the same text again would move the caret.
        const filter = params.filter ?? "";
        if (field.value !== filter) field.value = filter;
        draw();
      },
      dispose() {
        watch.dispose();
        el.replaceChildren();
      },
    };
  });
  ctx.commands.register("__ID__.open", () => ctx.ui.views.open("__ID__.notes"));
}
