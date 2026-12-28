import { defineElement, mountLit, mountReact } from "@hashieh-ext/api";
import type {
  ControlAction,
  MountedView,
  ViewProps,
} from "@hashieh-ext/api";
import { createElement } from "react";

import { home } from "./panel";
import { cannot, show, wait, type Area, type Tools } from "./common";

class Hello extends HTMLElement {
  connectedCallback() {
    this.textContent = `Hello ${this.getAttribute("name") ?? "from a web component"}`;
  }
}

const Greeting = ({ name }: { name: string }) =>
  createElement("span", null, `Hello ${name} from React`);

/** An element of the demo's output, to mount things into. */
function box(t: Tools) {
  return t.out.appendChild(document.createElement("div"));
}

let added = false;

export const panels: Area = {
  id: "panels",
  title: "Windows, messages and looks",
  demos: [
    {
      id: "panels.messages",
      title: "Show messages",
      sentence: "A plugin can show a short message with a button on it.",
      covers: [
        "PanelUI.notify",
        "Notice.update",
        "NotifyOptions.kind",
        "NotifyOptions.durationMs",
        "NotifyOptions.action",
        "NotifyOptions.action.label",
        "NotifyOptions.action.run",
      ],
      async run({ ctx, keep }) {
        const notice = keep(
          ctx.ui.notify("The showcase says hello", {
            kind: "info",
            durationMs: 8000,
            action: {
              label: "Wave back",
              run: () => ctx.ui.notify("Hello!", { kind: "success" }),
            },
          }),
        );
        await wait(500);
        notice.update("The message changed", {
          kind: "success",
          durationMs: 5000,
        });
        return "Showed a message and changed it. Look at the corner of the screen.";
      },
    },
    {
      id: "panels.dialogs",
      title: "Ask you questions",
      sentence:
        "A plugin can ask yes or no, ask for a few words, or offer a list to pick from.",
      covers: ["PanelUI.confirm", "PanelUI.input", "PanelUI.quickPick"],
      async run({ ctx, say, signal }) {
        const yes = await ctx.ui.confirm({
          title: "Does this work?",
          message: "Answer either way.",
          confirmLabel: "Yes please",
          cancelLabel: "Not really",
          signal,
        });
        say(`You answered: ${yes ? "yes" : "no"}.`);
        const word = await ctx.ui.input("Type a word", "showcase");
        say(`You typed: ${word ?? "nothing"}.`);
        const fruit = await ctx.ui.quickPick(["Apple", "Pear"], {
          title: "Pick one",
          signal,
        });
        const found = await ctx.ui.quickPick(
          (query) => [{ label: "Choose me", detail: query, value: "chosen" }],
          { title: "A searched list", placeholder: "Type to search" },
        );
        return `Picked ${fruit ?? "no fruit"}, and ${found ?? "nothing"} from the searched list.`;
      },
    },
    {
      id: "panels.panel",
      title: "Open a window of its own",
      sentence:
        "A plugin can open its own window, name it, watch its keys and ask before it closes.",
      covers: [
        "PanelUI.openPanel",
        "PanelUI.dismiss",
        "PanelUI.unsavedWork",
        "Panel.signal",
        "Panel.close",
        "Panel.focus",
        "Panel.setTitle",
        "Panel.onKeyDown",
        "Panel.onBeforeClose",
      ],
      async run({ ctx, keep }) {
        const inside = document.createElement("p");
        const panel = keep(
          ctx.ui.openPanel(
            "Showcase window",
            (el) => {
              inside.textContent = "This closes by itself in a moment.";
              el.append(inside);
              return { dispose: () => inside.remove() };
            },
            { presentation: "dialog", width: 360, focus: true },
          ),
        );
        keep(panel.onKeyDown((event) => ctx.log.info(event.key)));
        keep(panel.onBeforeClose(() => true));
        const unsaved = keep(ctx.ui.unsavedWork("The showcase draft"));
        panel.setTitle("Showcase window, renamed");
        panel.focus();
        await wait(1500);
        unsaved.dispose();
        const dismissed = ctx.ui.dismiss(inside);
        panel.close();
        return `Opened and closed a window (closed by element: ${dismissed}, now gone: ${panel.signal.aborted}).`;
      },
    },
    {
      id: "panels.draft",
      title: "Keep what you typed",
      sentence:
        "Text that you did not save is back when the window opens again, even after a reload.",
      covers: ["PanelUI.openPanel"],
      async run({ ctx, keep }) {
        if (!ctx.env.supports("panel-drafts")) {
          return "This version of the app does not keep drafts of windows yet.";
        }
        const open = () => {
          const field = ctx.ui.controls.textarea("Your note");
          const panel = keep(
            ctx.ui.openPanel(
              "A note with a draft",
              (el) => {
                el.append(field);
                return { dispose: () => field.remove() };
              },
              { draft: "showcase:note" },
            ),
          );
          return { field, panel };
        };
        const first = open();
        first.field.value = "Written, but never saved";
        // Your own typing does this by itself.
        first.field.dispatchEvent(new Event("input", { bubbles: true }));
        await wait(800);
        // As when the page reloads. `close` would say that it is saved.
        first.panel.dispose();
        const again = open();
        await wait(1500);
        const found = again.field.value;
        again.panel.close();
        return found
          ? `The window was gone, and its text came back: “${found}”.`
          : "The text did not come back.";
      },
    },
    {
      id: "panels.text",
      title: "Show formatted text and a web frame",
      sentence:
        "A plugin can draw formatted text with links, and run a page in a locked box.",
      covers: [
        "PanelUI.renderMarkdown",
        "PanelUI.renderMarkdown().onLink",
        "MarkdownView.update",
        "PanelUI.createSandbox",
        "Sandbox.frame",
        "Sandbox.port",
        "Sandbox.ready",
      ],
      async run(t) {
        const { ctx, keep } = t;
        const view = keep(
          ctx.ui.renderMarkdown(box(t), "**Bold** and a [link](https://example.com/)", {
            onLink: (link) => ctx.ui.notify(show(link)),
          }),
        );
        view.update("**Updated** text with a [link](https://example.com/)");
        const sandbox = keep(
          ctx.ui.createSandbox({
            html: "<p>Inside a locked box</p>",
          }),
        );
        sandbox.frame.style.height = "48px";
        sandbox.frame.title = "Showcase sandbox";
        box(t).append(sandbox.frame);
        await Promise.race([
          sandbox.ready,
          wait(5000).then(() => cannot("The box did not load here.")),
        ]);
        sandbox.port.postMessage("hello");
        return "Drew formatted text and a locked box below.";
      },
    },
    {
      id: "panels.controls",
      title: "Ready-made buttons and lists",
      sentence:
        "A plugin can use buttons, fields, menus and lists that look like the app.",
      covers: [
        "PluginUI.controls",
        "Controls.button",
        "Controls.button().kind",
        "Controls.button().submit",
        "Controls.button().onClick",
        "Controls.field",
        "Controls.textarea",
        "Controls.menu",
        "Controls.toolbar",
        "Controls.searchableList",
        "Controls.layout",
        "ControlAction.label",
        "ControlAction.detail",
        "ControlAction.disabled",
        "ControlAction.onClick",
      ],
      run(t) {
        const { ctx } = t;
        const { controls } = ctx.ui;
        const actions: ControlAction[] = [
          {
            label: "Say hi",
            detail: "Shows a message",
            disabled: false,
            onClick: () => ctx.ui.notify("Hi"),
          },
        ];
        box(t).append(
          controls.layout(
            [
              controls.button("A button", {
                kind: "primary",
                submit: false,
                onClick: () => ctx.ui.notify("Pressed"),
              }),
              controls.field("A field", { value: "text", type: "text" }),
              controls.textarea("A larger field", "More text"),
              controls.menu("A menu", actions),
              controls.toolbar("A toolbar", actions),
              controls.searchableList("A list", actions, "Nothing found"),
            ],
            { minColumnWidth: 180 },
          ),
        );
        return "Drew one of each below.";
      },
    },
    {
      id: "panels.form",
      title: "Make a form",
      sentence:
        "A form can have captions and can say what is wrong with an answer.",
      covers: [
        "Controls.formField",
        "FormField.setError",
        "Controls.footer",
      ],
      run(t) {
        const { controls } = t.ctx.ui;
        const name = controls.field("Name");
        const row = controls.formField("Your name", name, {
          description: "Type it and press Check.",
          error: "",
          required: true,
        });
        box(t).append(
          row,
          controls.footer([
            controls.button("Check", {
              kind: "primary",
              onClick: () =>
                row.setError(name.value ? undefined : "Type a name first."),
            }),
          ]),
        );
        return "Drew a small form below.";
      },
    },
    {
      id: "panels.choices",
      title: "Menus with choices, tabs and switches",
      sentence:
        "Buttons can show what is switched on, and menus can have submenus.",
      needs: [],
      covers: [
        "ControlList.update",
        "Controls.select",
        "Controls.checkbox",
        "Controls.date",
        "Controls.tabs",
        "Controls.progress",
        "ControlAction.icon",
        "ControlAction.checked",
        "ControlAction.radio",
        "ControlAction.kind",
        "ControlAction.shortcut",
        "ControlAction.separatorBefore",
        "ControlAction.children",
        "Controls.checkbox().checked",
        "Controls.checkbox().disabled",
        "Controls.checkbox().switch",
        "Controls.checkbox().onChange",
        "Controls.date().value",
        "Controls.date().type",
        "Controls.date().min",
        "Controls.date().max",
        "Controls.date().onChange",
        "Controls.progress().set",
        "Controls.select().value",
        "Controls.select().onChange",
        "Controls.select().update",
        "Controls.tabs().selected",
        "Controls.tabs().select",
        "Controls.tabs().update",
        "Controls.tabs().onChange",
      ],
      run(t) {
        const { controls } = t.ctx.ui;
        let bold = false;
        let size = "Small";
        const actions = (): ControlAction[] => [
          {
            label: "Bold",
            icon: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
            checked: bold,
            shortcut: "$mod+Shift+KeyB",
            onClick: () => {
              bold = !bold;
              redraw();
            },
          },
          {
            label: "Size",
            separatorBefore: true,
            children: ["Small", "Large"].map((label): ControlAction => ({
              label,
              radio: true,
              checked: size === label,
              onClick: () => {
                size = label;
                redraw();
              },
            })),
          },
          { label: "Remove", kind: "danger", onClick: () => {} },
        ];
        const bar = controls.toolbar("Style", actions());
        const menu = controls.menu("More style", actions());
        const redraw = () => {
          bar.update(actions());
          menu.update(actions());
        };
        const progress = controls.progress("Loading", { value: 1, max: 4 });
        const select = controls.select("Colour", ["Red", "Blue"], {
          value: "Blue",
          onChange: (colour) => t.say(`Colour: ${colour}`),
        });
        select.update(["Red", "Blue", { value: "teal", group: "New" }]);
        const pages = () => [
          {
            id: "one",
            label: "One",
            content: () =>
              controls.checkbox("Wrap lines", {
                switch: true,
                checked: false,
                disabled: false,
                onChange: () => progress.set(4),
              }),
          },
          {
            id: "two",
            label: "Two",
            content: () =>
              controls.date("Day", {
                type: "date",
                value: "2026-03-04",
                min: "2026-01-01",
                max: "2026-12-31",
                onChange: (day) => t.say(`Day: ${day}`),
              }),
          },
        ];
        const tabs = controls.tabs("Pages", pages(), {
          selected: "one",
          onChange: (id) => t.say(`Page: ${id}`),
        });
        tabs.update(pages());
        tabs.select(tabs.selected);
        box(t).append(bar, menu, select, tabs, progress);
        return "Drew them below. Try the menu and the tabs.";
      },
    },
    {
      id: "panels.sort",
      title: "Lists you can reorder, and very long lists",
      sentence:
        "Cards move between columns by mouse, finger or keyboard, and a list of ten thousand rows stays fast.",
      needs: [],
      covers: [
        "PluginUI.sortable",
        "SortableOptions.items",
        "SortableOptions.group",
        "SortableOptions.id",
        "SortableOptions.handle",
        "SortableOptions.orientation",
        "SortableOptions.label",
        "SortableOptions.onMove",
        "Controls.virtualList",
        "VirtualList.scrollToIndex",
        "VirtualList.update",
        "VirtualList.dispose",
        "VirtualListOptions.label",
        "VirtualListOptions.count",
        "VirtualListOptions.render",
        "VirtualListOptions.release",
        "VirtualListOptions.estimateSize",
        "VirtualListOptions.key",
        "VirtualListOptions.refresh",
      ],
      run(t) {
        const data: Record<string, string[]> = {
          "To do": ["Write", "Check", "Send"],
          Done: ["Plan"],
        };
        const board = box(t);
        board.style.cssText = "display:flex; gap:12px";
        const lists = new Map<string, HTMLElement>();
        const draw = () => {
          for (const [column, list] of lists) {
            list.replaceChildren(
              ...data[column].map((text) => {
                const item = document.createElement("li");
                item.dataset.sortId = text;
                const grip = document.createElement("span");
                grip.className = "ba-show-grip";
                grip.setAttribute("aria-label", `Move ${text}`);
                grip.textContent = "\u2630";
                grip.style.cssText =
                  "display:inline-block; width:32px; text-align:center";
                item.append(grip, text);
                item.style.padding = "12px";
                return item;
              }),
            );
          }
        };
        for (const column of Object.keys(data)) {
          const list = document.createElement("ul");
          list.setAttribute("aria-label", column);
          list.style.cssText =
            "flex:1; min-height:44px; margin:0; padding:4px; list-style:none; border:1px solid var(--hashieh-ext-line)";
          lists.set(column, list);
          board.append(list);
          t.keep(
            t.ctx.ui.sortable(list, {
              id: column,
              group: "board",
              items: "li",
              // Only the grip drags, so a finger can scroll over the rest.
              handle: ".ba-show-grip",
              orientation: "vertical",
              label: (item) => item.dataset.sortId ?? "",
              onMove(id, to) {
                for (const texts of Object.values(data)) {
                  const index = texts.indexOf(id);
                  if (index >= 0) {
                    texts.splice(index, 1);
                  }
                }
                const texts = data[to.container];
                const before = to.before ? texts.indexOf(to.before) : -1;
                texts.splice(before < 0 ? texts.length : before, 0, id);
                draw();
              },
            }),
          );
        }
        draw();

        const items = Array.from({ length: 10_000 }, (_, id) => ({
          id,
          text: `Row ${id + 1}`,
          done: false,
        }));
        /** The id of the row whose text is open. */
        let editing: number | undefined;
        /** Show an item in its row, in place. Only write what differs. */
        const refresh = (row: HTMLElement, index: number) => {
          const { id, text, done } = items[index];
          row.querySelector<HTMLInputElement>("[type=checkbox]")!.checked =
            done;
          const field = row.querySelector<HTMLInputElement>("[type=text]")!;
          field.hidden = editing !== id;
          if (field.value !== text) field.value = text;
          const edit = row.querySelector("button")!;
          edit.hidden = editing === id;
          if (edit.textContent !== text) edit.textContent = text;
          const count = `${text.length} letters`;
          const output = row.querySelector("output")!;
          if (output.value !== count) output.value = count;
        };
        const rows = t.ctx.ui.controls.virtualList({
          label: "Rows",
          count: items.length,
          estimateSize: 44,
          // The row that you are in goes where its item goes.
          key: (index) => items[index].id,
          render(index) {
            const { id } = items[index];
            // Its index can be another one by now.
            const change = (next: { text?: string; done?: boolean }) => {
              const item = items.find((other) => other.id === id);
              if (item) Object.assign(item, next);
              rows.update();
            };
            const open = (next?: number) => {
              editing = next;
              rows.update();
            };
            const row = document.createElement("div");
            row.style.cssText = "display:flex; gap:12px; align-items:center";
            const check = t.ctx.ui.controls.checkbox("Done", {
              onChange: (done) => change({ done }),
            });
            const field = t.ctx.ui.controls.field("Text of the row");
            field.addEventListener("input", () =>
              change({ text: field.value }),
            );
            field.addEventListener("keydown", (event) => {
              if (event.key === "Enter" || event.key === "Escape") {
                // Escape would close the panel, and Enter press the button.
                event.stopPropagation();
                event.preventDefault();
                open();
                edit.focus();
              }
            });
            const edit = t.ctx.ui.controls.button("", {
              onClick: () => {
                open(id);
                // `refresh` has shown the field already.
                field.focus();
              },
            });
            const count = document.createElement("output");
            check.style.flex = count.style.flex = "none";
            row.append(check, edit, field, count);
            refresh(row, index);
            return row;
          },
          // Rows with controls need this: it changes the one that you are in.
          refresh,
          // The row left the screen: give back what render took for it.
          release: (row) => row.replaceChildren(),
        });
        rows.style.height = "160px";
        box(t).append(
          rows,
          t.ctx.ui.controls.button("Go to row 5,000", {
            onClick: () => rows.scrollToIndex(4999),
          }),
          t.ctx.ui.controls.button("Add a row above", {
            onClick: () => {
              items.unshift({
                id: items.length,
                text: "New row",
                done: false,
              });
              rows.update(items.length);
            },
          }),
        );
        t.keep({ dispose: () => rows.dispose() });
        return "Drag a card, or focus it and press Space, then the arrows. Press the text of a row to change it, and Enter to close it: the count beside it follows.";
      },
    },
    {
      id: "panels.looks",
      title: "Follow the app's looks",
      sentence:
        "A plugin can follow light and dark mode, the language and reading direction, and add styles.",
      covers: [
        "AppearanceUI.appearance",
        "AppearanceUI.onAppearanceChange",
        "AppearanceUI.injectStyle",
      ],
      run({ ctx, keep }) {
        const look = ctx.ui.appearance();
        keep(ctx.ui.onAppearanceChange((next) => ctx.log.info(next.theme)));
        // The variables follow the theme of the app.
        keep(
          ctx.ui.injectStyle(
            ".ba-show-marked { background: var(--hashieh-ext-subtle) }",
          ),
        );
        return `Theme ${look.theme}, language ${look.locale}, direction ${look.direction}, less motion: ${look.reducedMotion}, touch: ${look.coarsePointer}.`;
      },
    },
    {
      id: "panels.languages",
      title: "Speak your language",
      sentence:
        "A plugin brings its texts in several languages and follows the one you chose.",
      needs: [],
      covers: [
        "PluginContext.i18n",
        "I18n.locale",
        "I18n.t",
        "I18n.onDidChange",
      ],
      run({ ctx, keep }) {
        const greet = () => ctx.i18n.t("greeting", { name: "Ada" });
        keep(ctx.i18n.onDidChange(() => ctx.log.info(greet())));
        return `${greet()} The language is ${ctx.i18n.locale}; change it in Settings, under Appearance.`;
      },
    },
    {
      id: "panels.components",
      title: "Use React or web components",
      sentence:
        "A plugin author can build screens with React, Lit or plain web components.",
      covers: [
        "function mountReact",
        "function mountLit",
        "function defineElement",
      ],
      run(t) {
        const reactView = t.keep(mountReact(Greeting)(box(t), { name: "there" }));
        reactView.update?.({ name: "again" });
        const tag = defineElement(Hello);
        const element = document.createElement(tag);
        element.setAttribute("name", `from <${tag}>`);
        box(t).append(element);
        t.keep(mountLit(tag)(box(t), {}) as MountedView);
        return "Drew a React part and two web components below.";
      },
    },
    {
      id: "panels.places",
      title: "Appear inside the app",
      sentence:
        "A plugin can add its own part to Settings and lay items over PDF pages.",
      covers: ["slot settings", "slot viewer.pdf.overlay", "Slots.register"],
      run({ ctx }) {
        if (!added) {
          added = true;
          ctx.subscriptions.push(
            ctx.ui.slots.register<"settings">("showcase.settings", (el) => {
              el.textContent = "The showcase added this to Settings.";
              return { dispose: () => el.replaceChildren() };
            }),
            ctx.ui.slots.register<"viewer.pdf.overlay">(
              "showcase.pdf",
              (el, page) => {
                el.textContent = `Page ${page.page + 1}`;
                return { dispose: () => el.replaceChildren() };
              },
            ),
          );
        }
        return 'Added "showcase.settings" to Settings > Plugins and "showcase.pdf" over PDF pages: open either to see it.';
      },
    },
    {
      id: "panels.page",
      title: "Control its own page",
      sentence:
        "A plugin page can change its title and address and knows when it is hidden.",
      covers: [
        "ViewHandle.setTitle",
        "ViewHandle.setParams",
        "ViewHandle.signal",
        "ViewHandle.visible",
        "ViewHandle.onDidChangeVisibility",
        "ViewProps.view",
        "ViewProps.params",
        "ViewProps.docId",
        "ViewProps.workspaceId",
      ],
      run({ keep }) {
        const page: ViewProps = home() ?? cannot("Open the panel first.");
        const { view } = page;
        const about = `address ${show(page.params)}, workspace ${page.workspaceId}, note ${page.docId ?? "none"}`;
        keep(view.onDidChangeVisibility(() => {}));
        view.setTitle("SDK showcase (renamed)");
        view.setParams({ tried: "yes" }, { history: "replace" });
        const state = `visible: ${view.visible}, open: ${!view.signal.aborted}`;
        setTimeout(() => view.setTitle("SDK showcase"), 4000);
        return `Renamed this tab for a moment (${state}; ${about}).`;
      },
    },
  ],
};
