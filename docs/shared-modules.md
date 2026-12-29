# Libraries that the app supplies

A renderer runs in the same page as AFFiNE. React, Lit, Yjs and a few other libraries must exist once in that page: a second React breaks hooks, a second Lit never updates, and a second Yjs stops documents from syncing. `hashieh-plugin build` therefore takes these imports from the app, also when a library in `node_modules` makes them. Everything else goes into your bundle.

## What you can import

| Package                | Versions     | Modules                                                                                                                                                                                                                                                                          |
| ---------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React                  | `^19.2.0`    | `react`, `react/jsx-runtime`, `react/jsx-dev-runtime`, `react/compiler-runtime`                                                                                                                                                                                                  |
| React DOM              | `^19.2.0`    | `react-dom`, `react-dom/client`                                                                                                                                                                                                                                                  |
| Lit                    | `^3.3.0`     | `lit`, `lit/decorators.js`, `lit/directive.js`, `lit/async-directive.js`, `lit/directive-helpers.js`, `lit/static-html.js`                                                                                                                                                       |
| Lit directives         | `^3.3.0`     | `lit/directives/<name>.js` with `async-append`, `async-replace`, `cache`, `choose`, `class-map`, `guard`, `if-defined`, `join`, `keyed`, `live`, `map`, `range`, `ref`, `repeat`, `style-map`, `template-content`, `unsafe-html`, `unsafe-mathml`, `unsafe-svg`, `until`, `when` |
| Yjs                    | `^13.6.21`   | `yjs`                                                                                                                                                                                                                                                                            |
| Signals                | `^1.8.0`     | `@preact/signals-core`                                                                                                                                                                                                                                                           |
| Zod                    | `^3.25.76`   | `zod`                                                                                                                                                                                                                                                                            |
| AFFiNE, internals only | With the app | `@toeverything/infra`, `@blocksuite/affine/ext-loader`, `@blocksuite/affine/std`, `@blocksuite/affine/std/gfx`, `@blocksuite/affine/std/inline`, `@blocksuite/affine/store`                                                                                                      |

Lit's other names work too: `lit-html`, `lit-element`, `@lit/reactive-element`, and their directives and decorators, such as `lit/decorators/property.js`. Packages like `@lit/context` and `@lit/task` are bundled and use the shared Lit.

React component libraries work, including those that use portals. Portals mount in `document.body`, outside your panel, so give them their own styles.

## Versions

- SDK 1.0.0 and 1.1.0 promise a version in the range above. A new major version of one of these libraries needs a new SDK version, so your plugin does not load on a host that has it.
- **Install the lowest version of a range** for its types. The build stops when another major version is installed. It warns when yours has a newer minor version, because not every supported app has those additions.
- `ctx.env.modules` lists the versions that run now, by import path. Check it before you use something newer than the range promises.
- AFFiNE's own modules change with every AFFiNE minor version. Limit them with `engines.affine`.

**Zod 4.** Schemas never cross the plugin API, so a second copy does no harm. Import `zod/v4` to bundle the one you installed. A dependency that brings its own Zod 4 keeps it. `zod/v3` is another name for the shared `zod`, whichever version you installed.

**Workers** run apart from the page. They bundle every library, in any version.

`import { sharedModules } from "create-hashieh-plugin/shared-modules.mjs"` gives the same table to a build of your own: a frozen object from import path to range. Read each module from `globalThis.__AFFINE_EXT__.modules[path]`.

## The internals tier

`configure` receives the stable adapters and the raw ones together. Register blocks with `registerBlock` and keep editing them through document handles, and add the rest with BlockSuite's own classes:

