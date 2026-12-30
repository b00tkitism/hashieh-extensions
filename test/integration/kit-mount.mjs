// editor.mount: slots and views of a plugin on the test page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@hashieh-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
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
    views: [
      { id: `${id}.page`, title: "Board" },
      { id: `${id}.aside`, title: "Aside", location: "sidebar" },
    ],
  },
};

const open = async (t, activate, options) => {
  const lab = await createWorkspace({
    dom: true,
    ...options,
    checkout,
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

test("Z06 nested routes stay independent across kit panes and a restart", async (t) => {
  const seen = new Map();
  let views;
  const viewId = id + ".page";
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    views.register(viewId, (el, initial) => {
      function draw(next) {
        el.textContent = next.route.path.join("/");
        seen.set(el.textContent, next);
      }
      draw(initial);
      return { update: draw, dispose() {} };
    });
  });
  const first = await editor.mount(viewId);
  const root = seen.get("");
  const route = { path: ["group", "one"], params: { filter: "active" } };
  root.view.setRoute(route, { history: "push" });
  await editor.ui.waitFor(() => first.element.textContent === "group/one");
  assert.equal(root.route.signal.aborted, true);
  root.route.unavailable();
  const original = seen.get("group/one");
  assert.equal(first.params.filter, "active");
  const address = new URL(views.link(viewId, route));
  assert.ok(address.pathname.endsWith("/group/one"));
  views.open(viewId, { at: "beside", path: ["group", "two"] });
  const other = await editor.mount(viewId);
  assert.equal(other.element.textContent, "group/two");
  original.view.setParams({ filter: "all" });
  await editor.ui.waitFor(() => first.params.filter === "all");
  assert.equal(first.element.textContent, "group/one");
  seen.get("group/two").route.unavailable();
  assert.equal(other.element.textContent, "");
  assert.equal(first.element.textContent, "group/one");
  await editor.restart();
  const reopened = await editor.mount(viewId);
  assert.equal(reopened.element.textContent, "group/one");
  assert.equal(reopened.params.filter, "all");
});

test("Z06 deletion and revoked access remove the mounted resource and its title", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  const viewId = id + ".page";
  let latest;
  await editor.install({
    manifest: { ...manifest, sdkVersion: "1.1.0", capabilities: ["storage"] },
    create: () => ({
      activate(ctx) {
        ctx.ui.views.register(viewId, (el, { route, view }) => {
          latest = route;
          const [key] = route.path;
          const data = ctx.storage.device;
          const show = () => {
            if (route.signal.aborted) return;
            if (!ctx.permissions.has("storage")) return route.unavailable();
            const title = data.get(key);
            if (!title) return route.unavailable();
            el.textContent = title;
            view.setTitle(title);
          };
          const storage = data.onDidChange(show);
          const access = ctx.permissions.onDidChange(show);
          show();
          return {
            dispose() {
              access.dispose();
              storage.dispose();
            },
          };
        });
      },
    }),
  });
  const ctx = editor.context;
  for (const reason of ["deleted", "denied"]) {
    ctx.storage.device.set(reason, "Private title");
    ctx.ui.views.open(viewId, { path: [reason] });
    const surface = await editor.mount(viewId);
    assert.equal(surface.title, "Private title");
    assert.equal(surface.element.textContent, "Private title");
    if (reason === "deleted") ctx.storage.device.delete(reason);
    else editor.permissions.set("storage", false, id);
    await editor.ui.waitFor(() => latest.signal.aborted);
    assert.equal(surface.element.textContent, "");
    assert.equal(surface.title, "Board");
    surface.dispose();
  }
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

test("a view that starts over has the manifest's title again", async (t) => {
  const editor = await open(t, (ctx) => {
    ctx.ui.views.register(`${id}.page`, (_el, { params, view }) => {
      if (params.item) view.setTitle(params.item);
      return { dispose() {} };
    });
  });
  const page = await editor.mount(`${id}.page`, { params: { item: "X" } });
  assert.equal(page.title, "X");
  // Without update, the view is mounted again for the new parameters.
  page.update({ params: {} });
  assert.equal(page.title, "Board");
});

test("a disposed view is not mounted again", async (t) => {
  let handle;
  let mounts = 0;
  const editor = await open(t, (ctx) => {
    ctx.ui.views.register(`${id}.page`, (_el, { view }) => {
      handle = view;
      mounts++;
      return { dispose() {} };
    });
  });
  const page = await editor.mount(`${id}.page`);
  // The view asks and is closed before the app has drawn again.
  handle.setParams({ filter: "a" });
  page.dispose();
  await new Promise((resolve) => setImmediate(resolve));
  page.update({ params: { filter: "b" } });
  assert.equal(mounts, 1);
});

test("a view that the plugin opens has what it was opened with", async (t) => {
  let views;
  const activate = (ctx) => {
    views = ctx.ui.views;
    ctx.ui.slots.register("doc.sidebar", () => ({ dispose() {} }));
    for (const name of ["page", "aside"]) {
      views.register(`${id}.${name}`, () => ({ update() {}, dispose() {} }));
    }
  };
  // With a canvas, the editor can also leave the note.
  const editor = await open(t, activate, { canvas: true });
  await editor.mount("doc.sidebar");

  views.open(`${id}.aside`, { params: { item: "one" } });
  const aside = await editor.mount(`${id}.aside`);
  assert.deepEqual(aside.params, { item: "one" });
  // Opened again while it is shown, the view is updated.
  views.open(`${id}.aside`, { params: { item: "two" } });
  await editor.ui.waitFor(() => aside.params.item === "two");
  // Without parameters, a sidebar view keeps those it has.
  views.open(`${id}.aside`);
  aside.dispose();
  const again = await editor.mount(`${id}.aside`);
  assert.deepEqual(again.params, { item: "two" });

  views.open(`${id}.page`, { params: { item: "a b&c" } });
  const page = await editor.mount(`${id}.page`);
  assert.deepEqual(page.params, { item: "a b&c" });
  // A main view opened without parameters has none.
  views.open(`${id}.page`);
  await editor.ui.waitFor(() => page.params.item === undefined);

  editor.canvas.navigateAway();
  assert.throws(() => views.open(`${id}.aside`), {
    name: "PluginError",
    code: "unavailable",
  });
});

// Keeps the handle of every mount, so that a test can act in one of them.
const handles = (ctx, name, list) =>
  ctx.ui.views.register(`${id}.${name}`, (_el, { view }) => {
    list.push(view);
    return { update() {}, dispose() {} };
  });

test("each page of a main view has parameters of its own", async (t) => {
  let views;
  const pages = [];
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    handles(ctx, "page", pages);
  });
  const left = await editor.mount(`${id}.page`, { params: { item: "a" } });
  const right = await editor.mount(`${id}.page`, { params: { item: "b" } });
  pages[0].setParams({ item: "changed" });
  await editor.ui.waitFor(() => left.params.item === "changed");
  assert.deepEqual(right.params, { item: "b" });

  // In another place, the pages that are shown stay as they are.
  views.open(`${id}.page`, { params: { item: "beside" }, at: "beside" });
  const third = await editor.mount(`${id}.page`);
  assert.deepEqual(third.params, { item: "beside" });
  assert.deepEqual(right.params, { item: "b" });
  // In this place, only the page that was shown last changes.
  views.open(`${id}.page`, { params: { item: "here" } });
  await editor.ui.waitFor(() => third.params.item === "here");
  assert.deepEqual(left.params, { item: "changed" });
  assert.deepEqual(right.params, { item: "b" });

  // The parameters were in the addresses of the closed pages.
  for (const page of [third, right, left]) page.dispose();
  const afresh = await editor.mount(`${id}.page`);
  assert.deepEqual(afresh.params, {});
});

