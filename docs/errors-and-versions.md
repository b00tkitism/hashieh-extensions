# Errors and versions

## Errors

The host reports failures as `PluginError`. Branch on `code`. Message text is for people and can change in any release.

```ts
import { PluginError, type LocalCollection } from "@hashieh-ext/api";

export async function save(items: LocalCollection, next: string) {
  const current = await items.get("draft");
  try {
    await items.commit([
      { key: "draft", expected: current?.revision ?? null, value: next },
    ]);
    return "saved";
  } catch (error) {
    if (!(error instanceof PluginError)) {
      throw error;
    }
    switch (error.code) {
      case "conflict":
        return "changed in another tab";
      case "quota":
        return "storage is full";
      default:
        throw error;
    }
  }
}
```

| Code                 | Meaning                                                      | Usual reaction                            |
| -------------------- | ------------------------------------------------------------ | ----------------------------------------- |
| `disposed`           | The plugin was disabled, updated or removed                  | Stop                                      |
| `missing_capability` | The manifest does not declare the capability                 | Fix the manifest                          |
| `permission_denied`  | The user or host does not allow this now                     | Explain, then wait for the user           |
| `read_only`          | The document, canvas, item or workspace cannot be changed    | Offer reading only                        |
| `closed`             | The document, view, session or workspace is no longer open, or the plugin you called stopped | Acquire a new handle, or check `plugins.status` |
| `not_found`          | No such document, block, element, command or asset           | Remove the reference or skip it           |
| `not_downloaded`     | The content is not on this device yet                        | Wait for sync. Do not treat it as deleted |
| `stale`              | The target changed since you read it                         | Read it again                             |
| `conflict`           | A newer saved revision, or another item, prevents the change | Read it again and merge                   |
| `quota`              | Storage on this device, or the account's allowance, is full  | Offer an export or cleanup                |
| `version`            | Saved data has a different format version                    | Open it with a migration                  |
| `busy`               | Too much is running                                          | Retry later                               |
| `limit`              | The input is larger than the host accepts                    | Send less                                 |
| `timeout`            | The work took too long                                       | Offer a retry                             |
| `offline`            | A connection is needed                                       | Retry when online                         |
| `unavailable`        | This client does not support it now, or an edit failed       | Hide or disable the action                |
| `invalid`            | Incorrect arguments or use                                   | Fix the plugin                            |

Show `error.message` to people. `String(error)` puts the class name first.

`retryAfterMs` gives a minimum wait when the host knows one. Later releases can add codes, so keep a default case.

`AIError` is a `PluginError` with its own codes, listed as `AIErrorCode`. `instanceof` works for errors from the host and from other plugins. You can throw `PluginError` from your own services and commands.

Some rejections are not a `PluginError`:

- Cancelled work rejects with the reason of the signal that stopped it, normally an `AbortError`. This includes work interrupted because its workspace closed or the plugin stopped.
- `canvas.open()` rejects with a `TimeoutError` when the canvas does not appear in time.
- `net.fetch` rejects with the error of a stream that you send as the body.
- A call that TypeScript rejects can also fail with the browser's own error, such as a `TypeError`.

In Node tests without React, import the classes from `@hashieh-ext/api/errors`.

`ctx.log` is the browser console with the plugin's ID before each message.

## When your plugin fails

