import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { serve } from "../packages/cli/serve.mjs";

const cli = resolve("packages/cli/bin.mjs");
const creator = resolve("packages/cli/create.mjs");
const id = "org.example.served";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function scaffold(t) {
  const root = await mkdtemp(join(tmpdir(), "affine-serve-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const result = spawnSync(process.execPath, [creator, id, "plugin"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return join(root, "plugin");
}

/** A running `dev --serve`, and the address that it prints. */
async function start(t, dir, ...args) {
  const child = spawn(process.execPath, [cli, "dev", "--serve", ...args], {
    cwd: dir,
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill("SIGKILL"));
  let output = "";
  const exit = once(child, "exit");
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8").on("data", (text) => (output += text));
  }
  await until(() => {
    assert.equal(child.exitCode, null, output);
    return /Developer mode address: \S+/.test(output);
  });
  return {
    url: output.match(/Developer mode address: (\S+)/)[1],
    async stop() {
      child.kill("SIGINT");
      const [code] = await exit;
      return code;
    },
  };
}

async function until(check) {
  for (let i = 0; i < 1500; i++) {
    const found = await check();
    if (found) {
      return found;
    }
    await setTimeout(20);
  }
  assert.fail("timed out");
}

const get = (url, options) => fetch(url, { redirect: "error", ...options });
const json = async (url) => (await get(url)).json();

/** `fetch` chooses the Host header itself. */
function status(url, headers) {
  return new Promise((done, reject) => {
    const sent = request(url, { headers }, (response) => {
      response.resume();
      done(response.statusCode);
    });
    sent.on("error", reject).end();
  });
}

test("dev --serve sends each build to this computer only", async (t) => {
  const dir = await scaffold(t);
  const dev = await start(t, dir, "--port", "0");
  assert.match(dev.url, /^http:\/\/127\.0\.0\.1:\d+\/[\w-]{22}\/$/);
  const file = (path) => new URL(path, dev.url).href;

  const response = await get(file("index.json"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.match(response.headers.get("content-security-policy"), /sandbox/);
  const [entry] = await response.json();
  assert.equal(entry.id, id);
  for (const [name, hash] of Object.entries(entry.files)) {
    const body = await get(file(`${id}/${name}?sha256=${hash}`));
    assert.equal(body.status, 200, name);
    assert.equal(sha(Buffer.from(await body.arrayBuffer())), hash, name);
  }
  const script = `${id}/dist/renderer.js`;
  assert.equal(
    (await get(file(script))).headers.get("content-type"),
    "text/javascript",
  );
  assert.equal(
    (await get(file(`${script}?sha256=${"0".repeat(64)}`))).status,
    404,
  );

  // Only what the build lists, under the address that was printed.
  for (const path of [
    ".serve-token",
    `${id}.zip`,
    `${id}/..%2f..%2frenderer.ts`,
    "../index.json",
    "/index.json",
  ]) {
    assert.equal((await get(file(path))).status, 404, path);
  }
  assert.equal((await get(file("index.json"), { method: "POST" })).status, 405);
  const preflight = await get(file("index.json"), {
    method: "OPTIONS",
    headers: { "Access-Control-Request-Private-Network": "true" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-private-network"),
    "true",
  );

  // A page that points its own name at this computer is turned away.
  const { port } = new URL(dev.url);
  assert.equal(await status(file("index.json"), { host: "evil.test" }), 403);
  assert.equal(
    await status(file("index.json"), { host: `localhost:${port}` }),
    200,
  );

  const { time } = await json(file("revision.json"));
  const source = join(dir, "renderer.ts");
  await writeFile(
    source,
    (await readFile(source, "utf8")).replace("Hello from", "Changed by"),
  );
  await until(async () => (await json(file("revision.json"))).time > time);
  assert.match(await (await get(file(script))).text(), /Changed by/);

  // A failed build leaves the last good one to be served.
  const good = await json(file("revision.json"));
  await writeFile(source, "export function activate( {");
  await setTimeout(600);
  assert.deepEqual(await json(file("revision.json")), good);
  assert.match(await (await get(file(script))).text(), /Changed by/);
  assert.equal(await dev.stop(), 0);
});

test("dev --serve keeps its address and says why it cannot start", async (t) => {
  const dir = await scaffold(t);
  const first = await start(t, dir, "--port", "0", "--host", "localhost");
  const { port } = new URL(first.url);
  assert.match(first.url, /^http:\/\/localhost:/);
  const saved = join(dir, ".hashieh-dev/.serve-token");
  assert.equal((await stat(saved)).mode & 0o077, 0);

  const taken = spawnSync(
    process.execPath,
    [cli, "dev", "--serve", "--port", port, "--out", "other"],
    { cwd: dir, encoding: "utf8", timeout: 30000 },
  );
  assert.equal(taken.status, 1);
  assert.match(taken.stderr, /in use.*--port/);
  assert.equal(await first.stop(), 0);

  const again = await start(t, dir, "--port", port, "--host", "localhost");
  assert.equal(again.url, first.url);
  assert.equal(await again.stop(), 0);

  for (const [args, message] of [
    [["--serve", "--host", "0.0.0.0"], /this computer only/],
    [["--serve", "--host", "192.168.1.2"], /this computer only/],
    [["--serve", "--port", "http"], /--port takes/],
    [["--port", "8791"], /belong to --serve/],
  ]) {
    const result = spawnSync(process.execPath, [cli, "dev", ...args], {
      cwd: dir,
      encoding: "utf8",
      timeout: 30000,
    });
    assert.equal(result.status, 1, args.join(" "));
    assert.match(result.stderr, message);
  }
});

test("a build that is being replaced is not served in part", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "affine-serve-"));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const write = (name, value) => writeFile(join(dir, name), value);
  await write(
    "index.json",
    JSON.stringify([{ id, files: { "a.js": sha("a") } }]),
  );
  await write("revision.json", '{"time":1}');
  const server = await serve({ out: dir, port: 0 });
  t.after(server.close);
  // The package is not there yet.
  assert.equal((await get(new URL("index.json", server.url))).status, 404);
});
