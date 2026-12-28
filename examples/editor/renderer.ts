// One example for each job in an editor. See docs/editor.md.
import type { ConfigureHost, PluginContext, Selection } from "@hashieh-ext/api";

const BOX = "org.example.editor:box";
const EMOJI = [
  { title: "check", text: "✅" },
  { title: "idea", text: "💡" },
  { title: "warning", text: "⚠️" },
  { title: "fire", text: "🔥" },
];

// A block that holds lines, as a toggle does. The lines are normal blocks, so
// clients without the plugin still show them.
export function configure(host: ConfigureHost) {
  host.registerBlock<{ tone: string }>({
    flavour: BOX,
    version: 1,
    label: "Callout",
    editableText: true,
    children: true,
    defaults: { tone: "note" },
    mount(el, block) {
      const box = el.appendChild(document.createElement("div"));
      box.style.cssText =
        "border-left:3px solid var(--hashieh-ext-accent);padding-left:8px";
      const title = box.appendChild(document.createElement("strong"));
      const lines = box.appendChild(document.createElement("div"));
      const slots = [block.renderText(title), block.renderChildren(lines)];
      // With an update, the caret in the text survives every change.
      return {
        update() {},
        dispose() {
          slots.forEach((slot) => slot.dispose());
          box.remove();
        },
      };
    },
  });
}

export function activate(ctx: PluginContext) {
  // Typed "->" becomes an arrow, as an Undo step of its own.
  ctx.editor.registerInputRule({ match: /->/, replace: () => "→" });

  // ":" opens a list beside the caret. The host handles keys, touch and screen
  // readers.
  ctx.editor.registerCompletion({
    trigger: ":",
    provide: (query) =>
      EMOJI.filter((item) => item.title.startsWith(query.toLowerCase())),
  });

  // Colors on this screen only. It changes neither the note nor its history.
  ctx.ui.decorateText({
    tone: "warning",
    ranges: (text) =>
      Array.from(text.matchAll(/\bTODO\b/g), (match) => ({
        start: match.index,
        end: match.index + match[0].length,
      })),
  });

  // Control+; types today's date. Return true at once to use the key up.
  ctx.editor.onKeyDown((event) => {
    const [at] = event.selections;
    if (event.key !== ";" || !event.ctrlKey || !at?.writable) return false;
    void insert(ctx, at, today());
    return true;
  });

  ctx.commands.register("org.example.editor.box", async (arg) => {
    const target = arg as Selection;
    const doc = await ctx.docs.current();
    if (doc?.id !== target.doc) return;
    doc.transact(() => {
      doc.insertCustomBlock(
        { flavour: BOX, text: "", props: { tone: "note" } },
        { after: target.id, replaceEmpty: true },
      );
    });
  });
}

/** The date where the user is, as YYYY-MM-DD. toISOString gives that of UTC. */
function today() {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

async function insert(ctx: PluginContext, at: Selection, text: string) {
  const doc = await ctx.docs.current();
  if (doc?.id !== at.doc || at.offset < 0) return;
  doc.transact(() => doc.replaceText(at.id, at.offset, at.length, text));
}
