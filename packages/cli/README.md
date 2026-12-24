# create-affine-plugin

The tools for writing an AFFiNE plugin. Requires Node 22.18 or newer.

```sh
npm create affine-plugin org.example.words words
cd words
npm install
npm run doctor
npm run typecheck
npm test
npm run dev -- --serve
```

`create-affine-plugin <id> [folder] --template <name>` starts from one of
`command` (the default), `react`, `lit`, `block`, `inline`, `view`, `ai` or
`internals`. Each template has a test that runs the built plugin against the
real extension host.

`affine-plugin` checks, builds, packs, signs and publishes. Run
`affine-plugin --help` for the commands, and see `docs/command-line.md` and
`docs/publishing.md` in the SDK repository.

| Command | Does |
| --- | --- |
| `doctor` | Checks manifests, dependencies and files without running them |
| `build` | Compiles a plugin into `dist/` |
| `dev` | Rebuilds after each change, and with `--serve` updates the running app |
| `pack` | Writes one plugin as a ZIP and as files |
| `catalog`, `all` | Writes a catalog that clients can install from |
| `types` | Copies the types that other plugins publish for their exports |
| `keygen`, `sign` | Signs releases |

`import { sharedModules } from "create-affine-plugin/shared-modules.mjs"` gives
the libraries that the app supplies, for a build of your own.
