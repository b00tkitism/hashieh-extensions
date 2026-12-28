# @hashieh-ext/api

The types and the small runtime of the AFFiNE extension SDK. A plugin imports
from here; everything else comes to it through the `context` of `activate`.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  ctx.commands.register("org.example.hello.run", () =>
    ctx.ui.notify("Hello"),
  );
}
```

`npm create hashieh-plugin org.example.hello` starts a plugin with a manifest,
a build and a test. Use the same exact version of `@hashieh-ext/api`,
`create-hashieh-plugin` and `@hashieh-ext/test-kit`, and name it as `sdkVersion`
in `affine-plugin.json`.

| Import | For |
| --- | --- |
| `@hashieh-ext/api` | All types, `mountReact`, `mountLit`, `defineElement`, `defineAITool`, `PluginError`, `AIError` |
| `@hashieh-ext/api/errors` | The error classes alone, for tests in Node |
| `@hashieh-ext/api/worker` | `serveWorker` and `serveWorkerHost` for `worker.ts` |
| `@hashieh-ext/api/affine-plugin.schema.json` | Completion and checks for the manifest |

React, React DOM, Lit, Yjs and Signals are optional peers. In the app the plugin
gets the app's own copies of them, so install the lowest version of each range
for its types.

Every member is documented beside its type. The guide in `docs/` of the SDK
repository explains the manifest, the editor, AI, testing, debugging and
publishing.
