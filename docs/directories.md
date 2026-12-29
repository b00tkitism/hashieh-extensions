# Remember a read-only folder

Use the SDK 1.1.0 feature `directories` and the separate `files.directory` grant. Check the feature before using `ctx.directories`. Some devices can pick files but cannot remember a folder. On those devices the API rejects with `unavailable`. Keep your ordinary file picker available.

Call `request` directly from a click, key or tap. The operating system asks for a folder. The host then names the extension, workspace, folder and any previous selection and asks for a decision. Cancellation returns `null` and leaves the previous selection unchanged. An unanswered system picker times out after two minutes. An abort signal discards any later answer.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function chooseFolder(ctx: PluginContext, ws: Workspace, signal: AbortSignal) {
  if (
    !ctx.env.supports("directories") ||
    !ctx.permissions.has("files.directory")
  ) return;
  const selected = await ctx.directories.request(ws, { signal });
  if (!selected) return;
  const page = await ctx.directories.list(ws, selected.id, { limit: 25, signal });
  return { selected, page };
}
```

## Next visit

One selection is stored locally for this account, installation and workspace. It does not sync. Call `current(ws)` after startup. It returns `null` if nothing is remembered. If the device requires permission again, the result contains just the opaque ID and `"prompt"` or `"denied"`. Offer the chooser again on a user gesture. A local workspace works offline. A cloud workspace needs a current connection and fresh read and sync access. No retry is queued.

```ts
const directory = ctx.directories;
const selected = await directory.current(ws);
if (selected?.permission === "granted") {
  const page = await directory.list(ws, selected.id, { limit: 10 });
  const first = page.items[0];
  if (first) {
    const file = await directory.read(ws, selected.id, first);
    console.log(file.size);
  }
  const watch = await directory.onDidChange(ws, selected.id, event => {
    if (event === "changed") console.log("Refresh this page");
  });
  // Dispose when the view closes.
  watch.dispose();
}
```

Only immediate files with safe names are listed. Directories, paths, raw handles and write access stay private. Request 1–100 entries per page. Continue with `{ cursor: page.next }` while a cursor exists, even after an empty page. Each cursor works once and expires in 60 seconds. Keep at most four unfinished listings and four concurrent reads or queries. A listing may change during traversal. A detached file is limited to 32 MiB. The host checks the name, size and modification time. These checks cannot detect a same-size edit that preserves its timestamp. Relist on `stale` or `not_found`.

One watcher per selection combines changes into a refresh signal. Where native observation is missing the host compares file metadata every 15 seconds for folders with at most 512 entries. A larger folder can still be paged. `closed`, `permission_denied` and `unavailable` end observation. Account or workspace changes, disabling the extension and withdrawing permission dispose activity. Dispose a subscription or abort its signal to stop it yourself.

Call `forget(ws, id)` to remove one registration. Turning off `files.directory` in [Review access](publishing.md#review-access) invalidates the extension's saved choices on this device. Re-enabling requires a fresh selection. Uninstalling removes local records. Files on disk are never deleted. Bytes already delivered to a consumer cannot be recalled.