test("a second mount of a sidebar view is in another pane", async (t) => {
  const asides = [];
  let views;
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    handles(ctx, "aside", asides);
  });
  const left = await editor.mount(`${id}.aside`);
  const right = await editor.mount(`${id}.aside`);
  asides[0].setParams({ item: "left" });
  await editor.ui.waitFor(() => left.params.item === "left");
  assert.deepEqual(right.params, {});
  asides[1].setParams({ item: "right" });
  await editor.ui.waitFor(() => right.params.item === "right");
  assert.deepEqual(left.params, { item: "left" });

  // Each pane keeps its own while its tab is closed.
  left.dispose();
  right.dispose();
  const again = await editor.mount(`${id}.aside`);
  assert.deepEqual(again.params, { item: "left" });
  assert.deepEqual((await editor.mount(`${id}.aside`)).params, {
    item: "right",
  });
  // The plugin opens it in the pane in use, the first one here.
  views.open(`${id}.aside`, { params: { item: "opened" } });
  await editor.ui.waitFor(() => again.params.item === "opened");
});

test("a page of a plugin that stopped stays closed", async (t) => {
  let views;
  const mounts = [];
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    handles(ctx, "page", mounts);
  });
  const old = await editor.mount(`${id}.page`);
  await editor.plugin(id).disable();
  await editor.plugin(id).enable();
  // What the plugin registered in its earlier run is not called again.
  old.update({ params: { item: "late" } });
  assert.equal(mounts.length, 1);
  views.open(`${id}.page`, { params: { item: "kept" } });
  const page = await editor.mount(`${id}.page`);
  assert.deepEqual(page.params, { item: "kept" });
});

