# Publishing

People install plugins from a catalog: a folder with an `index.json` that any
HTTPS server can serve.

## Before every release

1. `npm test`, then `hashieh-plugin doctor --platform android` if you list mobile.
2. Raise `version` in `affine-plugin.json`. Users approve exact files, so changed
   files under the same version are asked about again, and `all` refuses them.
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

Serve `release/` over HTTPS with cross-origin requests allowed, without
credentials. Users add its address in **Settings → Plugins → Add plugin**.

[command-line.md](command-line.md#publish-a-catalog) has the details, including
how to **withdraw** a release with `revoked`, and how to **sign** releases so that
the app notices an update that does not come from you:

```sh
hashieh-plugin keygen ~/keys/publisher.pem
hashieh-plugin sign release --key ~/keys/publisher.pem
```

Keep the key outside the repository and keep a copy: users must accept a new one
by hand.

## Compatibility

- Data in notes outlives your plugin. Raise the `version` of a block when its
  props change, and keep reading the old ones with `storage.decode` and `encode`.
- Older releases of your plugin run on other devices at the same time. Do not
  change what a synced value means; use a new key.
- Offer a change of permissions only when a feature needs it: users are asked
  again.

## The SDK packages

`@hashieh-ext/api`, `cli`, `internals` and `test-kit` are not published. Each
refuses `npm publish` while it lacks a licence, a repository address or a README
(`scripts/publish-check.mjs`). Both the licence and the address are decisions of
the owner of the SDK.
