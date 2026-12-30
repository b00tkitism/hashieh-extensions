# The plugin manifest

`affine-plugin.json` tells the host what a plugin is and where it appears. [`Manifest`](../packages/api/types/manifest.d.ts) documents every field. For completion and checks in your editor, start the file with:

```json
{ "$schema": "./node_modules/@hashieh-ext/api/affine-plugin.schema.json" }
```

Unknown fields are errors at every level, in the CLI and in the host. Run `hashieh-plugin doctor` to see all problems at once. It also reads the settings and locale files the manifest names, checks activation events and shortcuts, and warns when a declared command or slot does not occur in the source. It never runs your code.

## IDs

Command, slot, view and AI tool IDs start with the plugin ID or its last segment, followed by a dot. `org.example.words` can declare `words.count` or `org.example.words.count`.

Slots, views and tools are kept per plugin, so two plugins can use the same ID. Command IDs and inline attributes are shared by all plugins. Two authors can pick the same last segment and then the same command. If two commands conflict, the host skips the second plugin. Resolve the conflict before deployment. This does not count as a failed start. If the first plugin cannot load, the second runs in its place. Doctor reports the conflict for the folders you pass, and the marketplace refuses to publish both, unless their platforms or `engines.affine` ranges never meet. Use the full plugin ID to rule it out.

Renaming a command after a release breaks plugins that call it with `ctx.commands.execute`.

## Slots

