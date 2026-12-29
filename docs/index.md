# Writing a plugin

A plugin is a folder with a manifest, `affine-plugin.json`, and TypeScript that
runs inside the app on web, desktop, Android and iOS. [Deployment builds](publishing.md#deployment-builds)
include the selected packages for everyone. Users manage their grants in
[Review access](publishing.md#review-access). To connect to the local server
below, build a [development client](publishing.md#development-builds) with
`AFFINE_DEVELOPMENT_PLUGINS=true` and `AFFINE_DEPLOYMENT_PLUGINS` unset.

```sh
create-hashieh-plugin org.example.words words --template command
cd words
npm install
npm test
npm run dev -- --serve
```

`--template` also takes `react`, `lit`, `block`, `inline`, `view`, `ai` and
`internals`. Each one has a test that runs the built plugin against the real
extension host.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  ctx.commands.register("words.hello", () => ctx.ui.notify("Hello"));
}
```

Every member of the API is documented beside its type in
[`packages/api/types`](../packages/api/types).

## Guides

| Topic                                                                                                         | Where                                               |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Manifest, IDs, slots and their props, views, menus, activation, shortcuts, permissions, translations, updates | [manifest.md](manifest.md)                          |
| Text, keys, completions, pastes, decorations, blocks and inline tokens; mobile and input methods              | [editor.md](editor.md)                              |
| AI generation, chat tools, reviewed edits, server support, errors by code                                     | [AI.md](../AI.md)                                   |
| Reading roles and settings, reviewing grants, invitation links, public links or permanent deletion                                                   | [access.md](access.md)                              |
| Network access, sockets, webhooks, retries                                                                    | [network.md](network.md)                            |
| Keys, tokens and signing people in                                                                            | [credentials.md](credentials.md)                    |
| Errors, failed starts, versions and `env.supports`                                                            | [errors-and-versions.md](errors-and-versions.md)    |
| React, Lit, Yjs and the other modules that the app provides, and the internals tier                           | [shared-modules.md](shared-modules.md)              |
| Developer mode, source maps, logs, safe mode, tests                                                           | [debugging.md](debugging.md)                        |
| Catalogs, versions, signing, withdrawing a release                                                            | [publishing.md](publishing.md)                      |
| The CLI and the files of a plugin                                                                             | [command-line.md](command-line.md)                  |
| The test kit                                                                                                  | [packages/test-kit](../packages/test-kit/README.md) |

The [examples](../README.md#examples) are small plugins to copy, and the
[showcase](showcase.md) demonstrates SDK 1.0.0. The [access fixture](../test/fixtures/capability-consumer.ts)
uses the new public API in a disposable workspace.

## Limits to know first

- **Ten seconds to start.** `activate` is stopped after that, and a plugin that
  fails to start three times in a row stays off. Register commands, views and
  tools first, and start work that needs the network without awaiting it. See
  [Activation](manifest.md#activation).
- **Only `configure` registers blocks and schemas.** It runs before the app
  renders and cannot await.
- **Review renderer code before deployment.** It runs in the app with access
  to the page. SDK permission checks cannot isolate it.
- **Plugins cannot** run SQL, do OCR, add their own CSS or JavaScript snippets on
  behalf of the user or have a Node.js entry.

## Settings, styles and workers

**Settings.** Declare a JSON schema in `contributes.settings` and register a
[named section](settings-pages.md) for the personal fields to show. Read them
with `ctx.settings.get` and follow changes with `onDidChange`. Use
[`ctx.secrets`](credentials.md) for credentials. See
[tasks-sync](../examples/tasks-sync) and [the types](../packages/api/types/storage.d.ts).

**Styles.** `style.css` and CSS that you import apply while the plugin runs, to
the whole page, so prefix your class names or use a CSS module. Use the
`--hashieh-ext-*` variables, which follow the theme. See
[Files in a plugin](command-line.md#files-in-a-plugin) and the README.

**Workers.** Put code that would block the app into `worker.ts` and start it with
`ctx.createWorker`. It ends with the plugin; end it earlier when a view closes.

```ts
ctx.ui.views.register("words.index", (el) => {
  const worker = ctx.createWorker("dist/worker.js");
  return { dispose: () => worker.terminate() };
});
```
