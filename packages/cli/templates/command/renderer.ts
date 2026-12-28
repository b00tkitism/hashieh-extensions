import type { PluginContext } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  ctx.commands.register("__ID__.hello", () => {
    const selection = ctx.selection.getAll();
    const text = selection.map((item) => item.selected).join("\n");
    if (!text) {
      ctx.ui.notify("Hello from __ID__");
      return;
    }
    ctx.ui.openPanel("Selected text", (body, panel) => {
      const preview = ctx.ui.controls.textarea("Selection", text);
      preview.readOnly = true;
      const copy = ctx.ui.controls.button("Copy", {
        kind: "primary",
        async onClick() {
          try {
            await ctx.clipboard.writeText(text);
            panel.close();
          } catch {
            if (!panel.signal.aborted) {
              preview.select();
              ctx.ui.notify("Use the system Copy action");
            }
          }
        },
      });
      body.append(preview, copy);
      return { dispose: () => body.replaceChildren() };
    });
  });
}
