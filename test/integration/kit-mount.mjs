// editor.mount: slots and views of a plugin on the test page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@affine-ext/test-kit";

const id = "org.example.mount";
const manifest = {
  id,
  name: "Mount",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "stable",
  main: "dist/renderer.js",
  platforms: ["web"],
  activation: ["onSlot:doc.sidebar"],
  contributes: {
    slots: [
      { id: `${id}.side`, slot: "doc.sidebar", title: "Side" },
      { id: `${id}.settings`, slot: "settings", title: "Settings" },
    ],
    views: [{ id: `${id}.page`, title: "Board" }],
  },
};

const open = async (t, activate) => {
  const lab = await createWorkspace({
    dom: true,
    checkout: process.env.AFFINE_CHECKOUT,
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install({ manifest, create: () => ({ activate }) });
  return editor;
};

test("a slot is updated in place and ends with its plugin", async (t) => {
  const log = [];
  const editor = await open(t, (ctx) => {
    ctx.ui.slots.register("doc.sidebar", (el, props) => {
      const note = el.appendChild(document.createElement("b"));
      note.textContent = props.docId;
      return {
        update: (next) => {
          note.textContent = next.docId;
        },
        dispose: () => log.push("disposed"),
      };
    });
  });
  const side = await editor.mount("doc.sidebar");
  const note = side.element.querySelector("b");
  assert.equal(note.textContent, "doc");
  side.update({ docId: "other" });
  assert.equal(side.element.querySelector("b"), note);
  assert.equal(note.textContent, "other");
  await editor.plugin(id).disable();
  assert.deepEqual(log, ["disposed"]);
  assert.equal(side.element.textContent, "");
  side.dispose();
  assert.equal(side.element.isConnected, false);
  assert.deepEqual(log, ["disposed"]);
});

test("a view follows its title, parameters and visibility", async (t) => {
  const seen = [];
  const editor = await open(t, (ctx) => {
    ctx.ui.views.register(`${id}.page`, (el, { params, view }) => {
      const draw = (next) => {
        el.textContent = next.item ?? "none";
      };
      draw(params);
      view.onDidChangeVisibility((visible) => seen.push(visible));
      const open = () => view.setParams({ item: "7" });
      el.onclick = () => {
        view.setTitle("Seven");
        open();
      };
      return { update: (next) => draw(next.params), dispose() {} };
    });
  });
  const page = await editor.mount(`${id}.page`);
  assert.equal(page.title, "Board");
  assert.equal(page.element.textContent, "none");
  page.element.firstElementChild.click();
  await editor.ui.waitFor(() => page.element.textContent === "7");
  assert.equal(page.title, "Seven");
  assert.deepEqual(page.params, { item: "7" });
  page.setVisible(false);
  page.setVisible(false);
  page.setVisible(true);
  assert.deepEqual(seen, [false, true]);
});

test("a mount that fails or was never registered says so", async (t) => {
  const editor = await open(t, (ctx) => {
    ctx.ui.slots.register("settings", () => {
      throw new Error("broken");
    });
  });
  await assert.rejects(editor.mount(`${id}.page`), /No plugin has registered/);
  // The settings slot has no activation event of its own.
  await editor.mount("doc.sidebar").catch(() => {});
  await assert.rejects(editor.mount("settings"), /broken/);
});

test("a view meets the host's rules in the kit as in the app", async (t) => {
  let handle;
  let kept = "";
  const seen = [];
  const editor = await open(t, (ctx) => {
    ctx.ui.views.register(`${id}.page`, (el, { params, view }) => {
      handle = view;
      kept = params.item ?? "";
      return {
        update: (next) => {
          kept = next.params.item ?? "";
        },
        dispose() {},
      };
    });
  });
  const page = await editor.mount(`${id}.page`);
  assert.throws(() => handle.setParams({ item: 1 }), {
    name: "PluginError",
    code: "invalid",
  });
  assert.throws(() => handle.setParams(["a"]), { code: "invalid" });
  assert.throws(() => handle.setParams({ item: "a".repeat(5000) }), {
    name: "PluginError",
    code: "limit",
  });
  handle.setParams({ item: "a".repeat(3000) });
  await editor.ui.waitFor(() => kept.length === 3000);
  const old = handle;
  page.dispose();
  // A mount that has ended hears nothing more.
  assert.equal(old.signal.aborted, true);
  old.onDidChangeVisibility((visible) => seen.push(visible));
  page.setVisible(false);
  assert.deepEqual(seen, []);
});

test("a view that fails to mount has an ended handle", async (t) => {
  let handle;
  const editor = await open(t, (ctx) => {
    ctx.ui.views.register(`${id}.page`, (_el, { view }) => {
      handle = view;
      throw new Error("broken");
    });
  });
  await assert.rejects(editor.mount(`${id}.page`), /broken/);
  assert.equal(handle.signal.aborted, true);
});
