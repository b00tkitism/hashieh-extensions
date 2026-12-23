// The server of `dev --serve`, for the developer mode of AFFiNE. It listens on
// this computer only and sends what the last successful build published.
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";

export const defaultPort = 8791;
/** Keeps the address the same when `dev` starts again. */
export const tokenFile = ".serve-token";

// What may be given, with the address to listen on and its name in a URL.
const addresses = new Map([
  ["127.0.0.1", ["127.0.0.1", "127.0.0.1"]],
  ["localhost", ["127.0.0.1", "localhost"]],
  ["::1", ["::1", "[::1]"]],
  ["[::1]", ["::1", "[::1]"]],
]);

const types = {
  ".css": "text/css",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * The files of a development catalog by their path, or undefined while a build
 * is replacing them. Nothing else in the folder is ever sent.
 */
async function snapshot(out) {
  const files = new Map();
  const add = (path, body) => files.set(path, { body, hash: sha(body) });
  try {
    for (const name of ["index.json", "revision.json"]) {
      add(name, await readFile(join(out, name)));
    }
    for (const entry of JSON.parse(files.get("index.json").body)) {
      for (const [name, hash] of Object.entries(entry.files)) {
        const path = `${entry.id}/${name}`;
        add(path, await readFile(join(out, entry.id, name)));
        if (files.get(path).hash !== hash) {
          return undefined;
        }
      }
    }
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
  return files;
}

async function readToken(out) {
  const saved = await readFile(join(out, tokenFile), "utf8").catch(() => "");
  return /^[\w-]{22}$/.test(saved) ? saved : undefined;
}

/**
 * Serve the development catalog in `out`. Only a loopback `host` is accepted.
 * The address holds a random part, so that other web pages in a browser cannot
 * read your source code. Call `update` after each build.
 */
export async function serve({ out, port = defaultPort, host = "127.0.0.1" }) {
  const address = addresses.get(host);
  if (!address) {
    throw Error(
      `dev --serve listens on this computer only: 127.0.0.1, ::1 or localhost, not ${host}`,
    );
  }
  const [bind, name] = address;
  const saved = await readToken(out);
  const token = saved ?? randomBytes(16).toString("base64url");
  let stored = !!saved;
  let files = (await snapshot(out)) ?? new Map();
  const allowed = new Set();

  function answer(request, response) {
    const send = (status, headers, body) => {
      response.writeHead(status, {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
        // A file opened as a page of this address must not run anything.
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        ...headers,
      });
      response.end(body);
    };
    // A web page can point its own name at this computer. It sends that name.
    if (!allowed.has(request.headers.host?.toLowerCase())) {
      return send(403);
    }
    if (request.method === "OPTIONS") {
      return send(204, {
        "Access-Control-Allow-Headers": "*",
        "Access-Control-Allow-Methods": "GET, HEAD",
        // Chrome asks before a public page reaches this computer.
        "Access-Control-Allow-Private-Network": "true",
      });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return send(405, { Allow: "GET, HEAD, OPTIONS" });
    }
    let path;
    let wanted;
    try {
      const url = new URL(request.url, "http://localhost");
      wanted = url.searchParams.get("sha256");
      const prefix = `/${token}/`;
      if (url.pathname.startsWith(prefix)) {
        path = decodeURIComponent(url.pathname.slice(prefix.length));
      }
    } catch {
      return send(400);
    }
    const file = files.get(path);
    if (!file || (wanted !== null && wanted !== file.hash)) {
      return send(404);
    }
    send(
      200,
      {
        "Content-Type": types[extname(path)] ?? "application/octet-stream",
        "Content-Length": file.body.length,
      },
      file.body,
    );
  }

  const server = createServer(answer);
  await new Promise((resolve, reject) => {
    server.once("error", (error) =>
      reject(
        error.code === "EADDRINUSE"
          ? Error(`Port ${port} is in use. Pass another one with --port`)
          : error,
      ),
    );
    server.listen(port, bind, resolve);
  });
  const used = server.address().port;
  for (const loopback of ["127.0.0.1", "localhost", "[::1]"]) {
    allowed.add(`${loopback}:${used}`);
    // A browser leaves out the port of plain HTTP.
    if (used === 80) {
      allowed.add(loopback);
    }
  }
  return {
    url: `http://${name}:${used}/${token}/`,
    async update() {
      files = (await snapshot(out)) ?? files;
      if (!stored) {
        await mkdir(out, { recursive: true });
        await writeFile(join(out, tokenFile), token, { mode: 0o600 });
        stored = true;
      }
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
