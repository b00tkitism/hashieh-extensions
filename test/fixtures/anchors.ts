import type {
  AnchorBlock,
  AnchorLookup,
  AnchorOptions,
  AnchorRegion,
  AnchorResolution,
  AnchorTarget,
  AnchorText,
  PersistentAnchors,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

type Place = { id: string; blockId: string; elementId: string; note: string };
type Keys = { text: string; block: string; region: string };
const body = "Launch 🌱 امروز";
const marked = "امروز";

export function anchorsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const anchors: PersistentAnchors = ctx.anchors;
  return {
    anchorsSupported: () =>
      ctx.env.supports("persistent-anchors") &&
      ctx.permissions.has("storage") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newAnchorPage(): Promise<Place> {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "Persistent anchors · نشانه",
        mode: "page",
        blocks: [body, "Next line"].map((text) => ({
          flavour: "affine:paragraph" as const,
          text,
        })),
      });
      let elementId = "",
        note = "",
        blockId = "";
      await ctx.docs.edit(ws, id, (doc) => {
        const holder = doc
          .blocks()
          .find((block) => block.flavour === "affine:note");
        if (!holder || !holder.children[0])
          throw new Error("Missing paragraph");
        note = holder.id;
        blockId = holder.children[0];
        elementId = doc.canvas.insertElement(doc, {
          kind: "shape",
          shape: "rect",
          bounds: [500, 300, 160, 80],
        });
      });
      return { id, note, blockId, elementId };
    },
    async setPageAnchors({ id, blockId, elementId }: Place): Promise<Keys> {
      const ws = workspace();
      const opts: AnchorOptions = {
        id: crypto.randomUUID(),
        expectedText: marked,
        signal: new AbortController().signal,
      };
      const span: AnchorText = {
        kind: "text",
        blockId,
        offset: body.indexOf(marked),
        length: marked.length,
      };
      const block: AnchorBlock = { kind: "block", blockId };
      const region: AnchorRegion = {
        kind: "region",
        elementId,
        bounds: { x: 540, y: 320, w: 80, h: 40 },
      };
      const create = (target: AnchorTarget, options?: AnchorOptions) =>
        anchors.create(ws, id, target, options);
      const text = await create(span, opts);
      if (text !== opts.id) throw new Error("Anchor ID changed");
      return { text, block: await create(block), region: await create(region) };
    },
    async readPageAnchors(id: string, keys: Keys) {
      const ws = workspace();
      const read = async (
        key: string,
        blockId?: string,
      ): Promise<AnchorResolution> => {
        const options: AnchorLookup = {
          signal: new AbortController().signal,
          blockId,
        };
        const result = await anchors.resolve(ws, id, key, options);
        if (result.status === "ambiguous")
          throw new Error("Ambiguous anchors " + result.candidates.length);
        return result;
      };
      const text = await read(keys.text);
      const block = await read(
        keys.block,
        text.status === "deleted" || text.status === "ambiguous"
          ? undefined
          : text.blockId,
      );
      return { text, block, region: await read(keys.region) };
    },
    focusAnchorText(doc: string, id: string, offset: number) {
      ctx.selection.set({
        workspace: workspace().id,
        doc,
        id,
        offset,
        length: 0,
      });
    },
    readAnchorText(doc: string, key: string) {
      return anchors.resolve(workspace(), doc, key);
    },
    async editPageAnchors({ id, blockId, note, elementId }: Place) {
      const ws = workspace();
      await ctx.docs.edit(ws, id, (doc) => {
        doc.replaceText(blockId, 0, 0, "قبل ");
        doc.moveBlock(blockId, note);
        doc.canvas.updateElement(doc, elementId, {
          kind: "shape",
          bounds: [300, 100, 320, 160],
        });
      });
      return ctx.docs.duplicate(ws, id);
    },
    async erasePageAnchors({ id, blockId, elementId }: Place, keys: Keys) {
      const ws = workspace();
      const removed = await anchors.remove(ws, id, keys.block, { blockId });
      await ctx.docs.edit(ws, id, (doc) => {
        doc.replaceText(
          blockId,
          ("قبل " + body).indexOf(marked),
          marked.length,
          "",
        );
        doc.canvas.removeElement(doc, elementId);
      });
      return removed;
    },
  };
}
