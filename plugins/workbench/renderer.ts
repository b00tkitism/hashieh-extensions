import type { PluginContext } from "@affine-ext/api";
import type { BlockIndex } from "../block-index/renderer";
import { active, button, choose, table, title } from "../../shared/ui";
export function activate(ctx: PluginContext) {
  const index = ctx.plugins.exports<BlockIndex>("ir.abnoos.block-index");
  const edit = async () => {
    const doc = await active(ctx),
      block = await choose(ctx, doc);
    if (!block) return;
    const key = await ctx.ui.input("Property name");
    if (!key) return;
    const ext = doc.ext(block.id);
    const value = await ctx.ui.input("Value (JSON)", JSON.stringify(ext.get(key) ?? ""));
    if (value !== null) doc.transact(() => ext.set(key, JSON.parse(value)));
  };
  ctx.commands.register("blocks.properties", edit);
  ctx.commands.register("blocks.sql", () =>
    ctx.ui.openPanel("Workspace SQL", (el) => {
      const input = document.createElement("textarea"),
        out = document.createElement("div");
      input.value = String(
        ctx.storage.device.get("sql") ?? "SELECT doc, id, text FROM blocks LIMIT 10",
      );
      const query = async () => {
        table(out, await index.query(input.value));
        ctx.storage.device.set("sql", input.value);
      };
      el.append(input, button("Run", query), out);
      return { dispose: () => el.replaceChildren() };
    }),
  );
  ctx.ui.slots.register("blocks.panel", (el) => {
    title(el, "Block properties & backlinks");
    const details = document.createElement("pre"),
      out = document.createElement("div");
    el.append(
      button("Edit property", edit),
      button("Inspect block", async () => {
        const doc = await active(ctx),
          b = await choose(ctx, doc);
        if (!b) return;
        details.textContent = JSON.stringify(doc.ext(b.id).entries(), null, 2);
        table(out, await index.backlinks(b.id));
      }),
      details,
      out,
    );
    return { dispose: () => el.replaceChildren() };
  });
  ctx.ui.slots.register("blocks.dashboard", (el) => {
    const out = document.createElement("div");
    const update = () =>
      index
        .query("SELECT count(*) AS blocks, count(DISTINCT doc) AS docs FROM blocks")
        .then(([r]) => {
          out.textContent = `${r.docs} docs · ${r.blocks} blocks`;
        })
        .catch(ctx.log.error);
    const sub = index.onDidChange(() => {
      void update();
    });
    el.append(
      button("Query blocks", () => ctx.commands.execute("blocks.sql")),
      out,
    );
    void update();
    return {
      dispose() {
        sub.dispose();
        el.replaceChildren();
      },
    };
  });
}
