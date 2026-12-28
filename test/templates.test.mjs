// The templates of create-hashieh-plugin. test/integration/templates.mjs also
// typechecks and runs them in the test kit, with a checkout.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import { compile } from "../packages/cli/build.mjs";
import { diagnose, inspectSource } from "../packages/cli/doctor.mjs";

const names = [
  "ai",
  "block",
  "command",
  "inline",
  "internals",
  "lit",
  "react",
  "view",
];
const create = (dir, ...args) =>
  execFileSync(process.execPath, ["packages/cli/create.mjs", ...args, dir], {
    stdio: "pipe",
    encoding: "utf8",
  });

test("the templates are the ones that the help names", async () => {
  assert.deepEqual(
    (await readdir("packages/cli/templates")).sort(),
    [...names].sort(),
  );
  const help = execFileSync(
    process.execPath,
    ["packages/cli/create.mjs", "--help"],
    { encoding: "utf8" },
  );
  for (const name of names) assert.match(help, new RegExp(`\\n  ${name}\\s`));
});

for (const name of names) {
  test(`template ${name} makes a valid plugin that builds`, async (t) => {
    const tmp = await mkdtemp(join(tmpdir(), "affine-template-"));
    t.after(() => rm(tmp, { force: true, recursive: true }));
    const dir = join(tmp, name);
    create(dir, "org.example.sample", "--template", name);
    const { manifest } = inspectSource(dir);
    assert.deepEqual(diagnose([manifest]).errors, []);
    for (const file of await readdir(dir)) {
      assert.doesNotMatch(await readFile(join(dir, file), "utf8"), /__ID__/);
    }
    // What `npm install` would give. The app supplies React and Lit.
    await mkdir(join(tmp, "node_modules/@hashieh-ext"), { recursive: true });
    await symlink(
      resolve("packages/api"),
      join(tmp, "node_modules/@hashieh-ext/api"),
    );
    await compile(dir);
    assert((await readdir(join(dir, "dist"))).includes("renderer.js"));
  });
}

// The kit draws no blocks, so the block's view gets the little that it uses.
test("the block template writes the tick that the user made", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "affine-template-"));
  t.after(() => rm(tmp, { force: true, recursive: true }));
  const dir = join(tmp, "block");
  create(dir, "org.example.sample", "--template", "block");
  await mkdir(join(tmp, "node_modules/@hashieh-ext"), { recursive: true });
  await symlink(
    resolve("packages/api"),
    join(tmp, "node_modules/@hashieh-ext/api"),
  );
  await compile(dir);
  const plugin = await import(
    pathToFileURL(join(dir, "dist/renderer.js")).href
  );
  const elements = [];
  const element = () => {
    const made = {
      appendChild: (child) => child,
      setAttribute() {},
      remove() {},
    };
    elements.push(made);
    return made;
  };
  globalThis.document = { createElement: element };
  t.after(() => delete globalThis.document);

  let block;
  plugin.configure({ registerBlock: (value) => (block = value) });
  let written;
  let finished;
  const done = new Promise((resolve) => (finished = resolve));
  const current = {
    id: "note",
    canWrite: true,
    transact: (change) => change(),
    updateCustomBlock(_id, { props }) {
      written = props.done;
      finished();
    },
  };
  plugin.activate({
    commands: { register() {} },
    docs: { current: async () => current },
  });
  const line = {
    id: "line",
    docId: "note",
    readonly: false,
    props: { done: false },
    renderText: () => ({ dispose() {} }),
  };
  const view = block.mount(element(), line);
  const box = elements[1];
  box.checked = true;
  box.onchange();
  // A change to the line arrives before the tick is written.
  view.update(line);
  await done;
  assert.equal(written, true);
});

test("an unknown template creates nothing", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "affine-template-"));
  t.after(() => rm(tmp, { force: true, recursive: true }));
  assert.throws(
    () => create(join(tmp, "x"), "org.example.sample", "--template", "vue"),
    /Unknown template vue. Choose one of: ai, block/,
  );
  assert.deepEqual(await readdir(tmp), []);
});
