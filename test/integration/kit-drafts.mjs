// The draft autosave of the Excalidraw plugin on a full device, with the real
// local storage of the host: at a commit and at the last write of the writer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@hashieh-ext/test-kit";

import { autosave, drafts } from "../../addons/excalidraw/drafts.ts";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");

const release = {
  manifest: {
    id: "org.example.drafts",
    name: "Drafts",
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    main: "dist/renderer.js",
    platforms: ["web"],
    capabilities: ["storage"],
  },
  create: () => ({ activate: (ctx) => ({ ctx }) }),
};

async function setup(t) {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(release);
  const { ctx } = editor.exports;
  let scene = "first";
  const reports = [];
  const draft = autosave(
    ctx,
    "doc",
    () => ({ name: "Plan", scene }),
    (message) => reports.push(message),
  );
  const saved = async (context = ctx) => {
    const store = await drafts(context, "doc");
    return Promise.all((await store.list()).map((item) => store.get(item)));
  };
  return {
    editor,
    draft,
    reports,
    saved,
    draw(next) {
      scene = next;
      draft.changed();
    },
  };
}

test("a full device keeps the drawing and tells the user", async (t) => {
  const { editor, draft, reports, saved, draw } = await setup(t);
  editor.storage.fail("write", "quota");
  draw("first");
  assert.equal(await draft.checkpoint(), false);
  assert.match(reports.at(-1), /Export your drawing/);
  editor.storage.recover();
  assert.deepEqual(await saved(), []);
  assert.equal(await draft.checkpoint(), true);
  assert.deepEqual(await saved(), ["first"]);
});

test("the last drawing is kept when the device is full as the plugin stops", async (t) => {
  const { editor, saved, draw } = await setup(t);
  draw("last");
  editor.storage.fail("write", "quota");
  await editor.plugin(release.manifest.id).disable();
  const notice = await editor.ui.waitFor(() => editor.ui.notices()[0]);
  assert.match(notice.text, /could not save its last changes/);
  editor.storage.recover();
  notice.click("Options");
  const dialog = await editor.ui.waitFor(() => editor.ui.panels()[0]);
  assert.match(dialog.text, /stay in memory until this page closes/);
  dialog.click("Try again");
  await editor.ui.waitFor(() => !editor.ui.panels().length);
  await editor.plugin(release.manifest.id).enable();
  assert.deepEqual(await saved(editor.context), ["last"]);
});
