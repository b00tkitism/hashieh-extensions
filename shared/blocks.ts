import type { Block, DocHandle, Json, PluginContext } from "@affine-ext/api";
import { choose } from "./ui";

// Linked blocks owns the BlockSuite adapter. Other ZIPs can contribute to
// its menu without importing editor classes or requiring one another.
export type Target = {
  workspace: string;
  doc: string;
  id: string;
  selected: string;
  offset: number;
};
export type Tools = {
  cards?: string[];
  inspect?: boolean;
  imageText?: boolean;
  linked?: boolean;
  current?: Target;
  writable?: boolean;
  collapse?: (at: Target) => void;
  locate?: (id: string) => boolean;
};
const request = "hashieh:block-tools-v1";
export const changed = "hashieh:block-tools-changed";
export function tools(): Tools {
  const detail: Tools = {};
  if (typeof document !== "undefined")
    document.dispatchEvent(new CustomEvent(request, { detail }));
  return detail;
}
export function contribute(
  ctx: Pick<PluginContext, "onDispose">,
  provide: (t: Tools) => void,
) {
  const listener = (e: Event) => provide((e as CustomEvent<Tools>).detail);
  document.addEventListener(request, listener);
  ctx.onDispose(() => {
    document.removeEventListener(request, listener);
    document.dispatchEvent(new Event(changed));
  });
  document.dispatchEvent(new Event(changed));
}
export function target(
  ctx: Pick<PluginContext, "workspaces">,
  arg?: Json,
): Target | undefined {
  if (arg == null) return tools().current;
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
  if (ws.activeDocId === doc && tools().locate?.(id)) return;
  const route = `/workspace/${encodeURIComponent(ws.id)}/${encodeURIComponent(doc)}?blockIds=${encodeURIComponent(id)}`;
  if (location.hash.startsWith("#/workspace/")) location.hash = route;
  else location.assign(route);
}
