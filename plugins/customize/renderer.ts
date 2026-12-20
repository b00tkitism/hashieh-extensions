import type { PluginContext, Disposable } from "@affine-ext/api";
export function activate(ctx: PluginContext) {
  let style: Disposable | undefined;
  function apply() {
    style?.dispose();
    style = ctx.ui.injectStyle(String(ctx.settings.get("css") ?? ""));
  }
  apply();
  ctx.settings.onDidChange("css", apply);
  ctx.commands.register("customize.run", () =>
    ctx.ui.openPanel("Script output", (el) => {
      const sandbox = ctx.ui.createSandbox();
      const script = String(ctx.settings.get("javascript") ?? "");
      sandbox.frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><body><script>${script}</script>`;
      el.append(sandbox.frame);
      return sandbox;
    }),
  );
}
