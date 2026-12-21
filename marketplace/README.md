# BetterAFFiNE marketplace

The marketplace runs next to your existing deployment. It serves reviewed packages to BetterAFFiNE clients and stores selections per catalog. It never needs a database connection, an AFFiNE account or a copy of your notes.

## Run it

From the `marketplace/` directory, create an admin token once. Keep the token in a password manager and keep `.env` private.

```sh
umask 077
test -e .env || printf 'MARKET_ADMIN_TOKEN=%s\n' "$(openssl rand -hex 32)" >.env
docker compose up -d --build
```

With the prebuilt `BetterAFFiNE-marketplace-linux-x64.tar.gz`, use `docker image load -i BetterAFFiNE-marketplace-linux-x64.tar.gz` and `docker compose up -d --no-build` instead. The service listens at `127.0.0.1:8789` and stores `selection.json` in the Compose `selections` volume. Use one instance per volume. To run directly from the SDK root with Node 22.24+, export `MARKET_ADMIN_TOKEN` or set `MARKET_ADMIN_TOKEN_FILE` to a protected file, then run `npm ci`, `npm run market:build`, `npm run market:start`.

## Connect every client to one catalog

The current packages require BetterAFFiNE V11 (SDK 1.4). See [Support both V10 and V11](#support-both-v10-and-v11) before upgrading a shared server. Use the same steps on desktop, web, mobile web and Android:

1. Open **Settings → Plugins → Add plugin**. Enter the full HTTPS URL from **Shared catalog**, for example `https://extensions.example.org/web/plugins/`. A directory or its `index.json` URL works. An address with no path selects the separate `/plugins/` feed.
2. Verify the address before choosing **Save and reload**. This setting is separate from the workspace sync server. Web and mobile web save it for the current account and require a working `/api/auth/session` endpoint. Desktop and Android save the server on the device.
3. Choose **Install** under **Available from server**. Review the source URL, ID, permissions and fingerprint. Only approve code you trust with your documents. Install dependencies first. Changing the source URL or any listed file requires approval again, even at the same version.
4. **Disable** keeps the plugin installed. **Remove** hides it until you choose **Add plugin → Reinstall** and approve it again. To disconnect the entire catalog, use **Disconnect and reload**.

The shared catalog initially offers seven plugins. V11 starts with zero installed and accepts installations only from a selected HTTPS catalog. Publishing an entry makes it available for users to review. Each user chooses which plugins to install, including **Knowledge graph** and **[Excalidraw whiteboards](../README.md#excalidraw-whiteboards)**. The host checks platform support before running a plugin.

Upgrading preserves `selection.json`. To offer whiteboards on an existing service, publish the updated catalog and choose **Shared catalog → Excalidraw whiteboards → Install** in the admin UI. Clients can then review and enable the plugin without rebuilding BetterAFFiNE. The legacy Android selection is separate.

## Route the public catalogs

Use your own TLS certificates and proxy. To publish the shared catalog at `/web/plugins/`, place this Nginx location **inside the existing AFFiNE HTTPS server**, ahead of any static asset rules. Clients only contact a catalog after the user selects it. Keep any existing legacy `/plugins/` routing intact.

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

Sign in at the extension hostname with the admin token. Choose **Shared catalog** (`/web/plugins/`, stored as `web` in `selection.json`) for current clients. **Android add-ons** (`/plugins/`, stored as `android`) preserves the independent selection for older Android clients using **Settings → Plugins → Server**. That feed initially includes only Knowledge graph. Its five bundled entries are managed on the device.

Use **Install**, the enabled switch or **Uninstall** to change the selected catalog. Disabling keeps an item installed; uninstalling returns it to Available. Clients see the change on their next online reload. The marketplace checks for missing dependencies, cycles, incompatible versions and dependency trees with no common platform. Disable dependents first. Check **Details → Platforms** before rollout: a package may support only some clients.

Removing a package from a catalog preserves local preferences and synced data. Clients can keep using verified cached files while a selected catalog is unreachable. Web clients still need a working session endpoint. A local disable survives a server reinstall. For web recovery, use `?plugins=off` or restore the original `/plugins/` routing.

## Publish updates

The SDK GitHub Actions workflow produces `plugin-catalog` for the five packages in `plugins/` and `marketplace-catalog` for all seven. To publish a reviewed revision without rebuilding a client:

- Rebuild only the marketplace container from the updated SDK checkout, keeping its volume. Alternatively, extract the reviewed `marketplace-catalog` artifact and mount its directory read-only at `/app/catalog` in the container. Recreate the service to pick up the mount.
- To add other trusted plugins, mount a separate generated catalog at `/extra:ro` and set `MARKET_EXTRA_CATALOG=/extra`. It must have an `index.json` in the same format as the SDK catalog, ZIPs, expanded folders and distinct IDs. Restart the service, then select **Install**. Uninstall from both feeds before removing packages from disk.
- The combined catalog must fit the [SDK size and file limits](../README.md). Startup checks the ZIP and expanded file digests against the index, compares every ZIP file with the expanded bytes and checks active dependencies. A mixed release fails these checks. Publish the entire catalog from one build.
- Back up the volume and prior catalog before upgrading. The index itself must come from a trusted source. The UI cannot upload arbitrary executable code. Keep the admin token out of Git and public URLs.

Run `node --test marketplace/test/*.test.mjs` from the SDK root after `npm run market:build` to check the HTTP service and persistence with a disposable data folder.

## Support both V10 and V11

1. Before replacing the service, preserve the complete deployed V10 catalog from `/app/catalog` including `index.json`, expanded files and ZIPs. Verify its checksums against the deployed release. Rebuilding the same version can yield different approvals. Keep the existing `selection.json`, image and proxy configuration for rollback.
2. Mount that directory read-only alongside the V11 catalog. For example, add this to `compose.override.yaml`, with `./catalog-v10` readable by the container's `node` user:

   ```yaml
   services:
     marketplace:
       environment:
         MARKET_PREVIOUS_CATALOG: /previous
       volumes:
         - ./catalog-v10:/previous:ro
   ```

3. Test the new service on a copy of the selection volume. Startup verifies both package sets and validates enabled dependencies in each. For every changed ID in both catalogs, V10 reads the original descriptor and V11 selects the compatible entry from `variants`. Unqualified asset URLs deliver the base package. Requests with `?sha256=…` select the matching file from either package. Preserve the query string through the proxy and CDN. Disable shared caching of these paths or include the complete query in the cache key.
4. Compare the public base descriptors with the V10 index. Fetch and verify the bytes for every hash in both versions. Check the legacy Android feed separately. Keep the catalog URL stable. `/download/<id>.zip` is the current administrative download; clients use the expanded files.
5. In V11, review **Settings → Plugins → Updates**, open each plugin’s details and approve its exact checksum. Update Block index before Linked blocks and Block tools. PDF annotations is optional for the new Linked blocks. A previous client package stays available for local code rollback while its verified files are cached and the corresponding update is still listed. Users should save and export local work before downgrading.

Keep the previous mount until all older clients have upgraded. For a server rollback, restore the previous image and matching selection backup together. Changing the published revision can require users to approve the older bytes again.
