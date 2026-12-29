# Run a native app command

Use `ctx.commands.native` when you need a predictable command ID, arguments
and result. Check `ctx.env.supports("native-commands")` first. The host offers
these IDs on every supported device. Availability depends on the active
workspace, platform, permissions and open dialogs.

| Command ID | Arguments besides `id` | Required grants | Result besides `id` |
| --- | --- | --- | --- |
| `workbench.open.v1` | `destination` | `workbench.navigate` and, for a specific tag or collection, `notes.read` | `status: "opened"` |
| `workbench.search.v1` | None | `workbench.navigate` | `status: "opened"` |
| `workbench.sidebar.v1` | `sidebar`, `visible` | `workbench.navigate` | `sidebar`, `visible` |
| `workbench.sidebarState.v1` | None | `workbench.read` | `navigation`, `tools` |

`list()` returns a fresh array of IDs and localized titles. Use the title as a
label, and the ID as the key. Commands discovered through the general
palette API can change between app versions. Passing a palette ID or
unknown version to this API yields `not_found`. Registering a command with
a similar name leaves native dispatch unchanged.

## Offer a search button

Call `availability` for the request you intend to run. Use the localized
`message` to explain a disabled control. Refresh it when the workspace,
grants or current view change. Probing leaves the app's UI untouched.
Run a command in response to a user action, such as a keyboard shortcut
or a tap. Each run checks access and the target again.

```ts
import type {
  NativeCommandRequest,
  PluginContext,
  Workspace,
} from "@hashieh-ext/api";

export async function searchControl(
  ctx: PluginContext,
  workspace: Workspace,
  signal: AbortSignal,
) {
  if (!ctx.env.supports("native-commands")) return;
  const native = ctx.commands.native;
  const request = { id: "workbench.search.v1" } as const satisfies NativeCommandRequest;
  const title = native.list().find((item) => item.id === request.id)?.title;
  if (!title) return;
  const state = await native.availability(workspace, request, { signal });
  if (!state.available) return { title, disabled: true, reason: state.message };
  return {
    title,
    disabled: false,
    async activate() {
      const result = await native.run(workspace, request, { signal });
      return result.status;
    },
  };
}
```

Search opens the global palette on desktop and the search page on phones.
The user types in the app. The command accepts no query and returns no
terms or results. Repeating it preserves an existing query. On mobile,
a plugin sheet covering the page closes when the command runs. Back
returns to the previous page after a single press.

## Pages and sidebars

Use a [workbench destination](workbench-navigation.md) to open All Docs,
Trash, Tags, Collections, or a specific tag or collection by ID. The host
rejects paths, URLs and extra fields. Opening a page succeeds when the
active pane accepts the destination. Content may still be loading.

Set `sidebar` to `"navigation"` or `"tools"`, and pass a boolean for
`visible`. Repeating the same request keeps the panel in that state.
The read command returns both persistent visibility flags. Temporary
hover previews leave those flags unchanged. Mobile layouts report
`unavailable` for both sidebar commands.

## Access, cancellation and errors

A local workspace supports offline use. A connected workspace needs a
live account with read and sync access. Tags also need workspace property
access. Collections need property and organization access. Read-only
members with the required rights can use these commands. Shared pages
and guests without workspace access are excluded.

The SDK rejects malformed arguments with `invalid`. Handle errors from
`run` even after a successful probe. A pending action can expire if the
user changes the active pane, navigates, revokes a grant, switches accounts
or closes the workspace. A pending confirmation or preview can make an
action `unavailable`. Resizing a sidebar or using another picker can make
the command `busy`. Check again once the user finishes. A disconnected
cloud workspace can report `offline`, and the request times out after
ten seconds.

Pass a signal to cancel before dispatch. The newest pending page or search
request from an extension supersedes its earlier one. Sidebar changes
supersede pending changes for the same panel. These rules also apply to
direct calls via `ctx.workbench`. Probes and reads leave pending actions
alone. A completed page or layout change remains in the app when the
extension stops.
