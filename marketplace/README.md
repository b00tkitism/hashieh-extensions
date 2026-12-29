# BetterAFFiNE marketplace

For [Hashieh deployments](../README.md#build-a-deployment), run `npm run market:build` from the SDK root and supply `marketplace/catalog/` to the client builds. That command creates the reviewed package directory without starting a service. Everyone receives the selected packages with the app. A change to this service or its selections cannot change a shipped client.

The optional service described below serves remote catalogs to [development builds](../README.md#authoring-with-a-development-build). It keeps selections per catalog and needs no database connection, AFFiNE account or copy of your notes.

## Run it

From the `marketplace/` directory, create an admin token once. Keep the token in a password manager and keep `.env` private.

```sh
umask 077
test -e .env || printf 'MARKET_ADMIN_TOKEN=%s\n' "$(openssl rand -hex 32)" >.env
docker compose up -d --build
```

With the prebuilt `BetterAFFiNE-marketplace-linux-x64.tar.gz`, use `docker image load -i BetterAFFiNE-marketplace-linux-x64.tar.gz` and `docker compose up -d --no-build` instead. The service listens at `127.0.0.1:8789` and stores `selection.json` in the Compose `selections` volume. Use one instance per volume. To run directly from the SDK root with Node 22.24+, export `MARKET_ADMIN_TOKEN` or set `MARKET_ADMIN_TOKEN_FILE` to a protected file, then run `npm ci`, `npm run market:build`, `npm run market:start`.

## Connect a development client

Build the test client with `AFFINE_DEVELOPMENT_PLUGINS=true` and `AFFINE_DEPLOYMENT_PLUGINS` unset. The steps are the same on desktop, web, mobile web and Android.

1. Open **Settings → Plugins → Add plugin**. Enter the full HTTPS URL shown above the plugin list, for example `https://extensions.example.org/web/plugins/`. A directory or its `index.json` URL works. An address with no path selects `/plugins/`, which serves the same catalog. Keep the chosen address stable because approvals include the full path.
2. Verify the address before choosing **Save and reload**. This setting is separate from the workspace sync server. Web and mobile web save it for the current account and require a working `/api/auth/session` endpoint. Desktop and Android save the server on the device.
3. Choose **Install** under **Available from server**. Review the source URL, ID, permissions and fingerprint. Only approve code you trust with your documents. Install dependencies first. Changing the source URL or any listed file requires approval again, even at the same version.
4. **Disable** keeps the plugin installed. **Remove** hides it until you choose **Add plugin → Reinstall** and approve it again. To disconnect the entire catalog, use **Disconnect and reload**.

The shared catalog initially offers seven plugins. The development build starts with zero installed. Publishing an entry makes it available for users to review. Each user chooses which plugins to install, including **Knowledge graph** and **[Excalidraw whiteboards](../README.md#excalidraw-whiteboards)**. The host checks platform support before running a plugin.

Upgrading preserves `selection.json`. To offer whiteboards on an existing service, publish the updated catalog and choose **Excalidraw whiteboards → Install** in the admin UI. Development clients can then review and enable the plugin without rebuilding.

## Route the public catalogs

Use your own TLS certificates and proxy. To publish the shared catalog at `/web/plugins/`, place this Nginx location **inside the existing AFFiNE HTTPS server**, ahead of any static asset rules. Clients only contact a catalog after the user selects it.

```nginx
location ^~ /web/plugins/ {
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

Keep `/api/selection` and the admin UI private to administrators where possible. Allow anonymous, direct GETs to `/web/plugins/` and `/plugins/` on the extension hostname. Preserve the CORS headers. Avoid login redirects, modifying asset bytes and caching the index. Check `/health` and each public `index.json` URL.

## Manage availability

Sign in at the extension hostname with the admin token. All four clients use one selection, stored under `web` in `selection.json`. The service exposes it at `/web/plugins/` and `/plugins/`. Publish the paths you want users to enter. If the proxy only exposes `/web/plugins/`, share the full URL.

Use **Install**, the enabled switch or **Uninstall** to change the selected catalog. Disabling keeps an item installed; uninstalling returns it to Available. Clients see the change on their next online reload. The marketplace checks for missing dependencies, cycles, incompatible versions and dependency trees with no common platform. Disable dependents first. Check **Details → Platforms** before rollout: a package may support only some clients.

Removing a package from a catalog preserves local preferences and synced data. Clients can keep using verified cached files while a selected catalog is unreachable. Web clients still need a working session endpoint. A local disable survives a server reinstall. For web recovery, use `?plugins=off` or restore the original `/plugins/` routing.

## Publish updates to the development catalog

The SDK GitHub Actions workflow produces `plugin-catalog` for the five packages in `plugins/` and `marketplace-catalog` for all seven. To publish a reviewed revision without rebuilding a client:

- Rebuild only the marketplace container from the updated SDK checkout, keeping its volume. Alternatively, extract the reviewed `marketplace-catalog` artifact and mount its directory read-only at `/app/catalog` in the container. Recreate the service to pick up the mount.
- To add other trusted plugins, mount a separate generated catalog at `/extra:ro` and set `MARKET_EXTRA_CATALOG=/extra`. It must have an `index.json` in the same format as the SDK catalog, ZIPs, expanded folders and distinct IDs. Restart the service, then select **Install**. Uninstall from the catalog before removing packages from disk.
- Apps from before SDK 1.0 (V11 and older) cannot read today's packages and show an error for each plugin. With `MARKET_NOTICE_FOR_OLD_APPS=1`, they show for each plugin that a new app is needed, and never offer to run it. Other clients get the same packages and publisher signatures as without it, but at most four earlier releases instead of five. Remove the setting when nobody uses such an app any more.
- The combined catalog must fit the [SDK size and file limits](../README.md). Startup checks the ZIP and expanded file digests against the index, compares every ZIP file with the expanded bytes and checks active dependencies. A mixed release fails these checks. Publish the entire catalog from one build.
- Back up the volume and prior catalog before upgrading. The index itself must come from a trusted source. The UI cannot upload arbitrary executable code. Keep the admin token out of Git and public URLs.

Run `node --test marketplace/test/*.test.mjs` from the SDK root after `npm run market:build` to check the HTTP service and persistence with a disposable data folder.

## Release checks

Each ID has one descriptor, which can list up to five earlier releases in `releases` (see [earlier releases](../docs/command-line.md#earlier-releases)). The service checks the files and signature of each, serves them by their `sha256`, and rejects duplicate IDs. `node marketplace/build.mjs` keeps two earlier releases of each plugin; set `MARKET_KEEP` to another number. Keep the `sha256` query parameter through the proxy. Use `doctor --affine` with the target client version for plugins declaring an AFFiNE engine range. Each host checks its actual version before enabling a package.

Back up the image, catalog, proxy configuration and selection volume together. Test on a copy before switching clients. Verify approvals, an offline restart and a rollback between two plugin releases built for SDK 1.0.0. A rollback restores cached plugin code while that revision remains available locally. It leaves document and device data in place.
