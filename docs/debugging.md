# Debugging and testing

## While you write

Build the client with `AFFINE_DEVELOPMENT_PLUGINS=true` and
`AFFINE_DEPLOYMENT_PLUGINS` unset. Then `npm run dev -- --serve` sends each
build to a connected development client on the same computer. See
[developer mode](command-line.md#developer-mode) for desktop, Android and other
devices.

- **Breakpoints.** Builds of `dev` contain a source map. In the developer tools,
  look for `renderer.ts` under `affine-plugin://<your plugin ID>`. For Android,
  open `chrome://inspect` in Chrome on a computer that is connected to the
  device; this needs a debug build of the app.
- **Logs.** `ctx.log.info`, `warn` and `error` go to the console with the ID of
  your plugin.
- **Errors.** In that development client, **Settings → Plugins** keeps the last
  50 errors with their stacks. Use **Copy errors** to inspect them.
- **Slow code and leaks.** **Details → Performance** shows how long your
  commands, listeners and views take, and counts what is registered.
  `ctx.diagnostics.measure` adds series of your own.

Deployment clients omit these management panels. Use
[runtime diagnostics](runtime-diagnostics.md) for counts and timings, and
[Review access](publishing.md#review-access) for grants and activity history.

## Tests without the app

The [test kit](../packages/test-kit/README.md) runs the built plugin against the
real extension host, with notes, several devices, offline peers, permissions, a
simulated AI provider and a page to mount slots and views in.

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

test("the command greets", async (t) => {
  const lab = await createWorkspace();
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  await editor.runCommand("words.hello");
  assert.equal(editor.ui.notices()[0]?.text, "Hello");
});
```

The kit has no BlockSuite editor: try the views of your blocks, keys and input
rules in the app.

## Common problems

| What you see                              | Why                                                                     | What to do                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| A command or view is missing              | The manifest does not declare it, or the platform is not in `platforms` | `npm run doctor`                                                                            |
| Nothing happens until you use a command   | The plugin starts on its `activation` events                            | Add `onDoc` or `onStartup` if it must run earlier                                           |
| "Approval required" in a development client | The files or permissions changed | Review the package in the development client |
| The plugin is off after some starts | Startup protection detected repeated failures | Roll out a corrected package. See [failed starts](errors-and-versions.md#when-your-plugin-fails) |
| "Pending reload" in a development client | The plugin registers blocks or editor extensions | Reload the client before enabling it again |
| `permission_denied`, `missing_capability` | The capability is not declared, not granted or was taken away           | Declare it, and ask with `ctx.permissions.request`                                          |
| It works on one device only               | A value is in `storage.device` or `local`                               | Use `storage.user` or `workspace` to share it                                               |

## When a plugin breaks the app

Start the web app with `?plugins=off` or the desktop app with
`--disable-plugins` to skip plugins for that launch. On Windows, macOS and X11,
holding Shift at desktop startup also works. Safe mode leaves a deployment's
package selection intact. Rebuild and distribute a corrected client. Only a
development build offers disabling or removal in **Settings → Plugins**.
