// The guides point at files and headings that exist.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

const sdk = resolve(import.meta.dirname, "..");
const markdown = (folder) =>
  readdirSync(join(sdk, folder))
    .filter((name) => name.endsWith(".md"))
    .map((name) => join(sdk, folder, name));
const files = [
  join(sdk, "README.md"),
  join(sdk, "AI.md"),
  ...markdown("docs"),
  ...readdirSync(join(sdk, "packages")).flatMap((name) =>
    markdown(`packages/${name}`),
  ),
];

/** The anchors of the headings, as GitHub makes them. */
const anchors = (file) =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => /^#{1,6} /.test(line))
    .map((line) =>
      line
        .replace(/^#+ /, "")
        .toLowerCase()
        .replace(/[^\p{Letter}\p{Number} _-]/gu, "")
        .replace(/ /g, "-"),
    );

test("every link between the guides leads somewhere", () => {
  const broken = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8").replace(/^```[\s\S]*?^```/gm, "");
    for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(link)) continue;
      const [path, anchor] = link.split("#");
      const target = path ? resolve(dirname(file), path) : file;
      const found =
        existsSync(target) &&
        (!anchor ||
          (statSync(target).isFile() && anchors(target).includes(anchor)));
      if (!found) broken.push(`${file.slice(sdk.length + 1)}: ${link}`);
    }
  }
  assert.deepEqual(broken, []);
});
