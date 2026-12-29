# Plugins in the editor

## What each tier can do

| Job                                                                                   | Stable tier (`@hashieh-ext/api`)                                                             |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Commands in the slash menu, the selection toolbar and the bar over the phone keyboard | `ctx.commands` with `editor.surfaces`                                                        |
| Read and change blocks and text, with Undo                                            | `ctx.docs` handles and `transact`                                                            |
| Replace text while the user types                                                     | `ctx.editor.registerInputRule`                                                               |
| [Configure, copy and order database views](database-settings.md) | `db.viewSettings`, `updateView`, `copyView` |
| [Read and edit native database cells](database-cells.md) | `db.cellInfo`, `editCell`, `systemFields` |
| [Track changes in a database](database-changes.md) | `db.onDidChangeDetails` |
| [Request native block changes](block-actions.md) | `ctx.blockActions.get`, `request` |
| [Read and edit whiteboard elements](canvas-elements.md) | `doc.canvas`, `ctx.nativeEmbeds.getCanvas`, `requestCanvasInsert`, `requestCanvasUpdate` |
| [Follow tools and add whiteboard actions](canvas-actions.md) | `board.toolState`, `watchTools`, `registerAction`, `render` |
| [Navigate and annotate PDFs](pdf.md) | `ctx.pdf.views`, `reveal`, `annotations`, `annotate`, `removeAnnotation` |
| [Inspect and open native files](attachments.md) | `ctx.attachments.get`, `open`, `reveal`, `registerAction` |
| [Request a page export or import an archive](native-transfer.md) | `ctx.transfer.exportPage`, `importArchive` |
| [Copy rich selections and blocks](clipboard-transfer.md) | `ctx.clipboard.requestCopySelection`, `requestCopyBlocks` |
| [Input rules, checks and completions in native fields](editing-contexts.md) | `ctx.editor.registerEditingContext` with `editor.fields` and `notes.read` |
| [Actions and labels on native blocks](native-block-extras.md) | `ctx.ui.registerBlockExtras` with `notes.read` |
| [Track editors, previews and split panes](editor-instances.md) | `ctx.editor.instances` and `watchInstances` with `editor.observe` and `notes.read` |
| [Grouped choices in native mention and link menus](editor-suggestions.md) | `ctx.editor.registerSuggestionGroup` with `editor.suggest` |
| [Read and change text colors and highlights](access.md#copy-text-formatting) | `ctx.inline.get`, `ctx.inline.format` |
| [Read and edit individual table cells and layout](rich-tables.md) | `ctx.tables.page`, `cell`, `update` |
| Suggestions beside the caret                                                          | `ctx.editor.registerCompletion`                                                              |
| Color parts of the text on this screen                                                | `ctx.ui.decorateText`                                                                        |
| Keys, and modes such as Vim                                                           | `ctx.editor.onKeyDown`, `setInputMode`                                                       |
| Turn something pasted or dropped into something else                                  | `ctx.editor.onTransfer`                                                                      |
| A block of your own, also one that holds lines                                        | `host.registerBlock`                                                                         |
| Tokens and formats inside a line                                                      | `host.registerInline`                                                                        |
| Cards for links, viewers for files, database columns and views                        | `host.registerEmbed`, `registerFileViewer`, `registerDatabaseColumn`, `registerDatabaseView` |
| Buttons beside blocks                                                                 | `ctx.ui.registerBlockMarkers`                                                                |
| Canvas tools, elements and presentations                                              | `ctx.canvas`                                                                                 |

**Only the internals tier** (`@hashieh-ext/internals`): a BlockSuite schema and
view of your own, BlockSuite extensions such as a keymap or a lifecycle watcher,
and AFFiNE's services. See [the risks](#the-internals-tier).

**Not possible in either tier without changing AFFiNE**, or not safe to try:

- replacing how a built-in block is drawn or edited;
- the triggers `/`, `@` and `[[`, which belong to AFFiNE's own menus;
- arbitrary fields inside another block’s view outside the [supported editing contexts](editing-contexts.md);
- your own buttons on the system keyboard itself, or changing how an input method
  composes.

Ask `ctx.env.supports(...)` before a newer feature; see
[errors and versions](errors-and-versions.md).

## One example for each job

[`examples/editor`](../examples/editor/renderer.ts) has most of these in one
plugin, with a test.

### Type one thing, get another

The replacement is an Undo step of its own, so Undo brings back what was typed.

```ts
ctx.editor.registerInputRule({
  match: /->/,
  replace: () => "→",
});
```

### Suggest while typing

The host draws the list and handles keys, touch and screen readers. While a list
is open and the user types on, arrows, Enter and Tab wait for your next answer,
up to 0.2 seconds, and then act on the new items. Before the first list, and once
the list only says that it is loading, these keys do what they do in any note. So
answer quickly, or from what you already know.

```ts
ctx.editor.registerCompletion({
  trigger: ":",
  provide: (query) =>
    [{ title: "idea", text: "💡" }].filter((item) =>
      item.title.startsWith(query),
    ),
});
```

### Highlight

Nothing is written to the note. `ranges` runs for every line that appears, so
answer from what you already know.

```ts
const marks = ctx.ui.decorateText({
  tone: "warning",
  ranges: (text) =>
    Array.from(text.matchAll(/\bTODO\b/g), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    })),
});
if (!marks.supported) ctx.log.info("This browser draws no highlights");
```

### A key, and a mode

Return `true` at once to use a key up. While a mode blocks typing, say why.

```ts
let normal = false;
let mode: { dispose(): void } | undefined;
ctx.editor.onKeyDown((event) => {
  if (event.key !== "Escape" && !(normal && event.key === "i")) return false;
  normal = event.key === "Escape";
  mode?.dispose();
  mode = normal
    ? ctx.editor.setInputMode({
        blockTextInput: true,
        caret: "block",
        label: "Normal mode: press i to type",
      })
    : undefined;
  return true;
});
```

### Paste

Return nothing to leave the data to the next plugin and then to AFFiNE, or a
function that writes. Everything that it writes is one Undo step.

```ts
ctx.editor.onTransfer({ types: ["text/plain"] }, (data, at) => {
  const url = data.text?.trim();
  if (!url?.startsWith("https://tracker.example.org/")) return;
  return (doc) => {
    doc.replaceText(at.id, at.offset, at.length, `Ticket ${url}`);
  };
});
```

### A block of your own

Blocks are registered in `configure`. The text of the block is what clients
without the plugin show, so keep it meaningful.

```ts
import type { ConfigureHost } from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerBlock<{ tone: string }>({
    flavour: "org.example.callout:box",
    version: 1,
    label: "Callout",
    editableText: true,
    children: true,
    defaults: { tone: "note" },
    mount(el, block) {
      const title = el.appendChild(document.createElement("strong"));
      const lines = el.appendChild(document.createElement("div"));
      const slots = [block.renderText(title), block.renderChildren(lines)];
      return {
        // With an update, the caret in the text survives every change.
        update() {},
        dispose() {
          slots.forEach((slot) => slot.dispose());
          el.replaceChildren();
        },
      };
    },
  });
}
```

## Phones, tablets and input methods

- On-screen keyboards often send no keys. Never make `onKeyDown` the only way to
  do something: add a command with the surface `"mobile"`, which puts it on the
  bar over the keyboard.
- `keybinding` of a command is for hardware keyboards only.
- While an input method composes text (Chinese, Japanese, Korean, many Indian
  languages), no shortcut runs and `onKeyDown` is not called. Input rules run
  once the text is in the note. Do not rewrite text from a timer: the caret may
  be inside a composition.
- Offsets are UTF-16 units. Do not split a surrogate pair; `applyTextEdits`
  refuses that.
- Text can be written from right to left. The app gives each block, title and
  field the direction of its first letter and stores nothing about it. Do the
  same in your views: set `dir="auto"` on each element with text that a person
  wrote, as in the [showcase](showcase.md), and use logical CSS properties such
  as `margin-inline-start`. An `input` or `textarea` needs nothing.
- A phone has no hover and little room. Test views at 360 pixels, and give touch
  targets at least 40 pixels.

## The internals tier

[`examples/internals`](../examples/internals/renderer.ts) registers a schema, a
Lit view and a service of its own, which only reads AFFiNE's services. `create-hashieh-plugin <id> --template internals` starts a smaller one.

Before you choose it:

- AFFiNE can change any of it in a minor release, and `engines.affine` then keeps
  your plugin from running until you have tested it again.
- A mistake can break the editor or damage a note for everyone who opens it.
- People see "internals" before they install it.
- A plugin with a schema or a view takes a reload of the app to turn on or off.
- `ctx.editor.onDidCreate` reports editors that are created from then on, not
  those that are already open. To reach every editor, register a
  `LifeCycleWatcher` with `editor.registerView` in `configure`, as the example
  does.
