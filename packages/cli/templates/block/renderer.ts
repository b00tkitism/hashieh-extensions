import type { ConfigureHost, PluginContext, Selection } from "@hashieh-ext/api";

const CHECK = "__ID__:check";

// configure runs before activate, and a view gets no context of its own.
let started: (ctx: PluginContext) => void;
const context = new Promise<PluginContext>((resolve) => (started = resolve));

export function configure(host: ConfigureHost) {
  host.registerBlock<{ done: boolean }>({
    flavour: CHECK,
    version: 1,
    label: "Check",
    // The user types in the block as in a normal line.
    editableText: true,
    defaults: { done: false },
    mount(el, block) {
      const box = el.appendChild(document.createElement("input"));
      box.type = "checkbox";
      box.setAttribute("aria-label", "Done");
      const line = el.appendChild(document.createElement("div"));
      const text = block.renderText(line);
      let current = block;
      const draw = (next: typeof block) => {
        current = next;
        box.checked = next.props.done;
        box.disabled = next.readonly;
      };
      draw(block);
      box.onchange = () => {
        // Read it now: a change to the block draws the old state again.
        const done = box.checked;
        void context.then(async (ctx) => {
          const doc = await ctx.docs.current();
          if (doc?.id !== current.docId || !doc.canWrite) return;
          doc.transact(() =>
            doc.updateCustomBlock(current.id, { props: { done } }),
          );
        });
      };
      // The update keeps the caret in the text.
      return {
        update: draw,
        dispose() {
          text.dispose();
          box.remove();
          line.remove();
        },
      };
    },
  });
}

export function activate(ctx: PluginContext) {
  started(ctx);
  ctx.commands.register("__ID__.add", async (arg) => {
    const target = arg as Selection;
    const doc = await ctx.docs.current();
    if (doc?.id !== target.doc) return;
    doc.transact(() =>
      doc.insertCustomBlock(
        { flavour: CHECK, text: "", props: { done: false } },
        { after: target.id, replaceEmpty: true },
      ),
    );
  });
}