```ts
import type { InternalsConfigureHost } from "@hashieh-ext/internals";
import { KeymapExtension } from "@blocksuite/affine/std";
import { BaseTool, GfxControllerIdentifier } from "@blocksuite/affine/std/gfx";

class Stamp extends BaseTool {
  static override toolName = "org.example.stamp";
}

export function configure(host: InternalsConfigureHost) {
  host.registerBlock({
    flavour: "org.example.stamps:card",
    version: 1,
    defaults: { count: 0 },
    mount: (el, block) => {
      el.textContent = block.text;
      return { dispose: () => el.replaceChildren() };
    },
  });
  host.editor.registerView(["edgeless"], () => [
    Stamp,
    KeymapExtension((std) => ({
      "Mod-Shift-9": () => {
        std.get(GfxControllerIdentifier).tool.setTool(Stamp);
        return true;
      },
    })),
  ]);
}
```

`services` holds the classes of `DocsService`, `TagService`, `WorkspacePropertyService`, `JournalService`, `CollectionService`, `OrganizeService` and `WorkbenchService`. A class is the key that finds the running service:

```ts
import type { InternalsContext } from "@hashieh-ext/internals";

export function activate(ctx: InternalsContext) {
  ctx.commands.register("stamps.file", () => {
    const { DocsService, OrganizeService } = ctx.services;
    const doc = ctx.framework.get(DocsService).createDoc({ title: "Stamps" });
    const { rootFolder } = ctx.framework.get(OrganizeService).folderTree;
    rootFolder.createFolder(doc.title$.value, rootFolder.indexAt("after"));
  });
}
```

- They need an open workspace. Without one, `get` throws a `PluginError` with the code `unavailable`. The same code means that a service could not start. Call `get` each time, because another workspace has other instances.
- They skip the capability checks of the stable API and can change with every AFFiNE minor version. Use `ctx.docs`, `ctx.workspaces` and `ctx.storage` where they are enough.
- Only the members in [`services.d.ts`](../packages/internals/services.d.ts) are checked when AFFiNE changes.

Add a service of your own to a scope, and each workspace or page has an instance of it. `framework.scopes` has `WorkspaceScope`, and `DocScope` for a page inside one:

```ts
import type {
  DocsService,
  InternalsConfigureHost,
  InternalsContext,
} from "@hashieh-ext/internals";
import { Service } from "@toeverything/infra";

class Stamps extends Service {
  constructor(readonly docs: DocsService) {
    super();
  }
}
class PageStamps extends Service {}

export function configure({ framework, services }: InternalsConfigureHost) {
  const { WorkspaceScope, DocScope } = framework.scopes;
  framework.configure((draft) => {
    draft.scope(WorkspaceScope).service(Stamps, [services.DocsService]);
    draft.scope(WorkspaceScope).scope(DocScope).service(PageStamps);
  });
}

export function activate({ docs, framework, workspaces }: InternalsContext) {
  const start = () => {
    if (workspaces.current) framework.get(Stamps);
    if (workspaces.current?.activeDocId) framework.get(PageStamps);
  };
  start();
  workspaces.onDidOpen(start);
  docs.onDidChangeActive(start);
}
```

- **Nothing starts a service on its own.** AFFiNE creates it when something first asks for it, and disposes of it with its workspace or page. If it has work to do from the start, ask for it as `activate` does above. `framework.get` looks in the active page and its workspace.
- `DocScope` goes inside `WorkspaceScope`, as above. Your plugin fails to start when it uses one of these scopes anywhere else, because the app never opens it there.

`draft.scope(WorkspaceScope).override(TagService, …)` replaces a service of AFFiNE for the whole app. The app uses more members than `services.d.ts` declares, and a replacement needs all of them. Extend AFFiNE's class to keep the rest. That works for `TagService`, `OrganizeService` and `WorkbenchService`: the constructors of the others need stores that plugins cannot get. Your plugin fails to start when it registers one of the seven services in any other scope, or with `service` instead of `override`.

`editor.registerStore(() => extension)` adds a BlockSuite extension to the store
of each note, which also exists where no editor draws it. An example is an adapter
that exports a block of your own. A plugin with `blockFlavours` can call it only
in `configure`.

Do not define new element types for the canvas. A note that contains an unknown type does not open for anyone without your plugin. Use the stable canvas API, or a block of your own.
