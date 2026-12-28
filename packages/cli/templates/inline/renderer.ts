import type { ConfigureHost, PluginContext, Selection } from "@hashieh-ext/api";

const TAG = "__ID__.tag";

export function configure(host: ConfigureHost) {
  // A tag is the text {{name}}. Clients without the plugin show just that.
  host.registerInline({
    name: TAG,
    prefix: "{{",
    suffix: "}}",
    mount(el, props) {
      const chip = el.appendChild(document.createElement("span"));
      const draw = (next: typeof props) => {
        chip.textContent = `#${next.fields[TAG]}`;
      };
      draw(props);
      return { update: draw, dispose: () => chip.remove() };
    },
  });
}

export function activate(ctx: PluginContext) {
  ctx.commands.register("__ID__.todo", async (arg) => {
    const at = arg as Selection;
    const doc = await ctx.docs.current();
    if (doc?.id !== at.doc) return;
    doc.transact(() =>
      doc.insertInline(at.id, Math.max(at.offset, 0), "{{todo}}", {
        [TAG]: "todo",
      }),
    );
  });
}
