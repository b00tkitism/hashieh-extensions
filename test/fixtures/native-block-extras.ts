import type {
  Disposable,
  NativeBlockExtra,
  PluginContext,
  Selection,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function blockExtrasFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const sources: Disposable[] = [];
  const received: Selection[] = [];
  const inspect = ctx.plugin.id + ".inspect-extra";
  const update = ctx.plugin.id + ".edit-extra";
  let active: string | undefined;
  let hidden = false;
  let refresh: (() => void) | undefined;
  const stop = () => {
    while (sources.length) sources.pop()?.dispose();
    refresh = undefined;
  };
  return {
    extrasSupported: () =>
      ctx.env.supports("native-block-extras") &&
      ctx.permissions.has("notes.read"),
    async newExtrasPage() {
      stop();
      active = undefined;
      hidden = false;
      received.length = 0;
      const ws = workspace();
      const original = "First 🌱 سپس پایان";
      const other = await ctx.docs.create(ws, {
        title: "Another note",
        blocks: [{ flavour: "affine:paragraph", text: "Outside" }],
      });
      const id = await ctx.docs.create(ws, {
        title: "نشان‌ها",
        blocks: [
          { flavour: "affine:paragraph", text: original },
          { flavour: "affine:list", text: "چای" },
        ],
      });
      const rows = await ctx.docs.readBlocks(ws, id);
      const paragraph = rows?.find((row) => row.text === original)?.id;
      const list = rows?.find((row) => row.text === "چای")?.id;
      if (!paragraph || !list) throw new Error("Missing test blocks");
      return { id, other, original, paragraph, list, source: ctx.plugin.id };
    },
    extrasSelection(doc: string, id: string) {
      ctx.selection.set({
        doc,
        id,
        workspace: workspace().id,
        offset: 1,
        length: 3,
      });
    },
    async showExtras(id: string, paragraph: string, list: string) {
      stop();
      const ws = workspace();
      sources.push(
        ctx.commands.add<[Selection]>({
          id: inspect,
          title: "بازبینی",
          editor: { surfaces: ["more"], selection: "block" },
          run(at: Selection) {
            active = at.id;
            received.push(at);
          },
        }),
        ctx.commands.add<[Selection]>({
          id: update,
          title: "Add check",
          editor: {
            surfaces: ["more"],
            selection: "block",
            write: true,
            flavours: ["affine:paragraph"],
          },
          async run(at: Selection) {
            if (at.doc !== id || at.id !== paragraph || !at.writable)
              throw new Error("Wrong target");
            await ctx.docs.edit(ws, id, (doc) => {
              if (!ctx.selection.isValid([at])) throw new Error("Stale target");
              doc.replaceText(at.id, 0, 0, "✓ ");
            });
            received.push(at);
          },
        }),
      );
      const presenter = ctx.commands.present(inspect, (at, source) => {
        if (source !== "block") return undefined;
        return hidden ? false : { active: at.id === active };
      });
      sources.push(presenter);
      refresh = presenter.refresh;
      const extras: NativeBlockExtra[] = [
        {
          blockId: paragraph,
          badge: "نمونه <strong>",
          before: "Before this paragraph",
          after: "پس از بند",
          actions: [inspect, update],
        },
        {
          blockId: list,
          before: "پیش از فهرست",
          actions: [inspect, update],
        },
      ];
      sources.push(await ctx.ui.registerBlockExtras(ws, id, extras));
    },
    hideExtrasAction() {
      hidden = true;
      refresh?.();
    },
    extrasReceived: () => received,
    extrasRead: (id: string) => ctx.docs.readBlocks(workspace(), id),
    stopExtras: stop,
  };
}
