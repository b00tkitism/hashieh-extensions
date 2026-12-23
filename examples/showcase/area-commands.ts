import type {
  CompletionOptions,
  Disposable,
  DocsTarget,
  PluginContext,
  Selection,
} from "@affine-ext/api";

import {
  openPlayground,
  paragraph,
  playgroundId,
  show,
  wait,
  type Area,
} from "./common";

const needs = ["workspace.write", "storage"] as const;
const inPlayground = (ctx: PluginContext, doc?: string) =>
  doc !== undefined && doc === playgroundId(ctx);

/** Editor hooks of the last run, so that a second one replaces them. */
let hooks: Disposable[] = [];
let commandsAdded = false;
let moreAdded = false;

export function reset() {
  hooks.splice(0).forEach((hook) => hook.dispose());
}

export const commands: Area = {
  id: "commands",
  title: "Menus, commands and typing",
  demos: [
    {
      id: "commands.add",
      title: "Add commands and shortcuts",
      sentence:
        "A plugin can add commands to the palette, the slash menu and toolbars, and give them shortcuts.",
      covers: [
        "Commands.add",
        "Commands.add().run",
        "Commands.available",
        "Commands.present",
        "Commands.present().refresh",
        "surface slash",
        "surface toolbar",
        "surface more",
        "surface mobile",
      ],
      run({ ctx, keep }) {
        const command = keep(
          ctx.commands.add({
            id: "showcase.added",
            title: "Showcase: added command",
            keybinding: "$mod+Alt+KeyY",
            // "toolbar" and "more" cannot both be named by one command.
            editor: { surfaces: ["slash", "toolbar", "mobile"] },
            run: () => ctx.ui.notify("The added command ran"),
          }),
        );
        if (!moreAdded) {
          moreAdded = true;
          ctx.subscriptions.push(
            ctx.commands.register("showcase.more", () =>
              ctx.ui.notify("The entry in the ... menu ran"),
            ),
          );
        }
        const presenter = keep(
          ctx.commands.present("showcase.added", () => ({ active: false })),
        );
        presenter.refresh();
        const names = ctx.commands.available("slash").map((c) => c.title);
        void command;
        return `Added "Showcase: added command": type / in the playground, or press Ctrl or Cmd + Alt + Y. Offered in the slash menu now: ${show(names.filter((n) => n.startsWith("Showcase")))}.`;
      },
    },
    {
      id: "commands.menus",
      title: "Appear in the app's menus",
      sentence:
        "A plugin can add entries to a note's menu, its header, the list of notes and the export menu.",
      covers: [
        "Commands.presentMenu",
        "menu doc.header",
        "menu doc.menu",
        "menu docs.context",
        "menu app.export",
      ],
      run({ ctx, keep }) {
        if (!commandsAdded) {
          commandsAdded = true;
          const report = (target?: DocsTarget) =>
            ctx.ui.notify(
              target
                ? `From ${target.menu}: ${target.docIds.length} note(s)`
                : "Run without a note",
            );
          for (const id of [
            "showcase.header",
            "showcase.note-menu",
            "showcase.list-menu",
            "showcase.export",
          ]) {
            ctx.subscriptions.push(
              ctx.commands.register(id, (arg) =>
                report(arg as unknown as DocsTarget | undefined),
              ),
            );
          }
        }
        keep(
          ctx.commands.presentMenu("showcase.note-menu", (target) =>
            target.docIds.length > 1 ? "Showcase: these notes" : undefined,
          ),
        );
        return 'Added "Showcase" entries (showcase.header, showcase.note-menu, showcase.list-menu, showcase.export). Open a note\'s ... menu to see one.';
      },
    },
    {
      id: "commands.selection",
      title: "See and set what you selected",
      sentence:
        "A plugin can read your selection, where it is on screen, and select text for you.",
      needs: [...needs],
      covers: [
        "PluginContext.selection",
        "SelectionAccess.set",
        "SelectionAccess.get",
        "SelectionAccess.getAll",
        "SelectionAccess.isValid",
        "SelectionAccess.isCurrent",
        "SelectionAccess.rects",
        "SelectionAccess.onDidChange",
        "SelectionAccess.onDidChangeAll",
      ],
      async run(t) {
        const doc = await openPlayground(t);
        const { ctx, keep } = t;
        keep(ctx.selection.onDidChange((at) => ctx.log.info(at?.kind)));
        keep(ctx.selection.onDidChangeAll((all) => ctx.log.info(all.length)));
        await wait(500);
        const ws = ctx.workspaces.current?.id ?? "";
        ctx.selection.set({
          workspace: ws,
          doc: doc.id,
          id: paragraph(doc),
          offset: 0,
          length: 4,
        });
        await wait(300);
        const one: Selection | undefined = ctx.selection.get();
        const all = ctx.selection.getAll();
        return `Selected "${one?.selected ?? ""}" (${all.length} place, still valid: ${ctx.selection.isValid(all)}, unchanged: ${ctx.selection.isCurrent(all)}, ${ctx.selection.rects().length} box on screen).`;
      },
    },
    {
      id: "commands.typing",
      title: "React to keys and typing",
      sentence:
        "In the playground a plugin can react to keys, fix words as you type and suggest words.",
      needs: [...needs],
      covers: [
        "PluginContext.editor",
        "Editor.onKeyDown",
        "Editor.setInputMode",
        "Editor.registerInputRule",
        "Editor.registerCompletion",
        "InputRule.match",
        "InputRule.replace",
        "CompletionOptions.trigger",
        "CompletionOptions.provide",
        "CompletionOptions.apply",
        "CompletionOptions.apply().doc",
        "CompletionOptions.apply().range",
        "EditorHookOptions.flavours",
        "EditorHookOptions.priority",
      ],
      async run(t) {
        await openPlayground(t);
        const { ctx, keep } = t;
        reset();
        const completion: CompletionOptions = {
          trigger: ";;",
          provide: () => [
            { title: "Showcase word", description: "Inserts a word" },
          ],
          apply: (item, { doc, range }) => {
            if (inPlayground(ctx, doc.id)) {
              doc.transact(() =>
                doc.replaceText(
                  range.blockId,
                  range.offset,
                  range.length,
                  item.title,
                ),
              );
            }
          },
        };
        hooks = [
          keep(
            ctx.editor.onKeyDown(
              (event) => {
                if (
                  event.key === "F2" &&
                  inPlayground(ctx, event.selections[0]?.doc)
                ) {
                  ctx.ui.notify("The showcase saw F2");
                  return true;
                }
                return false;
              },
              { flavours: ["affine:paragraph"], priority: 1 },
            ),
          ),
          keep(
            ctx.editor.registerInputRule({
              match: /\(sc\)$/,
              replace: (_match, at) =>
                inPlayground(ctx, at.docId) ? "showcase" : undefined,
            }),
          ),
          keep(ctx.editor.registerCompletion(completion)),
        ];
        const mode = keep(
          ctx.editor.setInputMode({
            blockTextInput: false,
            label: "Showcase",
            caret: "bar",
          }),
        );
        setTimeout(() => mode.dispose(), 4000);
        return "In the playground: type (sc) to get a word, type ;; for suggestions, press F2.";
      },
    },
    {
      id: "commands.paste",
      title: "Handle paste and drop",
      sentence:
        "In the playground a plugin can decide what happens with what you paste or drop.",
      needs: [...needs],
      covers: [
        "Editor.onTransfer",
        "TransferData.kind",
        "TransferData.types",
        "TransferData.text",
        "TransferData.html",
        "TransferData.files",
        "TransferData.internal",
        "TransferData.getData",
        "TransferData.signal",
      ],
      async run(t) {
        await openPlayground(t);
        const { ctx, keep } = t;
        keep(
          ctx.editor.onTransfer({ types: ["text/plain"] }, (data, at) => {
            if (!inPlayground(ctx, at.doc) || data.internal) {
              return;
            }
            if (data.signal.aborted || !data.text?.startsWith("showcase:")) {
              return;
            }
            ctx.log.info(
              data.kind,
              data.types,
              data.html,
              data.files.length,
              data.getData("text/plain"),
            );
            return (doc) =>
              doc.setText(at.id, `Pasted: ${data.text?.slice(9) ?? ""}`);
          }),
        );
        return 'Copy the text "showcase:hello" and paste it into the playground.';
      },
    },
    {
      id: "commands.decorate",
      title: "Mark words and blocks",
      sentence:
        "In the playground a plugin can underline words it cares about and put a marker beside blocks.",
      needs: [...needs],
      covers: [
        "EditorUI.decorateText",
        "EditorUI.decorateText().ranges",
        "EditorUI.decorateText().click",
        "EditorUI.decorateText().tone",
        "EditorUI.decorateText().look",
        "EditorUI.registerBlockMarkers",
        "EditorUI.registerBlockMarkers().set",
        "Decoration.supported",
        "Decoration.refresh",
      ],
      async run(t) {
        const doc = await openPlayground(t);
        const { ctx, keep } = t;
        const marks = keep(
          ctx.ui.decorateText({
            tone: "warning",
            look: "wavy",
            *ranges(text, line) {
              if (inPlayground(ctx, line.docId)) {
                for (const found of text.matchAll(/note/g)) {
                  yield { start: found.index, end: found.index + 4 };
                }
              }
            },
            click: (text) => ctx.ui.notify(`You clicked "${text}"`),
          }),
        );
        marks.refresh();
        keep(
          ctx.commands.add({
            id: "showcase.marker",
            title: "Showcase marker",
            run: () => ctx.ui.notify("Marker pressed"),
          }),
        );
        const margin = keep(ctx.ui.registerBlockMarkers("showcase.marker"));
        margin.set(doc.id, [paragraph(doc)]);
        return marks.supported
          ? 'Underlined the word "note" and put a marker beside the first line.'
          : "This browser cannot underline words; the marker is beside the first line.";
      },
    },
  ],
};
