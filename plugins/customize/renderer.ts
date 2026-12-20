import type { PluginContext, Disposable } from "@affine-ext/api";
import { action, actionsCSS } from "../../shared/actions";
export function activate(ctx: PluginContext) {
  ctx.ui.injectStyle(
    actionsCSS +
      `
    section:has(> div > .hsh-script) > form textarea {
      width:100%; min-height:128px; padding:10px 12px; box-sizing:border-box;
      border:1px solid var(--affine-border-color,#8884); border-radius:8px;
      font:13px/1.6 var(--affine-font-code-family,monospace); color:inherit;
      background:var(--affine-v2-layer-background-codeBlock,#8881); resize:vertical
    }
    section:has(> div > .hsh-script) > form small { color:var(--affine-v2-text-secondary,#777) }
    section:has(> div > .hsh-script) > form button {
      padding:6px 12px; border-radius:7px; color:white; background:var(--affine-primary-color,#1e96eb); cursor:pointer
    }
    button.hsh-action.hsh-script { margin-block:10px }
    .hsh-script-output iframe { display:block; border-radius:8px; background:var(--affine-v2-layer-background-codeBlock,#8881); max-height:220px }
    body > dialog:has(iframe[title="Custom script output"]) { pointer-events:auto; --panel-width:740px }
  `,
  );
  ctx.ui.slots.register("customize.preview", (el) => {
    let active: Disposable | undefined;
    const result = document.createElement("div");
    result.className = "hsh-script-output";
    const clear = () => {
      active?.dispose();
      active = undefined;
      result.replaceChildren();
    };
    const preview = action(
      "Run saved script",
      () => {
        clear();
        active = render(result);
        result.append(action("Close output", clear));
        result.scrollIntoView({ block: "nearest" });
      },
      "run",
      "hsh-script",
    );
    el.append(preview, result);
    return {
      dispose() {
        clear();
        preview.remove();
        result.remove();
      },
    };
  });
  let style: Disposable | undefined;
  function apply() {
    style?.dispose();
    style = ctx.ui.injectStyle(String(ctx.settings.get("css") ?? ""));
  }
  apply();
  ctx.settings.onDidChange("css", apply);
  function render(el: HTMLElement) {
    const sandbox = ctx.ui.createSandbox();
    const script = String(ctx.settings.get("javascript") ?? "");
    sandbox.frame.title = "Custom script output";
    sandbox.frame.style.cssText = "width:100%;height:min(58vh,480px);border:0";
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
  }
  ctx.commands.register("customize.run", () =>
    ctx.ui.openPanel("Script output", render),
  );
}
