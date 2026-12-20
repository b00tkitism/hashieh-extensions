# BetterAFFiNE marketplace

The marketplace runs next to your existing deployment. It serves reviewed packages to BetterAFFiNE clients and stores the enabled and installed selections for each platform. It never needs a database connection, an AFFiNE account or a copy of your notes.

## Run it

From the `marketplace/` directory, create an admin token once. Keep the token in a password manager and keep `.env` private.

```sh
umask 077
test -e .env || printf 'MARKET_ADMIN_TOKEN=%s\n' "$(openssl rand -hex 32)" >.env
docker compose up -d --build
```

With the prebuilt `BetterAFFiNE-marketplace-linux-x64.tar.gz`, use `docker image load -i BetterAFFiNE-marketplace-linux-x64.tar.gz` and `docker compose up -d --no-build` instead. The service listens at `127.0.0.1:8789` and stores `selection.json` in the Compose `selections` volume. Use one instance per volume. To run directly from the SDK root with Node 22.24+, export `MARKET_ADMIN_TOKEN` or set `MARKET_ADMIN_TOKEN_FILE` to a protected file, then run `npm ci`, `npm run market:build`, `npm run market:start`.

## Route two feeds

Use your own TLS certificates and proxy. For Nginx on the same host, place this location **inside the existing AFFiNE HTTPS server**, ahead of any static asset rules. Replace an existing `/plugins/` location if present.

```nginx
location ^~ /plugins/ {
    proxy_pass http://127.0.0.1:8789/web/plugins/;
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    proxy_cache off;
}
```

On a **separate HTTPS hostname** such as `extensions.example.org`, route the origin root to the marketplace. For a containerized proxy, join the same Docker network and substitute `marketplace:8789` for the host loopback address in both locations.

```nginx
location / {
    proxy_pass http://127.0.0.1:8789;
    proxy_set_header Host $host;
    proxy_cache off;
}
```

Keep `/api/selection` and the admin UI private to administrators where possible. Allow anonymous, direct GETs to `/plugins/` on the extension hostname. Do not insert login redirects, rewrite paths, change asset bytes or cache the index. The current Android app always requests `/plugins/index.json` at the trusted origin. The web app always requests `/plugins/index.json` at its own origin. Sending the web feed directly to Android would duplicate the five bundled plugins.

1. Sign in at the extension hostname with the token. Use **Web** for all browsers and **Android** for the native app. The initial web feed includes all six plugins; the Android feed includes only Knowledge graph. Check `/health` and the two public index URLs.
2. Reload the web app. On Android open **Settings → Plugins → Server**, enter `https://extensions.example.org`, then **Save and reload**. Confirm only a server you control: executable extensions have access to your documents. This setting is separate from the workspace sync server.
3. Use **Install**, the enabled switch or **Uninstall** to change the selected feed. Clients see the change at their next online reload. Disabling keeps an item installed; uninstalling returns it to Available. The loader omits both until enabled. The marketplace blocks changes that break enabled dependencies; disable dependents first.
4. On hardened clients, each user opens **Settings → Plugins** and enables trusted network packages, dependencies first. Check the origin, ID, version, capabilities and fingerprint. Changing the origin or any listed file requires approval again, even at the same version. A local disable survives a server reinstall. Web clients need a working `/api/auth/session` endpoint to select account preferences.
5. On desktop, open **Details**, download the ZIP, and use **Settings → Plugins → Add plugin**. Compare its SHA-256 with a trusted copy. Desktop installations are managed locally. Android's five included plugins can be disabled on the device; their APK files cannot be removed or replaced remotely.

Offline Android clients can continue using the last verified code until an online refresh. Removing a package from a feed preserves local preferences and synced data. This is not a remote wipe. To disconnect Android, clear the trusted server and save. For web recovery, use `?plugins=off` or restore the original `/plugins/` routing.

## Publish updates

The SDK GitHub Actions workflow produces `plugin-catalog` for the five app packages and `marketplace-catalog` for all six. To publish a reviewed revision without rebuilding a client:

- Rebuild only the marketplace container from the updated SDK checkout, keeping its volume. Alternatively, extract the reviewed `marketplace-catalog` artifact and mount its directory read-only at `/app/catalog` in the container. Recreate the service to pick up the mount.
- To add other trusted plugins, mount a separate generated catalog at `/extra:ro` and set `MARKET_EXTRA_CATALOG=/extra`. It must have an `index.json` in the same format as the SDK catalog, ZIPs, expanded folders and distinct IDs. Restart the service, then select **Install**. Uninstall from both feeds before removing packages from disk.
- The combined catalog must fit the [SDK size and file limits](../README.md). Startup checks the ZIP and expanded file digests against the index, compares every ZIP file with the expanded bytes and checks active dependencies. A mixed release fails these checks. Publish the entire catalog from one build.
- Back up the volume and prior catalog before upgrading. The index itself must come from a trusted source. The UI cannot upload arbitrary executable code. Keep the admin token out of Git and public URLs.

Run `node --test marketplace/test/*.test.mjs` from the SDK root after `npm run market:build` to check the HTTP service and persistence with a disposable data folder.
