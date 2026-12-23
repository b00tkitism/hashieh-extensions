#!/usr/bin/env node
import { run } from "./run.mjs";

const usage = `Usage: affine-plugin <command> [options]

  build [folder]              Compile a plugin into its dist folder
  dev [folder]                Rebuild a catalog for testing after each change
  pack [folder]               Write one plugin as a ZIP and as files, without
                              an index that a client can install from
  catalog [folder|zip...]     Write plugins as a catalog that clients can
                              install from, replacing the plugins it listed
  all                         The same for every folder in ./plugins
  doctor [folder...]          Check manifests, dependencies and files
  types <package...>          Copy the types that other plugins publish for
                              their exports

Options
  --out <folder>              Where to write. Default: .affine-dev for dev,
                              types for types and catalog for the others
  --with <package>            Add a plugin that this one needs: its source
                              folder, a ZIP, an unpacked package or a catalog.
                              For dev and doctor. Can be repeated
  --catalog <folder|file>     For doctor: the same as --with
  --platform <name>           For doctor: web, desktop, mobile, ios or android
  --affine <version>          For doctor: an exact AFFiNE version
  --allow-same-version        For all: accept plugins whose files changed since
                              the last catalog in this folder without a higher
                              version
  --sourcemap                 Include a source map with your source code in a
                              build. The dev command always does
  --verbose                   Print the stack of an error
  --version, --help

Folders default to the current one.`;

await run("affine-plugin", usage, async () => {
  const { main } = await import("./commands.mjs");
  return main;
});
