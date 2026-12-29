# Create, test and publish a plugin

`create-hashieh-plugin` contains two commands. Both need Node 22.18 or newer and say so on an older one. `hashieh-plugin --help` lists every option.

```sh
create-hashieh-plugin org.example.hello hello
cd hello
npm install
npm run dev
```

| Script              | Command                                | Result                                                                                                   |
| ------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm run dev`       | `hashieh-plugin dev`                   | `.hashieh-dev/`, a catalog for testing that follows your changes                                         |
| `npm run release`   | `hashieh-plugin catalog --out release` | `release/`, a catalog to publish                                                                         |
| `npm run pack`      | `hashieh-plugin pack`                  | `catalog/`, your plugin as a ZIP and as files. It has no `index.json`, so the app cannot install from it |
| `npm run build`     | `hashieh-plugin build`                 | `dist/` only                                                                                             |
| `npm run doctor`    | `hashieh-plugin doctor`                | Problems with the manifest, its files and its dependencies                                               |
| `npm run typecheck` | `tsc`                                  | Type errors. The other commands do not check types                                                       |

`dev`, `pack`, `catalog` and `all` take `--out <folder>`.

## Files in a plugin

| File                        | Use                                                                |
| --------------------------- | ------------------------------------------------------------------ |
| `affine-plugin.json`        | [The manifest](manifest.md)                                        |
| `renderer.ts` or `.tsx`     | The code that runs in the app                                      |
| `worker.ts`, `workers/*.ts` | Code for `createWorker`                                            |
| `style.css`                 | Styles that apply while the plugin runs                            |
| `assets/`                   | Files to read with `ctx.assets`                                    |
| `exports.d.ts`              | Types of what `activate` returns, for plugins that depend on yours |
| `THIRD-PARTY.txt`           | The licences of the libraries in your bundle                       |

**Styles.** You can also import CSS in the renderer, and so can a component library: `import "./panel.css"`. All of it goes into one style sheet, with `style.css` last so that it can override the rest. Images and fonts that imported CSS names are stored inside it. `style.css` alone is copied as it is, so write complete URLs there. A worker cannot import CSS.

The sheet applies to the whole page, so start your class names with something of your own. Or import a CSS module, `import styles from "./panel.module.css"`: its class and animation names get a prefix that no other plugin has, the same in every kind of build. For TypeScript, add a `css.d.ts`:

```ts
declare module "*.module.css" {
  const names: Record<string, string>;
  export default names;
}
```

## Publish a catalog

```sh
hashieh-plugin catalog --out release
hashieh-plugin catalog plugins/one other.zip old-release --out release
```

For a [deployment build](publishing.md#deployment-builds), set `AFFINE_DEPLOYMENT_PLUGINS` to the absolute path of `release/` before compiling the clients. The app loads those files automatically. Publishing a folder online does not change the packages in an existing build.

A catalog is a folder with an `index.json`. `catalog` writes one from any mix of plugin folders, ZIPs, unpacked packages and other catalogs. It checks every package and keeps the bytes of ZIPs that already exist. The new catalog replaces the previous one in that folder, including plugins that you no longer name. Catalogs that contain the same package can be joined, but two different copies of a plugin are an error.

It warns when a required plugin is missing or when two plugins define the same command. That is no error, because a marketplace can join several catalogs. `hashieh-plugin all` does the same for every folder in `./plugins`.

**Raise the version with every release.** A file change produces a new package digest even if the version stays the same. `catalog` warns when a plugin differs from the one in the catalog that it replaces but has no higher version. `all` stops there, unless you pass `--allow-same-version`.

**Withdraw a release.** `index.json` can name releases that must not run any more, for example because of a security problem:

```json
[{ "id": "org.example.hello", "revoked": ["<SHA-256>"], "...": "..." }]
```

Each entry is the SHA-256 of one file of the bad release, such as `files["dist/renderer.js"]` in its old `index.json`, as 64 lowercase hexadecimal digits. Add `revoked` to the file yourself. Later builds into the same folder keep it. To withdraw a plugin completely, remove its entry. Rebuild and distribute the affected clients with the corrected catalog. An existing deployment never polls the catalog for withdrawals. A development client connected to an HTTPS catalog checks for withdrawals when it checks for updates.

To test manual installation in a [development build](publishing.md#development-builds), serve the catalog over HTTPS with cross-origin requests allowed without credentials. Enter its address in **Settings → Plugins → Add plugin**.

### Earlier releases

A catalog holds one release of each plugin unless you keep more:

```sh
hashieh-plugin catalog --out release --keep 3
```

`--keep` moves the releases of the catalog that is replaced to `release/releases/<id>/<version>/` and lists them in the entry, at most five per plugin. Once a catalog lists some, `catalog` and `all` keep up to five without the option; `--keep 0` drops them. Each client runs the newest release that fits its AFFiNE version, its platform and its SDK, so several clients can use one catalog. Publishing a lower version than the previous one drops the newer releases, which takes them back. A revoked release is not kept, and a plugin that you no longer name loses its releases with it.

Releases of catalogs that you pass as inputs are not copied. Keep releasing into the same `--out` folder.

A static server must serve the whole folder, `releases/` included. It cannot serve the earlier bytes of the current paths to a tab that still holds the old index; reloading solves that. The marketplace server can, because it picks files by the `sha256` in the request.

### Sign releases

A signature lets the reviewer verify continuity of the publisher key. Check that key before including packages in a deployment.

```sh
hashieh-plugin keygen ~/keys/publisher.pem   # once; prints "publisherKey"
hashieh-plugin catalog --out release         # with publisherKey in the manifest
hashieh-plugin sign release --key ~/keys/publisher.pem
```

`sign` adds a signature to each release whose manifest names your key. A rebuild of the same bytes keeps it; a new release must be signed again before you upload the folder. The CLI never stores the key. Set `HASHIEH_PLUGIN_KEY_PASSPHRASE` to protect a new key with a passphrase, or to use one that has it. Ed25519 keys from `openssl genpkey -algorithm ed25519` work too.

A signature covers the plugin ID, the version and the SHA-256 of every file. It does not establish who the publisher is. A development client asks for explicit approval when the publisher key changes.

## Test while you write

`dev` rebuilds after each change to your plugin or to a file that it imports from elsewhere. The version can stay the same here.

### Developer mode

Build the **client** with `AFFINE_DEVELOPMENT_PLUGINS=true` and `AFFINE_DEPLOYMENT_PLUGINS` unset. The CLI starts the local server. It cannot change a deployment client into a development client.

```sh
npm run dev -- --serve
```

`--serve` also sends each build to AFFiNE on the same computer, with no HTTPS server. It prints an address such as `http://127.0.0.1:8791/Kf3…/`:

1. In AFFiNE, open **Settings → Plugins → Add plugin**, paste the address under **Developer mode** and choose **Connect**.
2. Confirm what the plugin may do.
3. Edit and save. The plugin is replaced in the running app, without a question.

AFFiNE asks again when a build wants a capability, host, AI action or dependency that you did not confirm. **Don't ask again** in that dialog refuses it until a build asks for something else, or, for a new plugin, until you connect again. The build that you approved runs until the app loads again; then the installed version runs, or the plugin is off if there is none. If the refused build was already waiting when the app loaded, the app reloads at once to bring the installed version back. Closing the dialog decides nothing. AFFiNE replaces a plugin in place if it has no `configure`, block, inline token or running dependent, and reloads the page otherwise. A build that fails leaves the last good one running. While the mode is on, a banner offers **Leave developer mode**, which brings the installed version of the plugin back. The developer build shares that version's settings, secrets and stored data, so use another profile if you must not change them.

The server listens on this computer only. `--port` chooses another port and `--port 0` a free one; `--host` takes `127.0.0.1`, `::1` or `localhost`. The random part of the address stops other web pages from reading your source code. It is kept in `.hashieh-dev/.serve-token`, so that the address stays the same.

- **Browser:** it may ask whether the AFFiNE site may reach your local network. Allow it and choose **Connect** again. Safari may refuse plain HTTP from a secure page.
- **Android:** run `adb reverse tcp:8791 tcp:8791` with the device connected, and paste the same address on the device.
- **Other devices**, including iOS: serve `.hashieh-dev/` over HTTPS and connect it like a catalog. Reload the app and approve the change after each build.

Developer mode needs a host that has it. The desktop, Android and browser behaviour above has not been verified on devices.


A mistake in the source does not end `dev`, not even in its first build. It ends when changing the source cannot help: for a missing dependency, an output folder that holds something else, or a lock that an interrupted build left behind. Stop it, like every command, with Ctrl+C. The build that is running is then dropped and leaves no lock. If a command does not end, press Ctrl+C again after a second.

You can run `dev` in several plugins that share a source folder. Builds of the same folder wait for each other, for up to a minute. If a lock appears while `dev` runs and nobody holds it, `dev` reports it and goes on when you have removed it. Give each `dev` its own `--out` folder. It can be inside the plugin, because `dev` ignores the catalogs that others write there.

**Debugging.** Builds from `dev` are readable and contain a source map. In the developer tools of a browser or of the desktop app, find `renderer.ts` under `affine-plugin://<your plugin ID>`. For Android, open `chrome://inspect` in Chrome on a computer that is connected to the device; this needs a debug build of the app. Developer mode gives your code ten minutes to activate. Elsewhere the app stops a plugin whose activation takes more than ten seconds, so set breakpoints in handlers there.

`build`, `pack`, `catalog` and `all` make small code without a map. Add `--sourcemap` to include one. It contains your complete source code. The result is the same from every folder that you run them in. Libraries that check `process.env.NODE_ENV` get `"production"` there and `"development"` in `dev`.

## Depend on another plugin

You need the other plugin's package, not its source. Download its ZIP, or point to a catalog on your disk.

```sh
hashieh-plugin types block-index.zip
hashieh-plugin doctor --with block-index.zip
hashieh-plugin dev --with block-index.zip
```

- `types` copies the `exports.d.ts` of a package to `types/<plugin ID>.d.ts`:

  ```ts
  import type { BlockIndex } from "./types/ir.abnoos.block-index";
  const index = ctx.plugins.exports<BlockIndex>("ir.abnoos.block-index");
  ```

- `doctor --with` finds dependencies in the package. `--catalog` is another name for the same option.
- `dev --with` adds the package to the catalog for testing, because the app reads one catalog at a time. Repeat the option for more packages. With the source folder of another plugin, `dev` follows its changes too. With a catalog, all of its plugins are added, except an older copy of your own. If a plugin is given more than once, its source folder counts first, and then the copy that you name first. `doctor` chooses the same way.

To publish types for your own exports, write `exports.d.ts` next to the manifest. It is published alone: import types from `@hashieh-ext/api`, but not from your other files. Use it in `activate` so that TypeScript compares the two:

```ts
import type { PluginContext } from "@hashieh-ext/api";
import type { Greeter } from "./exports";

export function activate(ctx: PluginContext): Greeter {
  return { greet: (name) => `Hello, ${name}` };
}
```

To have calls of `plugins.invoke`, `plugins.call`, `plugins.exports` and `plugins.on` checked without naming a type each time, also describe your plugin in `PluginContracts`:

```ts
import type { Greeter } from "./exports";

declare module "@hashieh-ext/api" {
  interface PluginContracts {
    "org.example.provider": {
      exports: Greeter;
      services: { greet(name: string): string };
      events: { greeted: { name: string } };
    };
  }
}
```

A project that uses it imports the file once, with `import "./types/org.example.provider";`. The [Live counter example](../examples/live-counter/exports.d.ts) does this.

## In a build script

`create-hashieh-plugin/build.mjs` exports `compile(folder, options)`, `packagePlugin(folder, out, options)` and `packageCatalog(paths, out, options)`. The options are `sourcemap`, `development`, which makes the readable builds of `dev`, and `signal`, an `AbortSignal` that stops a build before it replaces anything.