The host logs every error your code throws once, with the plugin ID, version and phase, such as `activate`, `command:<id>`, `task:<name>` or `event:<name>`. In a [development build](publishing.md#development-builds), **Settings → Plugins** keeps the last 50 errors and their stacks under **Copy errors**. In deployments, use [runtime diagnostics](runtime-diagnostics.md) for counts and timings.

A plugin that throws or times out in `configure` or `activate` stops for this session. Three consecutive code failures or timeouts prevent another automatic start. A freeze, crash or reload can also trigger protection, including during the ten seconds after startup code returns. In deployments the hold is specific to the package revision. The host offers **Turn on and reload** at startup. Dismissing it leaves protection in place. A corrected revision gets a fresh start.

These do not count as failed starts, so let them reach the host instead of hiding them:

- A `PluginError` for a missing connection, permission, space or service, such as `offline`, `timeout` or `unavailable`, and an `AbortError`. A `timeout` counts if your own code ran for too long.
- A plugin you depend on that failed or is off. Yours waits, and starts when that plugin works again.

When the host stops the plugin, `ctx.signal` aborts. This can happen when workspace access changes, or when another window changes the installation in a development build.

## Versions

A manifest names one exact `sdkVersion`. Ranges are rejected. The host keeps an explicit list of the exact versions it supports, currently `1.0.0` and `1.1.0`. Declaring `access.read`, `docs.delete`, `grants.*`, `invites.*`, `membership.*`, `history.*` or `links.*` permissions, even as optional, requires `1.1.0`. See [workspace access, history, sharing and confirmed deletion](access.md) for server and device requirements.

- **An SDK release that only adds** to the contract gets a new version, and the host lists both. Plugins built for the older version keep loading without a new package or approval.
- **An SDK release that breaks** a documented promise removes the affected versions from the list. Use a compatible plugin release and roll out the updated client.
- **A plugin that names a newer version** than the host lists does not load. Users need a newer BetterAFFiNE.

Declare the oldest version whose guarantees you need, and check for the rest at run time:

```ts
if (ctx.env.supports("errors")) {
  // PluginError codes are available.
}
```

`ctx.env.sdkVersion` is the version your manifest declares. `supports(name)` describes the running host and returns `false` for unknown names.

| Feature            | Adds                                                                                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `secrets`          | `ctx.secrets`                                                                                                                                              |
| `auth`             | `ctx.auth`                                                                                                                                                 |
| `open-external`    | `ctx.ui.openExternal`                                                                                                                                      |
| `errors`           | `PluginError` codes on host failures                                                                                                                       |
| `access`           | `docs.access`, `DocHandle.onDidChangeWritable`, the `denied` scan status, and `signal` on `docs.get`, `docs.current`, `docs.readBlocks` and `search.query` |
| `workspace-roles` | `access.workspace`, `access.members` and `access.onDidChangeRoles` |
| `workspace-policy` | `access.policy`, `access.onDidChangePolicy` and `access.openPolicySettings` |
| `notification-inbox` | `inbox.page`, `unread`, `watchUnread`, `markRead` and `open` in the active workspace |
| `native-mentions` | `mentions.requestInsert` and `mentions.requestComment` with confirmation |
| `comment-details` | `comments.get`, `page`, `open`, `edit`, formatted bodies, multiple anchors and change types |
| `people-picker` | `people.search`, `resolve` and `pick` |
| `page-history` | `history.list`, `open`, `compare`, `requestRestore` |
| `membership-admin` | `membership.listPending`, `requestInvite`, `requestApprove`, `requestDismiss`, `requestRemove` and `requestChangeRole` |
| `invitation-links` | `invitationLinks.get`, `requestGenerate`, `requestRenew`, `requestCopy` and `requestRevoke` |
| `document-grants` | `documentAccess.list`, `onDidChange`, `requestGrant`, `requestChangeRole` and `requestRevoke` |
| `public-links` | `publicLinks.get`, `list`, `requestPublish`, `requestChangeMode`, `requestCopy` and `requestRevoke` |
| `permanent-deletion` | `docs.requestPermanentDeletion` with a single-use decision in the host |
| `search-index` | `docs.references`, pages, ranges and filters in `search.query`, `search.onDidChangeIndex`, and content providers with an `id`, a `version` and `invalidate` |
| `transactions`     | Rollback when a `transact` callback throws, its `undo` and `mergeKey` options, `inherit` in `replaceText` and `applyTextEdits`, and `setText` that edits only what differs |
| `change-events`    | `kind`, `source`, `self` and `transfers` on changes, `source` and `self` in `watchRecords`, and events for closed notes, titles and tags                   |
| `local-collections` | In `storage.local`: `collections`, `drop`, `persist`, `persisted` and options for `writer`. In a collection: `entries` and `onDidChange`. On a writer: `close` and revisions from `commit`. Rollback of a migration, and commits that never reject after saving |
| `update-lifecycle` | `plugin.activationReason`, `plugin.previousVersion`, `settingsVersion` in the manifest with the `migrateSettings` export, and defaults for saved settings that the schema rejects |
| `user-storage` | `ctx.storage.user` |
| `storage-transactions` | `transact`, `clear` and `canWrite` in `storage.device`, `storage.user` and `storage.workspace`, and `{local}` on their events |
| `storage-writable` | `onDidChangeWritable` of `storage.device`, `storage.user` and `storage.workspace` |
| `shared-text` | `doc.sharedText`, and `texts` on blocks that were read with their records |
| `settings-formats` | The formats, `enumNames` and messages of the settings form, and secrets from it |
| `unsaved-work`     | `ctx.ui.unsavedWork`                                                                                                                                       |
| `panel-drafts` | `draft` in the options of `ctx.ui.openPanel` and `ctx.ui.input` |
| `views` | `ctx.ui.views`, `contributes.views`, `onView` events, and a named tab for each `doc.sidebar` slot |
| `doc-menus` | `menus` and `docs` on commands, and `commands.presentMenu` |
| `editor-commands` | `multiple`, `group`, `order` and `description` in `editor`, `CommandState` and `refresh` in `commands.present`, `commands.add`, targets for `commands.available`, `kind` on selections, lists in `selection.set`, and `selection.rects` |
| `editor-input` | `ctx.editor`, and in `ui.decorateText` the line and its block, tones and looks per range, `supported` and `refresh` |
| `published-pages` | `env.shared`, and a read-only context on published notes |
| `doc-lifecycle` | `docs.create`, `duplicate`, `trash` and `restore`, and `docs.list` of Trash |
| `combined-search` | `search.query` with `prefer: "combined"` for direct device and server results merged on the device |
| `global-search` | `search.registerResultProvider` for independent results, filters, previews and reviewed action targets in global search |
| `find-in-page` | `find.start`, `next`, `previous`, `highlight`, `requestReplace` and desktop `showNative` |
| `note-backlinks` | `backlinks.show`, `page` and `open` for incoming links including database rows and cells |
| `document-outline` | `outline.page`, `current`, `watchCurrent` and `reveal` for heading navigation |
| `editor-preferences` | `appearance.preferences` and `requestPreference` for personal display settings across workspaces |
| `note-appearance` | `appearance.icons`, `get` and `update` for the shared note icon, width and whiteboard theme |
| `template-defaults` | `templates.defaults` and `requestDefaults` for personal page and journal choices |
| `template-application` | `templates.apply` to create a note from a template |
| `collection-rules` | `collections.rules`, `preview` and `updateRules` for native filters and manual selections |
| `property-layout` | `properties.layout` and `arrange` for native property order, display settings and filter operators |
| `ordered-favorites` | `favorites.page`, `add`, `move` and `remove` for personal sidebar favorites |
| `folder-links` | `folders.addLink` and `folders.removeLink` for notes, tags and collections |
| `document-catalog` | `docs.catalog` for ready, permission-checked pages of note metadata |
| `doc-metadata` | `docs.meta`, `docs.updateMeta`, `ctx.tags` and `ctx.properties`, and change events for all of these fields |
| `doc-links` | `docs.link`, `docs.parseLink`, and a place and mode in `docs.open` |
| `ai-tool-context` | The context that `run` of an AI tool receives, `network` and `dependsOn` on tools, tools that `contributes.aiTools` declares, and the permission `ai.tools.network` |
| `ai-review` | `ctx.ai.review`, tools with `propose-action`, `onSettled`, proposals without `outputSchema`, `documents` in a plan, and the operations for blocks, `doc.meta`, `canvas.frame`, `canvas.update` and `canvas.remove` |
| `ai-chat-surfaces` | `ctx.ai.openChat`, `scope` on AI tools, and `display` in what a tool returns |
| `doc-reads` | `docs.versions`, the options `records`, `flavours`, `since` and `requireContent`, and `version`, `Block.records`, `Block.custom` and `DocHandle.ready` |
| `workspace-info` | Name, kind, `open`, `shared` and `writable` on workspaces, and `workspaces.onDidChange` |
| `service-contracts` | `plugins.describe`, independent service versions, authorization of both participants, revocable export handles and bounded provider errors. |
| `record-references-live` | Authorized structured record references in search results and native previews. |
| `view-routes` | Validated owner-specific links and navigation for nested plugin views. |
| `record-file-transfers` | [Resumable private attachments](./record-archives.md#resuming-a-shared-transfer) with progress callbacks and a shared workspace file budget. |
| `record-write-limits` | [Write and receipt allowances](./record-quotas.md) and authorized usage for the current extension. |
| `record-archive-resume` | Linked imports with explicit identity mapping, resumable checkpoints and fresh destination access checks. |
| `record-custom-fields` | [Reviewed workspace fields](record-custom-fields.md) on connected, opted-in record types. Requires a compatible server. |
| `file-viewer-selection` | [Attachment viewer selection](./attachments.md#register-an-embedded-viewer) with live read checks and deterministic precedence. |
| `record-job-summary` | [Schedule counts and query timing](./record-jobs.md#queue-summary) for the current plugin. Queue data requires an authorized schedule and a compatible server. |
| `preference-edits` | [Read a preference, check for conflicts and reset one key](manifest.md#editing-one-preference) in the current account or workspace. |
| `plugin-services` | `plugins.invoke`, `provide`, `emit`, `on` and `activate`, `reason` in `ProviderStatus`, `provider` on errors, bytes and Blobs in calls, and `includeApp` in `commands.has` and `commands.list` |
| `permissions`      | `ctx.permissions`, `optionalCapabilities`, and `hosts` as a limit                                                                                          |
| `sockets`          | `net.connect`, `net.mode`, and `PluginError` codes from `net.fetch`                                                                                        |
| `blob-refs`        | `storage.blobs.retain`, `release` and `list`, the options of `put`, and error codes for uploads                                                            |
| `canvas-structure` | Frame `children`, partial canvas updates with `expected`, `canvas.removeElements`, the removal options and `canvas.orderFrames`                            |
| `modules`          | `env.modules`, and the React DOM, Lit and `std/gfx` entries in [shared modules](shared-modules.md)                                                         |
| `tasks`            | The second argument, `timeoutMs` and `priority` of `tasks.run`, `diagnostics.start` and `measureSync`, and `stalled`, `tasks`, `workers` and `resources` in snapshots |
| `schedules`        | `tasks.every` and `tasks.exclusive`                                                                                                                        |
| `worker-calls`     | `call` and `dispose` on workers, for `serveWorker`                                                                                                         |
