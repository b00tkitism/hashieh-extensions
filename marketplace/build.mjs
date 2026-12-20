import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { packagePlugin } from "../packages/cli/build.mjs";

// Keep the app's original five packages reproducible. Optional downloads live
// in this separate catalog and never have to be baked into an APK.
const out = resolve("marketplace/catalog");
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const entries = JSON.parse(await readFile("catalog/index.json", "utf8"));
for (const { id } of entries) {
  for (const name of [id, id + ".zip"])
    await cp(join("catalog", name), join(out, name), { recursive: true });
}
for (const name of (await readdir("addons")).sort()) {
  const dir = join("addons", name);
  if (name === "knowledge-graph") {
    const notices = [];
    for (const pkg of ["d3-force", "d3-dispatch", "d3-quadtree", "d3-timer"]) {
      const base = join("node_modules", pkg);
      notices.push(
        `${pkg} ${JSON.parse(await readFile(join(base, "package.json"))).version}`,
        await readFile(join(base, "LICENSE"), "utf8"),
      );
    }
    await writeFile(join(dir, "THIRD-PARTY.txt"), notices.join("\n"));
  }
  const plugin = await packagePlugin(dir, out);
  if (entries.some((p) => p.id === plugin.id))
    throw Error("Duplicate plugin: " + plugin.id);
  entries.push(plugin);
  console.log(plugin.id, plugin.version, plugin.zipSha256);
}
await writeFile(
  join(out, "index.json"),
  JSON.stringify(entries, null, 2) + "\n",
);
