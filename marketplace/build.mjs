import { cp, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { packageBoards } from "../addons/excalidraw/build.mjs";
import { buildCatalog, packagePlugin } from "../packages/cli/build.mjs";
import { limits, readBounded, validId } from "../packages/cli/catalog.mjs";

// Keep the app's original five packages reproducible. Optional downloads live
// in this separate catalog and never have to be baked into an APK.
await buildCatalog(
  resolve("marketplace/catalog"),
  async (out) => {
    const entries = JSON.parse(readBounded("catalog/index.json", limits.index));
    for (const { id, releases } of entries) {
      if (!validId(id)) {
        throw Error(`Invalid plugin: ${id}`);
      }
      const names = [id, id + ".zip"];
      if (releases) {
        names.push(join("releases", id));
      }
      for (const name of names) {
        await cp(join("catalog", name), join(out, name), { recursive: true });
      }
    }
    for (const name of (await readdir("addons")).sort()) {
      const dir = join("addons", name);
      if (name === "knowledge-graph") {
        const notices = [];
        for (const pkg of [
          "d3-force",
          "d3-dispatch",
          "d3-quadtree",
          "d3-timer",
        ]) {
          const base = join("node_modules", pkg);
          notices.push(
            `${pkg} ${JSON.parse(await readFile(join(base, "package.json"))).version}`,
            await readFile(join(base, "LICENSE"), "utf8"),
          );
        }
        await writeFile(join(dir, "THIRD-PARTY.txt"), notices.join("\n"));
      }
      const plugin =
        name === "excalidraw"
          ? await packageBoards(out)
          : await packagePlugin(dir, out);
      entries.push(plugin);
      console.log(plugin.id, plugin.version, plugin.zipSha256);
    }
    // The showcase is an example. A test copy asks for it with BA_SHOWCASE=1.
    if (process.env.BA_SHOWCASE === "1") {
      const plugin = await packagePlugin("examples/showcase", out);
      entries.push(plugin);
      console.log(plugin.id, plugin.version, plugin.zipSha256);
    }
    return entries;
    // Clients can lag behind, or hold the index from before a publication.
  },
  undefined,
  { keep: Number(process.env.MARKET_KEEP ?? 2) },
);
