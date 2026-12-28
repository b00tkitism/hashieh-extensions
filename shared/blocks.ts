import type { Block, DocHandle, Json, PluginContext } from "@hashieh-ext/api";
import { choose } from "./ui";

export type Target = {
  workspace: string;
  doc: string;
  id: string;
  selected: string;
  offset: number;
};
export function target(
  ctx: Pick<PluginContext, "workspaces" | "selection">,
  arg?: Json,
): Target | undefined {
  if (arg == null) return ctx.selection.get();
  const value = arg as Target;
  const ws = ctx.workspaces.current;
  if (
    !ws ||
    value.workspace !== ws.id ||
    value.doc !== ws.activeDocId ||
    typeof value.id !== "string"
  )
    throw Error("Document changed");
  return value;
}
export async function source(
  ctx: PluginContext,
  doc: DocHandle,
  at?: Target,
  any = false,
) {
  if (!at) return choose(ctx, doc, any);
  if (at.doc !== doc.id || ctx.workspaces.current?.id !== at.workspace)
    throw Error("Document changed");
  const block = doc.block(at.id);
  if (!block) throw Error("Source block removed");
  return block;
}
export function label(block: Block) {
  return (
    block.text ||
    String(
      block.props.caption ||
        block.props.name ||
        block.flavour.replace(/^affine:/, ""),
    )
  );
}
export function locate(ctx: PluginContext, doc: string, id: string) {
  const ws = ctx.workspaces.current;
  if (!ws || !ctx.docs.list(ws).includes(doc))
    return ctx.ui.notify("Document no longer available");
  ctx.docs.open(ws, doc, id);
}