const restart = async (editor) => {
  await editor.plugin(id).disable();
  await editor.plugin(id).enable();
};

test("a restarted sidebar view is mounted again in its pane", async (t) => {
  let views;
  const asides = [];
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    handles(ctx, "aside", asides);
  });
  const left = await editor.mount(`${id}.aside`);
  const right = await editor.mount(`${id}.aside`);
  asides[0].setParams({ item: "left" });
  asides[1].setParams({ item: "right" });
  await editor.ui.waitFor(() => right.params.item === "right");

  // The old mounts stay empty, and their panes are free for the new ones.
  await restart(editor);
  const again = await editor.mount(`${id}.aside`);
  assert.deepEqual(again.params, { item: "left" });
  views.open(`${id}.aside`, { params: { item: "opened" } });
  await editor.ui.waitFor(() => again.params.item === "opened");
  assert.deepEqual((await editor.mount(`${id}.aside`)).params, {
    item: "right",
  });

  // Closing an old mount does not free the pane of its successor.
  left.dispose();
  right.dispose();
  assert.deepEqual((await editor.mount(`${id}.aside`)).params, {});
});

test("a restarted page of a main view keeps its address", async (t) => {
  let views;
  const pages = [];
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    handles(ctx, "page", pages);
  });
  const first = await editor.mount(`${id}.page`, { params: { item: "a" } });
  pages[0].setParams({ item: "kept" });
  await editor.ui.waitFor(() => first.params.item === "kept");

  await restart(editor);
  const second = await editor.mount(`${id}.page`);
  assert.deepEqual(second.params, { item: "kept" });
  // The place was taken over, so another mount is another page.
  const other = await editor.mount(`${id}.page`);
  assert.deepEqual(other.params, {});
  other.dispose();

  // A page opened beside it does not take its address.
  await restart(editor);
  views.open(`${id}.page`, { params: { item: "beside" }, at: "beside" });
  const beside = await editor.mount(`${id}.page`);
  assert.deepEqual(beside.params, { item: "beside" });
  const third = await editor.mount(`${id}.page`);
  assert.deepEqual(third.params, { item: "kept" });
  beside.dispose();

  // In this place, views.open changes the address of the empty page.
  await restart(editor);
  views.open(`${id}.page`, { params: { item: "here" } });
  const fourth = await editor.mount(`${id}.page`);
  assert.deepEqual(fourth.params, { item: "here" });
  assert.deepEqual((await editor.mount(`${id}.page`)).params, {});
});

test("a restarted page that was closed leaves no address", async (t) => {
  const pages = [];
  const editor = await open(t, (ctx) => handles(ctx, "page", pages));
  const page = await editor.mount(`${id}.page`, { params: { item: "a" } });
  await restart(editor);
  page.dispose();
  assert.deepEqual((await editor.mount(`${id}.page`)).params, {});
});

