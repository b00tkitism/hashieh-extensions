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
      sandbox.frame.title = "Custom script output";
      sandbox.frame.style.cssText = "width:min(78vw,720px);height:min(58vh,480px);border:0";
      const code = JSON.stringify(script).replaceAll("<", "\\u003c");
      sandbox.frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><style>
        body { font:14px system-ui; overflow-wrap:anywhere; color-scheme:light dark }
        pre { white-space:pre-wrap }
        </style><body><script>
        const printLine = (...items) => {
          const line = document.createElement("pre");
          line.textContent = items.map(value => {
            try { return typeof value === "object" ? JSON.stringify(value, null, 2) : String(value) }
            catch { return String(value) }
          }).join(" ");
          document.body.append(line);
        };
        console.log = printLine;
        addEventListener("error", event => printLine(event.message));
        addEventListener("unhandledrejection", event => printLine(String(event.reason)));
        const source = document.createElement("script");
        source.textContent = ${code};
        document.body.append(source);
      </script>`;
      el.append(sandbox.frame);
      return sandbox;
    }),
  );
}
