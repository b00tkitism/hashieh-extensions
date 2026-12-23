import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import {
  readFileSync,
  mkdirSync,
  renameSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { join, resolve, extname } from "node:path";
import { pathToFileURL } from "node:url";
import {
  encodeCatalog,
  limits,
  readBounded,
  readIndexedPackage,
} from "create-affine-plugin/catalog.mjs";
import {
  changelogText,
  conflictsBetween,
  findConflicts,
} from "create-affine-plugin/manifest.mjs";
import semver from "semver";

const here = import.meta.dirname;
const publishedByDefault = new Set([
  "ir.abnoos.graph",
  "ir.abnoos.excalidraw",
  "ir.abnoos.annotations",
  "ir.abnoos.block-index",
  "ir.abnoos.flashcards",
  "ir.abnoos.linked",
  "ir.abnoos.workbench",
]);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const mime = {
  ".json": "application/json",
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".zip": "application/zip",
  ".wasm": "application/wasm",
};
function platforms(manifest) {
  return ["web", "desktop", "mobile", "android"].filter(
    (platform) =>
      manifest.platforms.includes(platform) ||
      (platform === "android" && manifest.platforms.includes("mobile")),
  );
}

// Read trusted, operator-supplied catalogs once. Requests access only verified
// bytes held in the map. No HTTP endpoint can upload, replace or evaluate code.
export function loadCatalog(roots) {
  const packages = new Map();
  const catalogs = roots.map((root) => {
    const entries = JSON.parse(
      readBounded(join(root, "index.json"), limits.index),
    );
    if (!Array.isArray(entries)) {
      throw Error("Expected a plugin catalog array");
    }
    return { root, entries };
  });
  // An extra catalog can make the combined feed too large for clients.
  encodeCatalog(catalogs.flatMap(({ entries }) => entries));
  for (const { root, entries } of catalogs) {
    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw Error("Invalid catalog descriptor");
      }
      const { id, enabled } = entry;
      if (packages.has(id) || Object.hasOwn(entry, "variants")) {
        throw Error(`Invalid or duplicate plugin: ${id}`);
      }
      if (enabled !== undefined && enabled !== true) {
        throw Error(`Use the marketplace selection to disable ${id}`);
      }
      const plugin = readIndexedPackage(root, entry);
      packages.set(id, plugin);
    }
  }
  return packages;
}

/** Checks a selection and returns the manifests in it, by plugin ID. */
function validate(packages, state) {
  const selection = state?.web;
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) {
    throw Error(`Invalid web selection: expected a table of plugin IDs.`);
  }
  // A package and its entire dependency tree must work on the same client.
  const compatible = new Map(),
    visiting = new Set();
  function check(id) {
    if (compatible.has(id)) {
      return compatible.get(id);
    }
    if (visiting.has(id)) {
      throw Error("Dependency cycle: " + id);
    }
    visiting.add(id);
    const { manifest: m } = packages.get(id);
    let available = platforms(m);
    for (const [dep, range] of Object.entries(m.dependencies ?? {})) {
      const p = packages.get(dep);
      if (
        !p ||
        selection[dep] !== "enabled" ||
        !semver.satisfies(p.entry.version, range)
      ) {
        throw Error(`${m.name} requires ${dep} ${range} in this catalog.`);
      }
      const supported = check(dep);
      available = available.filter((platform) => supported.includes(platform));
      if (!available.length) {
        throw Error(`${m.name} and its dependencies have no common platform.`);
      }
    }
    visiting.delete(id);
    compatible.set(id, available);
    return available;
  }
  for (const [id, status] of Object.entries(selection)) {
    const p = packages.get(id);
    if (
      !p ||
      !["enabled", "disabled"].includes(status) ||
      !platforms(p.manifest).length
    ) {
      throw Error(
        `Invalid web selection: ${id}. Uninstall before deleting a package.`,
      );
    }
    if (status === "enabled") {
      check(id);
    }
  }
  // Its dependencies can keep a plugin off some of its own platforms.
  return new Map(
    [...compatible].map(([id, available]) => [
      id,
      { ...packages.get(id).manifest, platforms: available },
    ]),
  );
}