test("a main view keeps its address over a reload", async (t) => {
  let views;
  const pages = [];
  const activate = (ctx) => {
    views = ctx.ui.views;
    handles(ctx, "page", pages);
  };
  const editor = await open(t, activate);
  const release = (version) => ({
    manifest: { ...manifest, version },
    create: () => ({ activate }),
  });
  const first = await editor.mount(`${id}.page`, { params: { item: "a" } });
  pages.at(-1).setParams({ item: "kept" });
  await editor.ui.waitFor(() => first.params.item === "kept");

  await editor.restart();
  const second = await editor.mount(`${id}.page`);
  assert.deepEqual(second.params, { item: "kept" });
  await editor.install(release("1.1.0"));
  const third = await editor.mount(`${id}.page`);
  assert.deepEqual(third.params, { item: "kept" });
  await editor.rollback();
  const fourth = await editor.mount(`${id}.page`);
  assert.deepEqual(fourth.params, { item: "kept" });

  // In this place, views.open changes the address that the reload kept, and
  // one that was opened before a reload is still there after it.
  await editor.restart();
  views.open(`${id}.page`, { params: { item: "here" } });
  await editor.restart();
  const fifth = await editor.mount(`${id}.page`);
  assert.deepEqual(fifth.params, { item: "here" });
  // Closing what the reload emptied does not close the page that replaced it.
  first.dispose();
  views.open(`${id}.page`, { params: { item: "still" } });
  await editor.ui.waitFor(() => fifth.params.item === "still");
});

test("an update is not undone by what the view set just before it", async (t) => {
  const handles = {};
  let views;
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    for (const name of ["page", "aside"]) {
      views.register(`${id}.${name}`, (el, { params, view }) => {
        handles[name] = view;
        const draw = ({ item = "" }) => {
          el.textContent = item;
          // As a view that tidies what it is given.
          if (item !== item.trim()) view.setParams({ item: item.trim() });
        };
        draw(params);
        return { update: (next) => draw(next.params), dispose() {} };
      });
    }
  });
  // Lets every queued repaint run.
  const repainted = () => new Promise((resolve) => setImmediate(resolve));
  for (const name of ["page", "aside"]) {
    const panel = await editor.mount(`${id}.${name}`);
    const shows = async (item) => {
      await repainted();
      assert.equal(panel.element.textContent, item, name);
      assert.deepEqual(panel.params, { item }, name);
    };
    handles[name].setParams({ item: "typed" });
    panel.update({ params: { item: "new" } });
    await shows("new");

    // The first update makes the view set "b", which the second one replaces.
    panel.update({ params: { item: " b " } });
    panel.update({ params: { item: "c" } });
    await shows("c");

    if (name === "page") {
      views.open(`${id}.page`, { params: { item: "opened" } });
      panel.update({ params: { item: "later" } });
      await shows("later");
    } else {
      // The pane has what the mount showed last.
      await restart(editor);
      const again = await editor.mount(`${id}.aside`);
      assert.deepEqual(again.params, { item: "c" });
    }
  }
});

test("a sidebar view keeps what mount and update gave it until a reload", async (t) => {
  let views;
  const asides = [];
  const editor = await open(t, (ctx) => {
    views = ctx.ui.views;
    handles(ctx, "aside", asides);
  });
  const left = await editor.mount(`${id}.aside`, { params: { item: "a" } });
  const right = await editor.mount(`${id}.aside`);
  right.update({ params: { item: "b" } });
  assert.deepEqual(left.params, { item: "a" });

  await restart(editor);
  const again = await editor.mount(`${id}.aside`);
  assert.deepEqual(again.params, { item: "a" });
  const second = await editor.mount(`${id}.aside`);
  assert.deepEqual(second.params, { item: "b" });
  // A mount that has ended changes no pane.
  left.update({ params: { item: "stale" } });
  right.dispose();
  right.update({ params: { item: "closed" } });
  again.dispose();
  second.dispose();
  const third = await editor.mount(`${id}.aside`);
  assert.deepEqual(third.params, { item: "a" });
  const fourth = await editor.mount(`${id}.aside`);
  assert.deepEqual(fourth.params, { item: "b" });

  // What the view set last wins over what it set before.
  asides.at(-1).setParams({ item: "one" });
  asides.at(-1).setParams({ item: "two" });
  await editor.ui.waitFor(() => fourth.params.item === "two");
  fourth.dispose();
  const fifth = await editor.mount(`${id}.aside`);
  assert.deepEqual(fifth.params, { item: "two" });

  // Another reload, and nothing is left beside the note.
  await editor.restart();
  assert.deepEqual((await editor.mount(`${id}.aside`)).params, {});
  views.open(`${id}.aside`, { params: { item: "new" } });
});
