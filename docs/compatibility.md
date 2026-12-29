# Compatibility and recovery

Deployment clients select compatible packages from the app bundle. Use the runtime check below for optional features. In a [development build](publishing.md#development-builds), **Settings → Plugins** also shows requirements and a **Read-only fallback** notice for incompatible releases. Each device checks its own host and platform, so a phone and a desktop can give different answers for the same workspace.

## Recover editing

1. **Keep the extension and its data.** Standard paragraphs remain visible. A native custom block stores a readable paragraph with the extension's structured block below it. A client without the extension can display the paragraph and preserve the unknown child and its records. Other native content remains editable where the workspace allows. Deleting the parent or replacing the whole note can also remove the child.
2. **Check the missing feature.** For a missing API, update AFFiNE or ask the operator for a compatible package. For a device-specific feature, open that workspace on a supported platform. For a missing browser facility, check availability on the device or switch clients. For example, remembering a folder needs a working folder picker and IndexedDB.
3. **Check the installed client.** If the [deployment](publishing.md#deployment-builds) contains no compatible package, the operator must rebuild and roll out the client. A development client connected to a catalog can retain an approved compatible revision, subject to integrity, publisher and revocation checks.
4. **Reopen the original workspace.** Wait for sync and verify the original structured fields before editing. The host keeps existing settings, records and unknown block data in place when a requirement is missing. Removing an extension or clearing device storage can erase local data. Exporting plain text and importing it again cannot restore extension metadata.

A missing requirement prevents that release from loading its renderer, registering schemas, migrating settings or activating. Extensions that require it also stay off. Independent compatible extensions can start normally. This fallback preserves native content without executing the unavailable extension's code. A custom interface or an extension-only record with no native representation may remain invisible until a compatible client opens it.

## Declare a requirement

Use the optional `requiredFeatures` field in an SDK 1.1.0 manifest for features the whole release needs. The names come from `ctx.env.supports`. A feature and a permission serve different purposes. Keep declaring the permissions your extension needs and check optional grants separately. For instance, requiring `rich-tables` alone gives no note access.

```json
{
  "id": "org.example.words",
  "name": "Words",
  "version": "1.0.0",
  "sdkVersion": "1.1.0",
  "tier": "stable",
  "main": "dist/renderer.js",
  "platforms": ["desktop", "web", "mobile"],
  "requiredFeatures": ["rich-tables", "capability-compatibility"]
}
```

Supply 1–128 distinct names. Each has at most 64 characters, starts with a lowercase ASCII letter and consists of lowercase ASCII letters, digits and single internal hyphens. Unknown valid names let a newer release describe features a client lacks. The CLI's `doctor` command lists the requirements. Publishing includes them in the current and retained catalog entries. AFFiNE checks each chosen release against its verified manifest. A host that predates the manifest field may reject the manifest itself. For optional features, omit that field and check at runtime.

## Choose a fallback at runtime

`ctx.env.supports("capability-compatibility")` detects the check itself. `ctx.env.compatibility(names)` is synchronous, local and permission-free. Pass up to 128 distinct feature names. An empty list succeeds. Malformed input reports `invalid`, and a call after disposal reports `disposed`.

```ts
import type { FeatureCompatibility, PluginContext } from "@hashieh-ext/api";

export function folderAction(ctx: PluginContext): "choose" | "read-only" {
  if (!ctx.env.supports("capability-compatibility")) return "read-only";
  const status: FeatureCompatibility = ctx.env.compatibility(["directories"]);
  if (!status.supported) return "read-only";
  return ctx.permissions.has("files.directory") ? "choose" : "read-only";
}
```

`supported` means all requested features passed the local checks. `missing` contains the ones that failed, in request order. `recovery` suggests a first step. When several different checks fail, the order below gives the priority. Check again on the next client.

| Recovery | What to do |
| --- | --- |
| `update-client` | Upgrade the host or choose a compatible extension revision. |
| `switch-platform` | Use a client that implements the device feature. |
| `check-runtime` | Restore the missing browser or native facility and reload. |
| `none` | Proceed with normal permission and availability checks. |

`supports(name)` checks that the host provides the SDK addition. `compatibility` also checks fixed platform restrictions and facilities known at startup. Desktop backups and system shortcuts require desktop. Native actions require a desktop or Android bridge. Mobile actions require a mobile client. Local collections require IndexedDB and key ranges. Directories need IndexedDB and a native directory picker. Worker calls need a Worker implementation. Native clipboard transfer needs a rich clipboard writer and HTML support. The probe opens no picker or document and reads no clipboard contents.

Availability can still change. Check the actual operation's permissions, current account, active workspace, service state and user confirmation. A supported feature can still report `unavailable`, `offline` or `permission_denied`. Keep a readable view and preserve unfinished input in those cases. A compatible client does not guarantee a particular workspace or remote service is available.

## Exercise recovery in the test kit

Use `lab.editor("older", { unsupported: ["rich-tables"] })` and a second editor without the mask. Verify that only the second can install a release requiring that feature. A release treating the feature as optional can instead decide how to render on each client. The mask is scoped to the editor and survives restart.