export function marketplace({ token, data, roots = [join(here, "catalog")] }) {
  if (typeof token !== "string" || token.length < 32 || /\s/.test(token)) {
    throw Error(
      "Set MARKET_ADMIN_TOKEN to a random secret of at least 32 characters.",
    );
  }
  const packages = loadCatalog(roots);
  const entries = [...packages.values()].map(({ entry }) => entry);
  const site = new Map(
    ["index.html", "store.css", "store.js"].map((file) => [
      "/" + file,
      readFileSync(join(here, "public", file)),
    ]),
  );
  const file = join(data, "selection.json");
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const initial = { web: {} };
  for (const { manifest } of packages.values()) {
    if (publishedByDefault.has(manifest.id) && platforms(manifest).length) {
      initial.web[manifest.id] = "enabled";
    }
  }
  function save(next) {
    writeFileSync(file + ".tmp", JSON.stringify(next, null, 2) + "\n", {
      mode: 0o600,
    });
    renameSync(file + ".tmp", file);
    return next;
  }
  let state = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : initial;
  // Earlier releases could save such a pair. Clients settle it by themselves,
  // so keep serving the catalog and leave the choice to the operator.
  for (const conflict of findConflicts(validate(packages, state).values())) {
    console.warn(`${conflict}. Unpublish one of these plugins.`);
  }
  if (state === initial) {
    save(state);
  }
  const listing = [...packages.values()].map(({ manifest: m, entry }) => ({
    id: m.id,
    name: m.name,
    version: m.version,
    description: m.description,
    platforms: m.platforms,
    capabilities: m.capabilities ?? [],
    dependencies: m.dependencies ?? {},
    optionalDependencies: m.optionalDependencies ?? {},
    sdkVersion: m.sdkVersion,
    affine: m.engines?.affine,
    changelog: changelogText(m),
    tier: m.tier,
    zipSha256: entry.zipSha256,
  }));
  const revision = () => sha(JSON.stringify([state, listing]));
  const expected = Buffer.from(sha("Bearer " + token));
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    const send = (status, body, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    const fail = (status, error) => send(status, { error });
    const snapshot = () =>
      send(200, { items: listing, state, revision: revision() });
    try {
      const path = (req.url ?? "").split("?")[0];
      if (path === "/api/selection") {
        if (
          !timingSafeEqual(
            expected,
            Buffer.from(sha(req.headers.authorization ?? "")),
          )
        ) {
          return fail(401, "Invalid admin token.");
        }
        if (req.method === "GET") {
          return snapshot();
        }
        if (req.method !== "PUT") {
          return fail(405, "Method not allowed");
        }
        if (req.headers["content-type"] !== "application/json") {
          return fail(415, "Expected JSON");
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 2048) {
            return fail(413, "Request too large");
          }
          chunks.push(chunk);
        }
        let change;
        try {
          change = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          return fail(400, "Invalid JSON");
        }
        const { id, target, status, revision: previous } = change ?? {};
        if (previous !== revision()) {
          return fail(409, "The catalog changed. Refresh and retry.");
        }
        const item = packages.get(id);
        if (
          !item ||
          target !== "web" ||
          !platforms(item.manifest).length ||
          !["enabled", "disabled", "removed"].includes(status)
        ) {
          return fail(400, "Unsupported selection.");
        }
        const next = structuredClone(state);
        if (status === "removed") {
          delete next.web[id];
        } else {
          next.web[id] = status;
        }
        try {
          const published = validate(packages, next);
          const added = status === "enabled" && published.get(id);
          for (const other of added ? published.values() : []) {
            // Users of this catalog could not enable both.
            const [conflict] = conflictsBetween(other, added);
            if (conflict) {
              throw Error(`${conflict}. Publish only one of these plugins.`);
            }
          }
        } catch (e) {
          return fail(409, e.message);
        }
        state = save(next);
        return snapshot();
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        return fail(405, "Method not allowed");
      }
      const page = path === "/" ? "/index.html" : path;
      if (site.has(page)) {
        return send(200, site.get(page), mime[extname(page)]);
      }
      if (path === "/health") {
        return send(200, { ok: true });
      }
      const download = /^\/download\/([\w.-]+)\.zip$/.exec(path);
      if (download && packages.has(download[1])) {
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${download[1]}.zip"`,
        );
        return send(200, packages.get(download[1]).zip, mime[".zip"]);
      }
      const route = /^\/(?:web\/)?plugins\/(.+)$/.exec(path);
      if (route) {
        const enabled = state.web;
        res.setHeader("Access-Control-Allow-Origin", "*");
        if (route[1] === "index.json") {
          return send(
            200,
            entries.filter((entry) => enabled[entry.id] === "enabled"),
          );
        }
        const [id, ...parts] = route[1].split("/");
        const name = parts.join("/");
        const digest = new URLSearchParams(req.url.split("?")[1]).get("sha256");
        const selected = packages.get(id);
        const bytes =
          enabled[id] === "enabled" &&
          (digest === null || selected?.entry.files[name] === digest) &&
          selected?.bytes.get(name);
        if (bytes) {
          return send(
            200,
            bytes,
            mime[extname(name)] ?? "application/octet-stream",
          );
        }
      }
      return fail(404, "Not found");
    } catch (e) {
      console.error("Marketplace request failed:", e.message);
      if (!res.headersSent) {
        fail(500, "Could not complete the request.");
      }
    }
  });
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const token = process.env.MARKET_ADMIN_TOKEN_FILE
    ? readFileSync(process.env.MARKET_ADMIN_TOKEN_FILE, "utf8").trim()
    : process.env.MARKET_ADMIN_TOKEN;
  const roots = [join(here, "catalog")];
  if (process.env.MARKET_EXTRA_CATALOG) {
    roots.push(resolve(process.env.MARKET_EXTRA_CATALOG));
  }
  const server = marketplace({
    token,
    roots,
    data: process.env.MARKET_DATA ?? join(here, "data"),
  });
  server.listen(
    Number(process.env.PORT ?? 8789),
    process.env.HOST ?? "127.0.0.1",
    () => {
      console.log("Marketplace listening on port", server.address().port);
    },
  );
}
