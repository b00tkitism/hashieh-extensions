# @hashieh-ext/internals

Types of AFFiNE's own editor and services, for plugins of the `internals` tier.
The package holds types only. Its exact version identifies the AFFiNE checkout
and the SDK it depends on. For AFFiNE 0.27.5 with SDK 1.1.0, install
`@hashieh-ext/internals@0.27.5-sdk.1.1.0`. Keep `engines.affine` tied to the
app version.

```ts
import type { InternalsConfigureHost } from "@hashieh-ext/internals";

export function configure(host: InternalsConfigureHost) {
  // Stable adapters such as host.registerBlock, and the objects behind them.
}
```

Prefer the stable tier. What you reach through this package is AFFiNE's private
code:

- It changes with any AFFiNE release, without notice. Set `engines.affine` to
  the versions that you tested, and `"tier": "internals"` in the manifest.
- A mistake can break the editor or damage a note for everyone who opens it,
  also outside your own blocks.
- People see "internals" before they install, and may refuse.

`create-hashieh-plugin <id> --template internals` starts such a plugin with a
test. `docs/editor.md` in the SDK repository says what the stable tier can do,
what needs this one and what is not possible. `docs/shared-modules.md` lists the
modules that `hashieh-plugin build` takes from the app.

`generated/` contains declarations made from AFFiNE's source, under the licence
in `generated/LICENSE`.
