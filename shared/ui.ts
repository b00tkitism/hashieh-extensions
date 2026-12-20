import type { PluginContext, DocHandle } from "@affine-ext/api";
export function button(text: string, run: () => unknown) {
  const el = document.createElement("button");
  el.textContent = text;
  el.style.cssText =
    "display:block;padding:6px 10px;border:1px solid currentColor;border-radius:6px;margin:6px 0";
  el.onclick = () =>
    Promise.resolve()
      .then(run)
      .catch((e) => alert(String(e)));
  return el;
}
export function title(el: HTMLElement, value: string) {
  const h = document.createElement("h4");
  h.textContent = value;
  el.append(h);
}
export function table(el: HTMLElement, rows: Record<string, unknown>[]) {
  el.replaceChildren();
  if (!rows.length) {
    el.textContent = "No results";
    return;
  }
  const t = document.createElement("table");
  const header = t.insertRow();
  const keys = Object.keys(rows[0]);
  for (const key of keys) header.insertCell().textContent = key;
  for (const row of rows) {
    const tr = t.insertRow();
    for (const k of keys) tr.insertCell().textContent = String(row[k] ?? "");
  }
  el.style.overflow = "auto";
  el.append(t);
}
export async function active(ctx: PluginContext): Promise<DocHandle> {
  const ws = ctx.workspaces.current;
  if (!ws?.activeDocId) throw Error("Open a document first");
  return ctx.docs.get(ws, ws.activeDocId);
}
export async function choose(ctx: PluginContext, doc: DocHandle) {
  const blocks = doc.blocks().filter((b) => b.text);
  const options = blocks.map((b) => `${b.text.slice(0, 70)} · ${b.id}`);
  const value = await ctx.ui.quickPick(options);
  return value ? blocks[options.indexOf(value)] : undefined;
}
