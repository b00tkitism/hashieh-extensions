import type {
  Disposable,
  EditorSuggestion,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function editorSuggestionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const sources: Disposable[] = [];
  const asked: string[] = [];
  let cancelled = 0;
  let regexCalls = 0;
  let redirected = false;
  const stop = () => {
    while (sources.length) sources.pop()?.dispose();
  };
  return {
    suggestionsSupported: () =>
      ctx.env.supports("editor-suggestions") &&
      ctx.permissions.has("editor.suggest"),
    async newSuggestionsPage() {
      stop();
      asked.length = 0;
      cancelled = 0;
      regexCalls = 0;
      redirected = false;
      const ws = workspace();
      const target = await ctx.docs.create(ws, {
        title: "سند پیشنهادی",
        blocks: [{ flavour: "affine:paragraph", text: "Target text" }],
      });
      const names = ["First", "Next", "Website", "Stop", "Link"];
      const id = await ctx.docs.create(ws, {
        title: "پیشنهادها",
        blocks: names.map((text) => ({ flavour: "affine:paragraph", text })),
      });
      const rows = await ctx.docs.readBlocks(ws, id);
      const blocks = names.map((name) => {
        const row = rows?.find(
          (item) => item.text === name && item.flavour === "affine:paragraph",
        );
        if (!row) throw new Error("Missing picker paragraph");
        return row.id;
      });
      sources.push(
        ctx.editor.registerSuggestionGroup({
          id: "words",
          picker: "mention",
          label: "عبارت‌ها",
          async provide(
            query,
            { surface, signal },
          ): Promise<EditorSuggestion[]> {
            asked.push(surface + ":words:" + query);
            if (query === "slow") {
              await new Promise<void>((resolve) =>
                signal.addEventListener(
                  "abort",
                  () => {
                    cancelled++;
                    resolve();
                  },
                  { once: true },
                ),
              );
              return [{ kind: "text", text: "Late response" }];
            }
            return query === "slowx" || query === "stop"
              ? [{ kind: "text", text: "نمونه <strong>" }]
              : [];
          },
        }),
      );
      sources.push(
        ctx.editor.registerSuggestionGroup({
          id: "links",
          picker: "link",
          label: "پیشنهاد پیوند",
          provide(query, { surface, signal }): EditorSuggestion[] {
            asked.push(surface + ":links:" + query);
            if (query === "hint" && surface === "insert-link") {
              signal.addEventListener(
                "abort",
                () => {
                  // A provider can move the selection while a menu is closing.
                  // Its cleanup must not redirect the already chosen card.
                  ctx.selection.set({
                    workspace: ws.id,
                    doc: id,
                    id: blocks[0],
                    offset: 0,
                    length: 0,
                  });
                  redirected = true;
                },
                { once: true },
              );
            }
            if (query === "hint")
              return [
                { kind: "note", docId: target },
                { kind: "note", docId: "not-readable" },
              ];
            if (query === "web")
              return [{ kind: "url", url: "https://example.test/guide" }];
            return [];
          },
        }),
      );
      // A regular expression cannot intercept native triggers either.
      sources.push(
        ctx.editor.registerCompletion({
          trigger: /(?:^|\s)[@/](\w*)/,
          provide: () => {
            regexCalls++;
            return [{ title: "Wrong menu" }];
          },
        }),
      );
      sources.push(
        ctx.editor.registerCompletion({
          trigger: /(\w+)/,
          provide: () => {
            regexCalls++;
            return [{ title: "Wrong suffix" }];
          },
        }),
      );
      return { id, target, blocks, names };
    },
    suggestionsStatus: () => ({ asked, cancelled, regexCalls, redirected }),
    suggestionCaret(doc: string, id: string, offset: number) {
      ctx.selection.set({
        workspace: workspace().id,
        doc,
        id,
        offset,
        length: 0,
      });
    },
    suggestionsRead: (id: string) =>
      ctx.docs.readBlocks(workspace(), id, undefined, { textRuns: true }),
    stopSuggestions: stop,
  };
}
