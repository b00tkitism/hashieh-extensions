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
  readPackage,
  validId,
} from "create-affine-plugin/catalog.mjs";
import { unzipSync } from "fflate";
import semver from "semver";

const here = import.meta.dirname;
const bundled = new Set([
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
const targets = ["web", "android"];
const builtIn = (id, target) => target === "android" && bundled.has(id);
const supported = (m, target) =>
  m.platforms.includes(target) ||
  (target === "android" && m.platforms.includes("mobile"));

// Desktop receives the ZIP, while web and Android load individual files.
// Check each entry's size against the verified package before decompression.
function verifyArchive(id, zip, files) {
  const seen = new Set();
  const mismatch = `ZIP contents disagree with catalog: ${id}`;
  const archive = unzipSync(zip, {
    filter({ name, originalSize }) {
      if (seen.has(name) || seen.size >= limits.files) {
        throw Error(mismatch);
      }
      seen.add(name);
      if (name.endsWith("/")) {
        return false;
      }
      if (files.get(name)?.length !== originalSize) {
        throw Error(`${mismatch}/${name}`);
      }
      return true;
    },
  });
  for (const [name, bytes] of files) {
    if (!Object.hasOwn(archive, name) || !bytes.equals(archive[name])) {
      throw Error(`${mismatch}/${name}`);
    }
  }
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
      const { id, files, version, zipSha256 } = entry;
      if (!validId(id) || packages.has(id)) {
        throw Error(`Invalid or duplicate plugin: ${id}`);
      }
      if (!files || typeof files !== "object" || Array.isArray(files)) {
        throw Error(`Missing file digests: ${id}`);
      }
      const bytes = readPackage(join(root, id), Object.keys(files));
      for (const [file, body] of bytes) {
        if (sha(body) !== files[file]) {
          throw Error(`Integrity mismatch: ${id}/${file}`);
        }
      }
      if (!bytes.has("affine-plugin.json")) {
        throw Error(`Missing manifest: ${id}`);
      }
      const manifest = JSON.parse(bytes.get("affine-plugin.json"));
      const settings = manifest.contributes?.settings?.$ref;
      if (
        manifest.id !== id ||
        manifest.version !== version ||
        !semver.valid(version) ||
        manifest.main !== "dist/renderer.js" ||
        !bytes.has(manifest.main) ||
        entry.sha256 !== files[manifest.main] ||
        (manifest.node !== undefined &&
          (manifest.node !== "dist/node.js" || !bytes.has(manifest.node))) ||
        (manifest.contributes?.settings !== undefined &&
          (typeof settings !== "string" ||
            !bytes.has(settings.replace(/^\.\//, "")))) ||
        !Array.isArray(manifest.platforms) ||
        !["1.2.0", "1.1.0", "1.0.0"].some((v) =>
          semver.satisfies(v, manifest.apiVersion),
        ) ||
        (manifest.engines?.affine &&
          !semver.satisfies("0.27.5", manifest.engines.affine))
      ) {
        throw Error(`Manifest incompatible with this release: ${id}`);
      }
      const zip = readBounded(join(root, id + ".zip"), limits.package);
      if (sha(zip) !== zipSha256) {
        throw Error(`ZIP integrity mismatch: ${id}`);
      }
      verifyArchive(id, zip, bytes);
      packages.set(id, { entry, manifest, bytes, zip });
    }
  }
  return packages;
}

function validate(packages, state) {
  for (const target of targets) {
    const visited = new Set(),
      visiting = new Set();
    function check(id) {
      if (visited.has(id)) return;
      if (visiting.has(id)) throw Error("Dependency cycle: " + id);
      visiting.add(id);
      const { manifest: m } = packages.get(id);
      for (const [dep, range] of Object.entries(m.dependencies ?? {})) {
        const p = packages.get(dep);
        if (
          !p ||
          (!builtIn(dep, target) && state[target][dep] !== "enabled") ||
          !semver.satisfies(p.entry.version, range)
        )
          throw Error(`${m.name} requires ${dep} ${range} on ${target}.`);
        check(dep);
      }
      visiting.delete(id);
      visited.add(id);
    }
    for (const [id, status] of Object.entries(state[target])) {
      const p = packages.get(id);
      if (
        !p ||
        !["enabled", "disabled"].includes(status) ||
        builtIn(id, target) ||
        !supported(p.manifest, target)
      )
        throw Error(
          `Invalid ${target} selection: ${id}. Uninstall before deleting a package.`,
        );
      if (status === "enabled") check(id);
    }
  }
}

export function marketplace({ token, data, roots = [join(here, "catalog")] }) {
  if (typeof token !== "string" || token.length < 32 || /\s/.test(token))
    throw Error(
      "Set MARKET_ADMIN_TOKEN to a random secret of at least 32 characters.",
    );
  const packages = loadCatalog(roots);
  const site = new Map(
    ["index.html", "store.css", "store.js"].map((file) => [
      "/" + file,
      readFileSync(join(here, "public", file)),
    ]),
  );
  const file = join(data, "selection.json");
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const initial = { web: {}, android: {} };
  for (const {
    entry: { id },
    manifest,
  } of packages.values()) {
    if (bundled.has(id) || id === "ir.abnoos.graph") {
      for (const target of targets)
        if (!builtIn(id, target) && supported(manifest, target))
          initial[target][id] = "enabled";
    }
  }
  const read = () => JSON.parse(readFileSync(file, "utf8"));
  function save(next) {
    validate(packages, next);
    writeFileSync(file + ".tmp", JSON.stringify(next, null, 2) + "\n", {
      mode: 0o600,
    });
    renameSync(file + ".tmp", file);
    return next;
  }
  let state = existsSync(file) ? read() : save(initial);
  validate(packages, state);
  const listing = [...packages.values()].map(({ manifest: m, entry }) => ({
    id: m.id,
    name: m.name,
    version: m.version,
    description: m.description,
    platforms: m.platforms,
    capabilities: m.capabilities ?? [],
    dependencies: m.dependencies ?? {},
    tier: m.tier,
    bundled: bundled.has(m.id),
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
        )
          return fail(401, "Invalid admin token.");
        if (req.method === "GET") return snapshot();
        if (req.method !== "PUT") return fail(405, "Method not allowed");
        if (req.headers["content-type"] !== "application/json")
          return fail(415, "Expected JSON");
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2048) return fail(413, "Request too large");
        }
        let change;
        try {
          change = JSON.parse(body);
        } catch {
          return fail(400, "Invalid JSON");
        }
        const { id, target, status, revision: previous } = change ?? {};
        if (previous !== revision())
          return fail(409, "The catalog changed. Refresh and retry.");
        const item = packages.get(id);
        if (
          !item ||
          !targets.includes(target) ||
          !supported(item.manifest, target) ||
          builtIn(id, target) ||
          !["enabled", "disabled", "removed"].includes(status)
        )
          return fail(400, "Unsupported selection.");
        const next = structuredClone(state);
        if (status === "removed") delete next[target][id];
        else next[target][id] = status;
        try {
          validate(packages, next);
        } catch (e) {
          return fail(409, e.message);
        }
        state = save(next);
        return snapshot();
      }
      if (req.method !== "GET" && req.method !== "HEAD")
        return fail(405, "Method not allowed");
      const page = path === "/" ? "/index.html" : path;
      if (site.has(page)) return send(200, site.get(page), mime[extname(page)]);
      if (path === "/health") return send(200, { ok: true });
      const download = /^\/download\/([\w.-]+)\.zip$/.exec(path);
      if (download && packages.has(download[1])) {
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${download[1]}.zip"`,
        );
        return send(200, packages.get(download[1]).zip, mime[".zip"]);
      }
      const route = /^\/(web\/)?plugins\/(.+)$/.exec(path);
      if (route) {
        // Android's WebView requests the root feed without cookies. A web
        // reverse proxy maps the app's /plugins/ to our /web/plugins/ feed.
        const enabled = state[route[1] ? "web" : "android"];
        res.setHeader("Access-Control-Allow-Origin", "*");
        if (route[2] === "index.json")
          return send(
            200,
            [...packages.values()]
              .filter((p) => enabled[p.entry.id] === "enabled")
              .map((p) => p.entry),
          );
        const [id, ...parts] = route[2].split("/");
        const name = parts.join("/");
        const bytes =
          enabled[id] === "enabled" && packages.get(id)?.bytes.get(name);
        if (bytes)
          return send(
            200,
            bytes,
            mime[extname(name)] ?? "application/octet-stream",
          );
      }
      return fail(404, "Not found");
    } catch (e) {
      console.error("Marketplace request failed:", e.message);
      if (!res.headersSent) fail(500, "Could not complete the request.");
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
  if (process.env.MARKET_EXTRA_CATALOG)
    roots.push(resolve(process.env.MARKET_EXTRA_CATALOG));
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
