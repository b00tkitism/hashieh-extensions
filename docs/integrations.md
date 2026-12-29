# Native integrations

Use `ctx.env.supports("integrations")` on SDK 1.1.0 or later. This feature exposes the current workspace's native Calendar and Readwise connections. The host owns provider sign-in, tokens and transfer of highlights. The extension sees the connection state, the available native actions and the outcome of requests.

| Call | Extension grants | Result |
| --- | --- | --- |
| `status(ws, service, options?)` | `integrations.read` | `IntegrationStatus` for this user and workspace |
| `openSettings(ws, service, options?)` | `settings.open` | `{ status: "opened" }` when the app accepts navigation |
| `requestSync(ws, service, options?)` | `integrations.read`, `integrations.sync` and `workspace.write` | `"completed"` or `"cancelled"` for a reviewed Readwise import |

Each call accepts an optional `{ signal }`. The workspace must be open and private to its members. Cloud access requires a current signed-in member with permission to read and sync the workspace and read its settings. The host rechecks the account, workspace and permissions before returning a status or opening setup.

## Offer relevant controls

```ts
import type {
  IntegrationService, IntegrationStatus, PluginContext, WorkspaceInfo,
} from "@hashieh-ext/api";

export async function inspectIntegration(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  service: IntegrationService,
  signal: AbortSignal,
): Promise<IntegrationStatus | undefined> {
  if (!ctx.env.supports("integrations") ||
      !ctx.permissions.has("integrations.read") ||
      (service === "calendar" && ws.kind !== "cloud")) return;
  return ctx.integrations.status(ws, service, { signal });
}

export async function showSettings(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  status: IntegrationStatus,
  signal: AbortSignal,
) {
  if (!ctx.env.supports("integrations") || !status.settings ||
      !ctx.permissions.has("settings.open")) return;
  return ctx.integrations.openSettings(ws, status.service, { signal });
}
```

Read `status.connection` as `"configured"` or `"disconnected"`. A saved connection can still need reauthentication. Status checks do not contact Readwise or verify its token. `settings` describes availability of a native settings panel on this device. Open it from a visible, localized user action. Users make any changes themselves. Refresh status when they return.

- Calendar requires a cloud workspace. An enabled subscription selected for this workspace on an active account reports `"configured"` and `sync: "automatic"`. The native calendar manages refresh. Use the separate [calendar API](calendar.md) and `calendar.read` for availability.
- Readwise supports local and connected workspaces. A connection belongs to this workspace and, in the cloud, the active account. `sync: "review"` means the native manual import is supported for this configuration. The destructive overwrite strategy is unavailable through this API.
- Desktop and desktop web support native setup and review. Mobile supports status reads and reports `settings: false`. Readwise sync on mobile and unsupported actions report `"unavailable"`. Manual calendar sync is unavailable everywhere.

## Request a reviewed import

```ts
import type {
  IntegrationSyncResult, PluginContext, WorkspaceInfo,
} from "@hashieh-ext/api";

export async function reviewReadwise(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  signal: AbortSignal,
): Promise<IntegrationSyncResult | undefined> {
  if (!ctx.env.supports("integrations") ||
      !ctx.permissions.has("integrations.read") ||
      !ctx.permissions.has("integrations.sync") ||
      !ctx.permissions.has("workspace.write")) return;
  const state = await ctx.integrations.status(ws, "readwise", { signal });
  if (state.sync !== "review") return;
  return ctx.integrations.requestSync(ws, "readwise", { signal });
}
```

Call this from a user action. The host identifies the requesting extension, account and workspace. Declining this first prompt cancels before any provider contact. After approval, Readwise fetches highlights in the native review. The user can inspect the destinations, highlights and notes, deselect rows, confirm or cancel. Deleted and discarded items are excluded. The extension receives no highlights, notes, counts, destination IDs, account identifiers or credentials from these methods.

The current workspace must permit note creation. Appending to an already linked note requires fresh edit permission on that exact note. The host checks the connection, import settings and links again before writing. A missing or changed destination cannot silently turn into a new note. An existing item can be skipped according to the user's import settings or its last imported revision.

The app writes selected highlights and their notes as literal text paragraphs and applies the configured tags. It records the Readwise author, source link and creation and update timestamps as native document properties. Each written note keeps its private source association for later sync. This flow leaves the native import cutoff unchanged so unselected highlights can appear in the next review.

`"completed"` means the app processed the selection. It can include skipped items. Cancelling, stopping or losing access ends further writes. Already imported notes and their sync references remain. Refresh the native review before retrying. Never retry a write automatically.

The first confirmation expires after two minutes. The native review can run for up to ten minutes, with a 30-second limit per fetch. A review accepts at most ten pages, 2 MiB per page, 8 MiB total, 1,000 book entries and 1,000 highlight entries. An oversized or malformed response cannot be confirmed as a partial import.

On `busy`, close the current dialog before trying again. On `stale` or `permission_denied`, clear the old status and check the active workspace and grants. On `offline`, `timeout` or `unavailable`, offer a retry when connectivity or native support returns. No operation queues a background import.
