# Isolated commands

Use the `isolated` tier for commands that can work with a few private values and the client’s platform or feature support. The host supplies a fixed interpreter in a fresh worker. A package supplies bounded JSON. It cannot provide JavaScript, choose a worker URL, import modules, register services, call the network or inspect the editor, documents, workspace ID, files, account or credentials.

The `stable` and `internals` tiers run JavaScript in the app. Permissions there are trust controls. Deploy in-page extensions only from publishers you trust. This feature does not protect the app from an untrusted in-page extension.

## Preparing a package

Use SDK 1.1.0 and declare `isolated-execution` in `requiredFeatures`. The following typed example describes the two source files. Serialize `manifest` to `affine-plugin.json` and `program` to `program.json`. TypeScript itself stays outside the package.

```ts
import type { IsolatedManifest, IsolatedProgram } from "@hashieh-ext/api";

const command = "org.example.isolated-test.count";
const manifest = {
  id: "org.example.isolated-test",
  name: "Isolated test",
  version: "1.0.0",
  sdkVersion: "1.1.0",
  main: "dist/program.json",
  tier: "isolated",
  platforms: ["web", "desktop", "mobile"],
  requiredFeatures: ["isolated-execution"],
  capabilities: ["storage"],
  contributes: { commands: [{ id: command, title: "Check local value" }] },
} satisfies IsolatedManifest;

const program = {
  version: 1,
  commands: [{
    id: command,
    steps: [
      { op: "read", as: "prior", key: "counter", fallback: 0 },
      { op: "add", as: "next", left: { from: "prior" }, right: 1 },
    ],
    result: { from: "next" },
    save: { key: "counter", value: { from: "next" } },
  }],
} satisfies IsolatedProgram;
```

Run `hashieh-plugin doctor <folder>` and `hashieh-plugin catalog <folder> --out <catalog>`. The CLI writes exactly `affine-plugin.json` and `dist/program.json` into the package. Distribute it through a verified catalog. The host refuses developer-mode loading, extra files, renderer or worker code, automatic activation, dependencies, other contributions, optional grants, and all required grants except `storage`. Leave out `storage` unless some command reads a private value.

## Typed bridge

A program has 1–16 commands and must fit in 32 KiB of UTF-8 JSON. Command IDs and plain titles appear in the manifest, with a matching program entry for each ID. Each command evaluates 1–16 steps in order. Each step stores its result in a distinct `as` name. Names and storage keys use `[a-z][a-z0-9_-]{0,31}`. An input is a scalar or `{ from: "name" }` referring to an earlier step in that command.

Scalars are booleans, safe integers and plain text of at most 512 UTF-16 units. Control characters, line separators and directional overrides are rejected. The interpreter checks arithmetic and output bounds at run time.

| Step | Inputs and result |
| --- | --- |
| `platform` | Returns the current client platform. |
| `feature` | Returns whether the host supports the feature named by `name` on this client. An unknown feature returns `false`. |
| `read` | Returns the saved scalar for `key`, or the literal `fallback` if there is none. |
| `add` | Adds two safe integers, `left` and `right`. |
| `text` | Joins 1–16 `parts` as plain text in order. |
| `choose` | Uses the boolean `when` to select `yes` or `no`. |

The worker can request only the keys, platform and features named by the verified command. It returns one scalar `result` and optionally proposes one `save` to a key the command read. Only the host opens the review and writes data. The command accepts no arguments. A caller using `ctx.commands.execute(command)` gets no result or approval information. The worker receives neither the decision nor a reference to the calling extension.

## Reviewing and recovering

Open the command from the command palette. The app shows the extension name, ID, release, command, digest and result. For a proposed change, check the key and both values. `null` means the key had no value. Use the save button by keyboard or touch to approve. Cancel or dismiss the dialog to leave data unchanged. The review expires after two minutes. Only one isolated command can be pending per host.

Stored values are local to the device profile and account, extension ID and verified package digest. Workspaces of one account on this device share those values. Use ordinary preferences or counters, never secrets. Each extension can retain values for up to 16 package digests with up to 16 keys each. A new digest starts empty. Returning to the exact previous package restores its values while retained. Hitting a limit refuses the write without deleting earlier values.

The host binds a local identifier to the manifest ID, version and verified digests of both files. The catalog approval also covers the source address. This local identity proves no authority to a remote service. It confers no server access. The host checks approval, installation, account, workspace session and permissions before releasing inputs or saving. Switching accounts, changing workspaces, removing the extension or revoking storage access invalidates a pending approval. Changes in a second window trigger a stale result. Review again against the current value.

A bundled program can run offline in an ordinary workspace. Public shares are unsupported. If the required worker or device database is unavailable, the client leaves the release off or refuses the command. Check storage permissions in [Review access](publishing.md#review-access), restore access to site storage and workers, then reload or switch to a supported client. A failed worker is terminated. There is no in-page fallback. An existing in-page extension can probe `ctx.env.compatibility(["isolated-execution"])` before offering a command link.

## Testing

The public test kit supports `createWorkspace({ dom: true, worker: "threads" })`. Install the two data files with `editor.install({ manifest, files: { [manifest.main]: JSON.stringify(program) } })`. Use `editor.plugin(manifest.id).runIsolated(command, review)` with a test-only callback that receives `TestIsolatedReview` and returns whether to approve. The callback runs in the harness, outside the interpreter. No `PluginContext` is available to the isolated package. A profile without the required worker and DOM refuses installation.

The host tests in `test/isolated.test.mjs` cover package verification, authority changes, cancellation, stale reviews and offline restart. SDK checks cover CLI validation and the archive, kit scenarios run an actual worker thread, and the synthetic browser and app test exercises review, cancellation, approval and the localized Settings notice.
