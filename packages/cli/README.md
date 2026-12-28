# create-hashieh-plugin

The tools for writing an AFFiNE plugin. Requires Node 22.18 or newer.

```sh
npm create hashieh-plugin org.example.words words
cd words
npm install
npm run doctor
npm run typecheck
npm test
npm run dev -- --serve
```

`create-hashieh-plugin <id> [folder] --template <name>` starts from one of
`command` (the default), `react`, `lit`, `block`, `inline`, `view`, `ai` or
`internals`. Each template has a test that runs the built plugin against the
real extension host.

`hashieh-plugin` checks, builds, packs, signs and publishes. Run
`hashieh-plugin --help` for the commands, and see `docs/command-line.md` and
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

`import { sharedModules } from "create-hashieh-plugin/shared-modules.mjs"` gives
the libraries that the app supplies, for a build of your own.
