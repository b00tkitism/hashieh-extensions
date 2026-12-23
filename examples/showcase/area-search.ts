import { ensurePlayground, show, wait, workspace, type Area } from "./common";

export const search: Area = {
  id: "search",
  title: "Search",
  demos: [
    {
      id: "search.query",
      title: "Search your notes",
      sentence:
        "A plugin can search titles and text, by words or by meaning, and hears when the index changes.",
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginContext.search",
        "Search.query",
        "Search.semantic",
        "Search.onDidChangeIndex",
      ],
      async run({ ctx, say, keep }) {
        await ensurePlayground(ctx);
        const ws = workspace(ctx);
        keep(ctx.search.onDidChangeIndex(ws, (s) => ctx.log.info(s.indexing)));
        const page = await ctx.search.query(ws, "playground", { limit: 5 });
        say(
          `Found ${page.items.length} match(es) for "playground": ${show(page.items.map((hit) => hit.title))}${page.indexing ? " (still indexing)" : ""}.`,
        );
        const near = await ctx.search.semantic(ws, "a place to try things", {
          limit: 3,
        });
        return `By meaning: ${near.length} match(es).`;
      },
    },
    {
      id: "search.content",
      title: "Make its own content searchable",
      sentence:
        "A plugin can tell search what is inside its blocks, so you can find it.",
      needs: ["workspace.write", "storage"],
      covers: [
        "Search.registerContentProvider",
        "ContentProvider.id",
        "ContentProvider.version",
        "ContentProvider.flavours",
        "ContentProvider.provide",
        "ContentRegistration.invalidate",
      ],
      async run({ ctx, keep }) {
        const id = await ensurePlayground(ctx);
        let asked = 0;
        const registration = keep(
          ctx.search.registerContentProvider({
            id: "showcase",
            version: 1,
            flavours: ["affine:paragraph"],
            provide: () => {
              asked++;
              return "showcase pineapple";
            },
          }),
        );
        registration.invalidate([id]);
        await wait(2500);
        const page = await ctx.search.query(workspace(ctx), "pineapple");
        return `Search asked for text ${asked} time(s); "pineapple" now finds ${page.items.length} note(s).`;
      },
    },
  ],
};
