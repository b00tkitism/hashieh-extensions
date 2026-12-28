# Debugging and testing

## While you write

`npm run dev -- --serve` sends every build to AFFiNE on the same computer. See
[developer mode](command-line.md#developer-mode) for desktop, Android and other
devices.

- **Breakpoints.** Builds of `dev` contain a source map. In the developer tools,
  look for `renderer.ts` under `affine-plugin://<your plugin ID>`. For Android,
  open `chrome://inspect` in Chrome on a computer that is connected to the
  device; this needs a debug build of the app.
- **Logs.** `ctx.log.info`, `warn` and `error` go to the console with the ID of
  your plugin.
- **Errors.** The row of the plugin in **Settings → Plugins** keeps the last 50
  with their stacks. **Copy errors** is what to ask users for.
- **Slow code and leaks.** **Details → Performance** shows how long your
  commands, listeners and views take, and counts what is registered.
  `ctx.diagnostics.measure` adds series of your own.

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
| "Approval required"                       | The files or permissions differ from what the user approved             | Install or update again                                                                     |
| The plugin is off after some starts       | `activate` threw or took more than ten seconds three times              | Fix it, then turn it on. See [failed starts](errors-and-versions.md#when-your-plugin-fails) |
| Turned off, but still "pending reload"    | It registers blocks or editor extensions                                | Reload the app before you turn it on again                                                  |
| `permission_denied`, `missing_capability` | The capability is not declared, not granted or was taken away           | Declare it, and ask with `ctx.permissions.request`                                          |
| It works on one device only               | A value is in `storage.device` or `local`                               | Use `storage.user` or `workspace` to share it                                               |

## When a plugin breaks the app

Open the web app with `?plugins=off` at the end of the address. In the desktop
app, hold Shift while it starts. No plugin runs then, and **Settings → Plugins**
can turn one off or remove it.