| `slot` | Where | On mobile | Props |
|---|---|---|---|
| `app.sidebar` | Main sidebar, above Favorites | Plugins sheet | None |
| `doc.sidebar` | A tab beside a note, named by `title` | Plugins sheet of that note | `docId`, `workspaceId` |
| `settings` | [Development builds](publishing.md#development-builds) only, in Settings → Plugins | Same | None |
| `viewer.pdf.overlay` | Over each rendered page of a PDF | Same | `blobId`, `page` (from 0), `width`, `height`, `transform` |

These are all the slots. None exists on the Edgeless canvas. Use editor commands, `ctx.canvas` or `ctx.ui.openPanel` there.

```json
"contributes": {
  "slots": [{ "id": "words.panel", "slot": "doc.sidebar", "title": "Words" }]
}
```

```ts
ctx.ui.slots.register("doc.sidebar", (el, { docId, workspaceId }) => {
  el.textContent = ctx.docs.title({ id: workspaceId }, docId) ?? "";
  return { dispose: () => el.replaceChildren() };
});
```

Registering by slot name gives the mount typed props from `SlotProps`. If you declare several entries for one slot, register each by its `id` and name the slot as a type argument: `register<"doc.sidebar">("words.panel", …)`. The app starts your plugin when it shows a slot that you declared, so an entry in the main sidebar is there from the beginning. When a prop changes, the host calls the view's `update` with all props, and the view keeps its state. Without `update`, it disposes the view and mounts it again. `mountReact` and `mountLit` implement `update`. See [the mount types](../packages/api/types/mount.d.ts).

## Views

A view is a page or tab of your own, with a title and icon. Slots suit small additions; use a view for anything with its own state.

```json
"contributes": {
  "views": [
    { "id": "words.board", "title": "Word board" },
    { "id": "words.chat", "title": "Word chat", "location": "sidebar", "keepMounted": true }
  ]
}
```

```ts
ctx.ui.views.register("words.board", (el, { params, view }) => {
  el.textContent = params.word ?? "All words";
  view.setTitle(params.word ?? "");
  return { dispose: () => el.replaceChildren() };
});
ctx.ui.views.open("words.board", { params: { word: "note" } });
```

A `main` view has an address that contains its `params`, so Reload, Back and copied links work. A link to it in a note opens it in place, like a link to a note. So does a `target="_blank"` link in your own interface, unless your code calls `preventDefault()`. A `sidebar` view is a tab beside each note, and each pane of a split view has its own. It receives the next note through `update`, and with `keepMounted` it also stays alive behind other tabs, so drafts and streams go on. On mobile, the Plugins button on every page lists main views, and in a note also sidebar views. See [the view types](../packages/api/types/views.d.ts).

## Commands in the editor

`editor.surfaces` says where the editor offers a command: `toolbar` (a button over
selected text), `more` (an entry in the More menu of that toolbar), `slash` and
`mobile` (the bar over the keyboard). Name each once, and take `toolbar` or
`more`, not both, or the manifest is rejected with "Duplicate editor placement".
The same rules apply to `commands.add`.

## Commands for several blocks

A command is offered for one block at a time, unless it sets `multiple`. Its handler then always gets a list. `group` and `order` arrange commands, and `description` is a second line in the slash menu.

```json
{
  "id": "words.color",
  "title": "Color",
  "editor": {
    "surfaces": ["toolbar", "slash", "mobile"],
    "multiple": true,
    "group": "Words",
    "order": 1,
    "description": "Mark words with a color",
    "write": true
  }
}
```

`commands.present` shows the state of a command, or a menu of choices. The handler gets the ID of the choice as its second argument. Presenters only work in an active plugin, so add `onDoc` to `activation`:

```ts
import type { Selection } from "@hashieh-ext/api";

ctx.commands.present("words.color", (targets) => ({
  active: targets.some((at) => colorOf(at)),
  items: colors.map(({ id, title }) => ({ id, title })),
}));
ctx.commands.register("words.color", (targets, choice) => {
  for (const at of targets as Selection[]) setColor(at, choice as string);
});
```

`commands.add({ id, title, run })` adds commands that depend on the user's data, such as one for each template. They appear in the palette, and can have shortcuts and an `editor` part too. See [the command types](../packages/api/types/commands.d.ts).

## Menus for notes

`menus` puts a command in AFFiNE's own menus: `doc.header`, `doc.menu`, `docs.context` and `app.export`. The handler gets the notes the menu was opened for. On small screens one menu stands for several of these places. It lists a command once, with the first of them as `menu`.

```json
{ "id": "words.report", "title": "Word report", "menus": ["docs.context"], "docs": { "multiple": true } }
```

```ts
import type { DocsTarget } from "@hashieh-ext/api";

ctx.commands.register("words.report", async (arg) => {
  const target = arg as DocsTarget | undefined;
  for (const id of target?.docIds ?? []) {
    const doc = await ctx.docs.get({ id: target!.workspace }, id);
  }
});
```

Without `docs.multiple`, the command is left out when several notes are selected. With `docs.write`, it is disabled when the user cannot edit one of them. `commands.presentMenu` changes the label or leaves the command out. The palette runs the same command without a target. See [the command types](../packages/api/types/commands.d.ts).

## Published pages

A compatible renderer in the reader's client can display a custom block on a published note. Other readers see the block's fallback text. When `ctx.env.shared` is true, render from the read-only note. The workspace's private files, collections and settings are unavailable. `ctx.docs.open` leads to another published note. See [the context types](../packages/api/types/context.d.ts) and [workspace policy](workspace-extension-policy.md).

## Activation

Running a declared command, showing a declared slot or view, or calling a [declared AI tool](../AI.md#declare-tools-in-the-manifest) always activates its plugin. Other events are `onStartup`, `onWorkspace`, `onDoc`, `onSlot:<slot name or own slot ID>`, `onBlock:<flavour>`, `onCommand:<command ID>` and `onAITool:<own tool ID>`. To follow a command or block of another plugin, declare that plugin as a dependency. AFFiNE's own names, such as `affine:paragraph`, need no declaration.

**`activate` has 10 seconds.** Three consecutive code failures or timeouts can stop the same revision from starting. See [startup recovery](errors-and-versions.md#when-your-plugin-fails). It works on your desk, then fails on a phone with a slow or lost connection, if `activate` waits for a server:

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function activate(ctx: PluginContext) {
  await login(ctx); // Wrong: offline, the plugin never starts.
  await firstSync(ctx);
  ctx.commands.register("words.sync", () => firstSync(ctx));
}
```

Register first, and start the network work without waiting for it:

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  ctx.commands.register("words.sync", () => firstSync(ctx));
  void login(ctx)
    .then(() => firstSync(ctx))
    .catch((error) => ctx.log.warn("First sync failed", error));
}
```

Keep what `activate` does await, such as opening `storage.local`, short. `ctx.signal` aborts when the plugin stops, so pass it to what runs on.

## Startup

A start waits for as little of your plugin as it can. It imports the code before the app opens only if the plugin declares `blockFlavours` or `inlineAttributes`, exports `configure` or `migrateSettings`, or has nothing that would activate it. Any other plugin is imported at its first activation, once it has run on the device and shown what it exports. A start that is still waiting for files or an import after a few seconds opens without the plugin, which then runs after a reload. If the code of a plugin that was left for later cannot be read, the user is told, and AFFiNE tries again after a while, when the connection comes back, and when the plugin is next used.

Put large files under `assets/` that not every run needs into `lazyAssets`. The deployment bundle includes these files. Startup skips them. Load each one on demand with [`ctx.readAsset`](../packages/api/types/assets.d.ts).

## Shortcuts

Write modifiers first, then a character or other [`KeyboardEvent.key`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/key) in any case, or an exact [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code): `$mod+Shift+KeyY`. `$mod` is Command on Apple devices and Control elsewhere. The other modifiers are `Shift`, `Alt`, `Control` and `Meta`. Separate the presses of a sequence with a space: `g KeyI`.

A shortcut works only in a note if its command declares `editor.write`, `editor.flavours` or `editor.selection`, and everywhere otherwise. `keybindingScope` (`editor` or `app`) overrides this. The command's rules hold either way.

On macOS, Option with a letter, digit or punctuation key types another character. A shortcut such as `Alt+KeyY` needs Command as well there, in either scope, and the palette shows it so. Write `$mod+Alt+KeyY` to have one combination everywhere. Name punctuation keys by their code, such as `$mod+Alt+Slash`.

One press runs one command. AFFiNE's own shortcuts come first, then those the user chose, then the plugin that was there first. A shortcut that lost does nothing. In a [development build](publishing.md#development-builds), the command list in **Settings → Plugins** identifies conflicts and lets you change or remove bindings. In a deployment, users can manage active [system shortcuts](system-shortcuts.md) in [Review access](publishing.md#review-access). The in-app keybinding editor is exclusive to development builds. To stay clear of AFFiNE's shortcuts, avoid `$mod` with a single letter, and `$mod+Shift` or `$mod+Alt` with a digit. `hashieh-plugin doctor` warns about keys that AFFiNE, a browser or the system already uses. If you change the default in an update, keys that the user chose stay.

## Permissions

`capabilities` lists what the plugin cannot work without. Required grants start enabled unless the user has refused them. In deployments, users can revoke even a required grant in [Review access](publishing.md#review-access). Check permissions before use and handle `permission_denied`.

SDK 1.1.0 adds [separate permissions](access.md). Use `notes.read` for the [accessible note catalog](access.md#wait-for-the-available-notes). `access.read` covers workspace roles and policy. Member roles also need `members.read`. Use `grants.read` with `members.read` to inspect note access. Add `grants.manage` to request direct role changes. `docs.delete` together with `workspace.write` lets the plugin request a fresh confirmation for one trashed note. `links.read` reads publication state. Add `links.publish` to request publication, display changes or revocation and `links.copy` to ask the host to copy a public URL. For note history, combine `history.read` with `members.read`. Add `history.restore` and `workspace.write` to request a confirmed restore. For pending membership, combine `membership.read` and `members.read`. Add `membership.invite` to request email invitations or `membership.manage` for approvals, dismissals, removals and role changes. For workspace invitation links, `invites.read` shows link status. Add `invites.manage` for creation, replacement and revocation or `invites.copy` for a clipboard request. Use `inbox.read` for notification titles, sender IDs, counts and navigation in the active workspace. Add `inbox.write` to mark individual notifications read. Native mentions require `mentions.notify` and `members.read` in addition to the relevant write permission. Comment mentions also need `comments.read`. The host asks before notifying anyone. Each request still requires the corresponding account rights.

`optionalCapabilities` lists what only some people need. Those start switched off. Ask when the user chooses such a feature:

```ts
button.onclick = async () => {
  if (await ctx.permissions.request("ai.generate")) startDraft();
};
```

`hosts` lists the servers that `ctx.net` may contact: `api.example.org`, `*.example.org` for its subdomains but not itself, and `files.example.org:8443` for another port than 443 or 80. `*` stands for servers that the user enters. The host then asks about each one when the plugin first contacts it. Without `hosts` it asks about every server. Review new destinations and grants before bundling an update. A previous refusal still applies if the update explicitly names a previously refused server. See [network.md](network.md).

The host checks these declarations at SDK boundaries. Renderer plugins run with the rights of the app. Deploy only trusted code.

## Changelog

`changelog` is text for this release, or a list with one entry per release:

```json
"changelog": [
  { "version": "1.3.0", "date": "2026-05-02", "notes": "Counts Chinese words." },
  { "version": "1.2.0", "notes": "Settings moved to each workspace.", "breaking": true }
]
```

The development client’s update dialog shows only entries after the approved version. Each entry holds up to 2,000 characters, and all of them together 20,000.

## Updates

A [deployment build](publishing.md#deployment-builds) supplies the selected packages automatically. Upgrades and rollbacks require a new client rollout. Set `engines.affine`, `platforms` and `sdkVersion` accurately so the client can select a compatible release. Existing data can outlive the package that wrote it.

Only a development client offers manual update review under **Settings → Plugins**. There you can approve or keep a release. A pending update can pause dependent plugins.

`ctx.plugin.activationReason` tells you why the plugin starts: `install`, `update`, `rollback` or `startup`. After an update or a rollback, `ctx.plugin.previousVersion` is the version that ran before:

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  if (ctx.plugin.activationReason === "update") showNews(ctx);
}
```

**Settings from older versions.** A saved value that the schema rejects reads as its default, or as the value from an older `settingsVersion`, and stays saved until that setting changes. Versions of your plugin share their settings, also with other members of a workspace, so you can add settings freely.

Raise `settingsVersion` in the manifest, which is 1 by default, only when an older version could not read the new settings any more, for example because one gets another type or name. Then export `migrateSettings`, which gets the older number. It must not be async:

```json
"settingsVersion": 2
```

```ts
import type { PluginModule } from "@hashieh-ext/api";

export const migrateSettings: PluginModule["migrateSettings"] = (values, previousSettingsVersion) =>
  typeof values.size === "string" ? { ...values, size: Number(values.size) } : values;
```

- It runs once for each older format with saved settings. `values` has only what users changed in that format. For each setting, the result from the newest format counts.
- Leave out what is missing in `values`: the schema supplies the default, and a value from you would hide what users saved in an even older format.
- The result is not saved. It counts for each setting until somebody changes that one in the new format. Until then, changes by members with the older version still arrive.
- An older version keeps its own settings and never sees those of the new format. The same holds after a rollback. In development builds, the workspace form warns when other members have a newer version.
- One setting is the unit of a change. If two members change the same one, the last change counts, so make things that people change separately settings of their own.

#### Editing one preference

Use `ctx.settings.edit` for a non-secret schema key when a draft can stay open while other people work. The default destination is the current account on this device. Choose `"workspace"` explicitly to share a value with all workspace members. These are separate destinations. A personal value never changes a shared limit or grants access.

```ts
if (ctx.env.supports("preference-edits")) {
  const draft = ctx.settings.edit("density");
  if (draft.source === "user") draft.reset();
}
```

A draft has a snapshot `value` and a `source` of `"user"`, `"workspace"`, `"default"` or `"unset"`. Use `draft.set(value)` to save once or `draft.reset()` to remove that key's override, including a value migrated from an older format. Validation still applies. If a required key has no usable default, supply a value. Reset follows future schema defaults. A workspace write requires `workspace.write` and current native write access. Credentials stay in `ctx.secrets`.

If the account, selected workspace, effective value or source changed, or a draft already succeeded, reopen the draft after a `stale` error and let the user reconcile it. Other keys survive. The comparison sees changes already received by this client. Disconnected edits to the same key still follow the normal Yjs merge rules. A change back to an identical value and source before the comparison is indistinguishable from no change. Use connected record revisions for authoritative shared decisions. The simple `get` and `set` operations remain available for immediate updates.

**The settings form.** Register a [named section](settings-pages.md) for personal, non-secret fields in a deployment. The schema alone creates no settings tab. Development builds also offer the full form. The host checks input against the schema and shows errors at each field. Besides JSON Schema's own keywords it understands:

| In a property | Effect |
| --- | --- |
| `title`, `description` | The label and the help below the field |
| `enum` with `enumNames` | A menu. `enumNames` has the text for each value, in the same order |
| `minimum`, `maximum`, `minLength`, `maxLength`, `pattern` | Checked, with a readable message. Describe a `pattern` in `description` |
| `"format": "multiline"` | A text area. Other strings have a single line |
| `"format": "date"` | A date picker. The value is `YYYY-MM-DD` |
| `"format": "color"` | A color picker. The value is `#rrggbb` |
| `"format": "secret"` | A masked field in the full development form. Named sections exclude secrets. |

A `required` yes/no setting or text without a `default` starts as `false` or an empty text, in the form and in `ctx.settings`, and is saved only when somebody changes it. If the schema rejects an empty text, for example with `minLength`, the setting is missing until the user enters one. Clearing a field gives the setting its `default` back, also if a later version has another one. A text is different: an emptied text field saves an empty text.

A secret needs the `storage` capability, `"type": "string"` and no `default`. The form never shows the saved value. Read it with `await ctx.secrets.get("apiKey")`, where `apiKey` is the name of the property, and use `ctx.secrets.onDidChange` to hear about a new one. It is never synced, not offered in the workspace settings, and `ctx.settings` does not have it. Of the other keywords only `required` applies to it. If a string of an older version becomes a secret, ask for it again: the old text is hidden and removed with the next save.

Older hosts show every string as plain text and save a secret like other settings. Check `ctx.env.supports("settings-formats")` before you ask for one there.

For records, use the `migrate` function of [local storage](../README.md#stable-patterns-in-the-seven-plugins). Check `ctx.env.supports("update-lifecycle")` if older hosts matter to you.

## Translations

`locales` lists one JSON file of strings for each language, the fallback first:

```json
"locales": { "en": "locales/en.json", "fa": "locales/fa.json" }
```

A whole string such as `"%title%"` then stands for the key `title` in the user's language: the plugin's name, description and changelog, the titles, aliases and descriptions of commands, the titles of slots and views, and `title`, `description` and `enumNames` in the settings schema. Read other texts with `ctx.i18n.t("key", { name })` and draw your views again in `ctx.i18n.onDidChange`, which is also called when a language file that was slow at startup arrives. Doctor reports a key that the first language lacks, and warns about one that another lacks. Hosts without `ctx.env.supports("i18n")` show `%title%` as written.
