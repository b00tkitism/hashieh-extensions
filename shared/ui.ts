import type { PluginContext, DocHandle } from "@hashieh-ext/api";
/** Text for people. String(error) puts the class name first. */
export const errorText = (error: unknown) =>
  (error instanceof Error && error.message) || String(error);
export function button(text: string, run: () => unknown) {
  const el = document.createElement("button");
  el.textContent = text;
  el.style.cssText =
    "display:block;padding:6px 10px;border:1px solid currentColor;border-radius:6px;margin:6px 0";
  el.onclick = () =>
    Promise.resolve()
      .then(run)
      .catch((e) => alert(errorText(e)));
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
  t.style.cssText =
    "width:100%;border-collapse:collapse;font-size:13px;text-align:left";
  const header = t.insertRow();
  const keys = Object.keys(rows[0]);
  for (const key of keys) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = key;
    header.append(th);
  }
  for (const row of rows) {
    const tr = t.insertRow();
    for (const k of keys) tr.insertCell().textContent = String(row[k] ?? "");
  }
  for (const tr of t.rows)
    for (const cell of tr.cells)
      cell.style.cssText =
        "padding:5px 8px;vertical-align:top;border-bottom:1px solid #8884;max-width:36ch;overflow-wrap:anywhere";
  el.style.cssText = "max-height:42vh;overflow:auto";
  el.append(t);
}
export async function active(ctx: PluginContext): Promise<DocHandle> {
  const ws = ctx.workspaces.current;
  if (!ws?.activeDocId) throw Error("Open a document first");
  return ctx.docs.get(ws, ws.activeDocId);
}
export async function choose(
  ctx: PluginContext,
  doc: DocHandle,
  includeEmpty = false,
) {
  const blocks = doc.blocks().filter((b) => includeEmpty || b.text);
  if (!blocks.length) {
    ctx.ui.notify("No matching blocks in this document");
    return;
  }
  const options = blocks.map((b, i) => {
    const name =
      b.text ||
      String(
        b.props?.name || b.props?.caption || b.flavour.replace(/^affine:/, ""),
      );
    return `${name.slice(0, 78)} · Block ${i + 1}`;
  });
  const value = await ctx.ui.quickPick(options);
  return value ? blocks[options.indexOf(value)] : undefined;
}
