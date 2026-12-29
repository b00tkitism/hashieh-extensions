# Publishing

A catalog is a folder with an `index.json` and the package files. Give the
reviewed catalog to the person building the clients.

## Deployment builds

Set `AFFINE_DEPLOYMENT_PLUGINS` to the catalog's absolute local path before
building the renderers. Leave `AFFINE_DEVELOPMENT_PLUGINS` unset. Web, mobile
web, Electron, Android and iOS clients load compatible packages automatically
from the app bundle. They do not fetch a catalog or ask users to install,
enable or update packages. Rebuild and roll out the clients to add, change,
withdraw or roll back a package. Omitting both flags leaves the host empty.
`AFFINE_ENABLE_PLUGINS=false` disables execution.

A deployment catalog needs at least one entry. Across all packages and
retained versions, the build allows up to 128 MiB of distinct file content
and up to 512 MiB of total file reads, counting repeated files and listed
ZIPs. To withdraw the last package, unset `AFFINE_DEPLOYMENT_PLUGINS`,
leave `AFFINE_DEVELOPMENT_PLUGINS` unset and rebuild the clients. An empty
`index.json` array fails validation.

### Review access

In a workspace, open **Review access** from the command palette or the mobile
tools sheet. Expand a feature to inspect its permissions and access history.
Users can revoke required and optional grants and manage active system
shortcuts. Administrators can review workspace policy. Explicit refusals
survive updates. Native permissions and confirmations for sensitive actions
still apply. Administrators must review existing cloud record
enrollments for the new package digest. Published notes have no access panel.

Use [named settings sections](settings-pages.md) for user preferences.
Deployment builds omit the Plugins manager and automatic plugin tabs.

## Development builds

For local authoring or catalog tests, unset `AFFINE_DEPLOYMENT_PLUGINS` and
set `AFFINE_DEVELOPMENT_PLUGINS=true` **before building the client**. Only this
build has **Settings → Plugins**, manual package approval and developer mode.
The two build modes are mutually exclusive. Neither a URL nor a saved preference can
switch them.

## Before every release

1. `npm test`, then `hashieh-plugin doctor --platform android` if you list mobile.
2. Raise `version` in `affine-plugin.json`. Changed bytes
   produce a new package digest. By default, `all` refuses to publish changes
   under the same version.
3. Use `"sdkVersion": "1.1.0"` when declaring `access.read`, `docs.delete`, `grants.*`, `invites.*`, `membership.*`, `history.*` or `links.*` permissions,
   even as optional permissions. Check each feature with `ctx.env.supports`.
   Earlier apps can load a separate 1.0.0 release without these declarations.
   The internals tier names the AFFiNE versions you tested in `engines.affine`.
4. Raise `settingsVersion` only if an older release cannot read the settings, and
   then convert them with `migrateSettings`.
5. Put the licences of the libraries in your bundle into `THIRD-PARTY.txt`.

## The catalog

```sh
hashieh-plugin catalog --out release
hashieh-plugin catalog --out release --keep 3   # offer earlier releases too
```

For a deployment, use `release/` as the local catalog. To test manual installs
in a development build, serve it over HTTPS with cross-origin requests allowed
without credentials. Add its address in **Settings → Plugins → Add plugin**.

[command-line.md](command-line.md#publish-a-catalog) has the details, including
how to **withdraw** a release with `revoked`, and how to **sign** releases so that
the development client can detect a change of publisher.

```sh
hashieh-plugin keygen ~/keys/publisher.pem
hashieh-plugin sign release --key ~/keys/publisher.pem
```

Keep a backup of the key outside the repository. Review any key change
before bundling a release. Development clients require explicit trust in the
new key.

## Compatibility

- Data in notes outlives your plugin. Raise the `version` of a block when its
  props change, and keep reading the old ones with `storage.decode` and `encode`.
- Older releases of your plugin run on other devices at the same time. Do not
  change what a synced value means; use a new key.
- Declare optional permissions for optional features. Request them when
  the user chooses the feature and handle refusal.

## The SDK packages

`@hashieh-ext/api`, `cli`, `internals` and `test-kit` are not published. Each
refuses `npm publish` while it lacks a licence, a repository address or a README
(`scripts/publish-check.mjs`). Both the licence and the address are decisions of
the owner of the SDK.
