# Choose a native extension surface

Start with the task the user wants to perform. Declare stable IDs under
your package namespace. Use `configure(host)` for synchronous schema and
service registrations. Mount the interactive parts in `activate(ctx)`.
The host owns the surrounding navigation, access checks and sensitive
decisions. Use public calls and elements from your own mount.

## Supported surfaces

| Task | API and placement | Access and fallback |
| --- | --- | --- |
| Show a small workspace tool | `ui.slots.register("app.sidebar", mount)`. [Sidebar trees](sidebar-tree.md) precede the mounted slots. Slots appear in registration order. | No extra grant to render. Use `notes.read` for note drops. Mobile puts these controls in its tools sheet. |
| Show a companion beside a note | `doc.sidebar` slot or sidebar entry in `ui.views.register`. Native tabs come first. The host groups declared entries by package, with slots before sidebar views. | Use `keepMounted` for a sidebar view whose draft must survive hiding in the current pane. Mobile presents sections in the sheet for that note. |
| Open an independent page | [Main views](view-routes.md) have titles, parameters and history. Each pane has a separate instance. | Open your own declared view without an extra grant. A second instance can use a desktop split or a browser tab. Mobile opens in place. |
| Ask for input | `ui.openPanel` supports a dialog, fullscreen panel, popover and automatic small-screen presentation. [Shared controls](shared-controls.md) provide native inputs. | Person lookup requires `members.read`. Relationship pickers require `notes.read`. A custom panel cannot replace a privileged confirmation. |
| Offer a command | Register the handler with `commands.register`. Declare a palette entry, shortcut, editor toolbar or slash action, note or list menu, header or export action. The editor groups actions by first appearance and sorts by `order` within a group. | Host checks the target when the command runs. [Context menus](context-menus.md) need `notes.read` for folders, collections or tags, `workbench.read` for a sidebar and both for desktop tabs. Use a regular command for web and mobile tab actions. |
| Add workspace actions | [All Docs](all-docs.md), `documentHeader.register`, [native previews](native-previews.md) and [native commands](native-commands.md). Narrow headers group actions. | Reading notes needs `notes.read`, changes need `workspace.write` and navigation needs `workbench.navigate`. Check availability before showing a command. |
| Extend editing | [Input rules and transfer](editor.md), [suggestions](editor-suggestions.md), [block extras](native-block-extras.md), [editor instances](editor-instances.md) and [canvas actions](canvas-actions.md). Declare block, inline and embed schemas during configuration. | Suggestions require `editor.suggest`, `notes.read` and `workspace.write`. Editor observation and canvas actions require `editor.observe` and `notes.read`. Check separate export rights before offering an export. |
| Display database content | Declare column types and views during configuration with `database-types`. Register [actions](database-actions.md) at activation. Use [database interaction](database-interaction.md) to reveal a cell or open a row. | `notes.read` and `editor.observe` are required for these interactions. Reveal without focus where mobile editing is disabled. |
| Draw over a rendered page | `viewer.pdf.overlay` receives page geometry and an updated transform. Draw into your own layer. | [PDF interaction](pdf.md) requires `pdf.read` and `notes.read`. Annotation changes require `workspace.write` and current document editing rights. |
| Offer [mobile actions](mobile-actions.md) | `mobile.registerAction` exposes navigation, quick-create, share and selection actions in the mobile client. | These require `workbench.navigate`, `workspace.write`, `notes.read` or `notes.read` with `editor.observe` respectively. Use standard command placements on desktop. |
| Provide a settings destination | [Dedicated sections](settings-pages.md) use `settings.registerSection` and `settings.open`. | Require `settings.open`. The automatic `settings` slot and plugin manager are available only in development builds. |

Registration order can depend on activation timing. Keep each contribution
usable beside others in any order. Never locate a neighbor by its position.
Where an API has no ordering field, let the host choose placement. Check
`ctx.env.supports` and the required grants for each operation. Connected
data needs fresh rights even when the mount itself can run offline.

## Return focus to a toolbar

Declare an `app.sidebar` slot in the manifest and call this helper during
activation. Both buttons belong to the same keyboard group. Set the
localized strings in the package's language files.

```ts
import type { FocusBookmark, PluginContext } from "@hashieh-ext/api";

export function sidebarTools(ctx: PluginContext) {
  if (!ctx.env.supports("accessibility")) return;
  return ctx.ui.slots.register("app.sidebar", element => {
    const mark = document.createElement("button");
    const back = document.createElement("button");
    mark.type = back.type = "button";
    function labels() {
      mark.textContent = ctx.i18n.t("mark");
      back.textContent = ctx.i18n.t("return");
    }
    labels();
    const group = ctx.ui.keyboardGroup(ctx.i18n.t("tools"), [mark, back]);
    const language = ctx.i18n.onDidChange(() => {
      labels();
      group.element.setAttribute("aria-label", ctx.i18n.t("tools"));
    });
    let point: FocusBookmark | undefined;
    mark.onclick = () => {
      mark.focus();
      point?.dispose();
      point = ctx.ui.rememberFocus();
    };
    back.onclick = () => {
      point?.restore();
      point = undefined;
    };
    element.append(group.element);
    return {
      dispose() {
        point?.dispose();
        language.dispose();
        group.dispose();
        mark.onclick = back.onclick = null;
      },
    };
  });
}
```

An [accessible toolbar](accessibility.md) has one tab stop. Horizontal
arrows follow its computed writing direction. Use normal buttons for Enter,
Space and touch. A bookmark is single-use. Respect a failed restoration
and leave the user's current focus alone. In the shared mobile sheet only
your own live keyboard group can restore one. The sheet grants no access
to a host decision, another package's toolbar or a live announcement.

## Keep mounts independent

A mount receives an element and current props. A synchronous `update`
can change them in place and preserve focus, text selection and scroll.
Return `false` to request a new mount. Missing or failed updates also
cause a remount. Clean up timers, observers, event handlers, subscriptions
and pending requests in `dispose`. Avoid global state keyed only by view ID.
Use workspace-specific data and a fresh bookmark after navigation.

Disposing a registration removes that contribution. Unloading the package
releases all of its registrations. A change to a configured schema can
require a full restart. Do not rely on a mounted control surviving a
workspace change, permission loss, app shutdown or a restart.
