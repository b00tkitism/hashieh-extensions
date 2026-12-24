#!/usr/bin/env node
// Run by `npm publish` in every package of the SDK. A published package cannot
// be taken back, so it says first who may use it and where it comes from.
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const folder = resolve(process.argv[2] ?? ".");
const manifest = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
const missing = [
  !manifest.license && 'a "license" field',
  !existsSync(join(folder, "LICENSE")) && "a LICENSE file",
  !manifest.repository && 'a "repository" field',
  !manifest.description && 'a "description" field',
  !manifest.engines?.node && 'an "engines.node" field',
  !manifest.files && 'a "files" list',
  !existsSync(join(folder, "README.md")) && "a README.md",
].filter(Boolean);
if (missing.length) {
  console.error(
    `${manifest.name} cannot be published. It needs:\n` +
      missing.map((item) => `- ${item}`).join("\n"),
  );
  process.exit(1);
}
