// The device of an editor behaves like a browser's: a note that is not there yet
// shows as loading, a full or evicted device keeps what a browser would keep,
// and editors and workspaces do not reach into each other.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createWorkspace } from "@affine-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const id = "org.example.device";

const manifest = (extra = {}) => ({
  id,
  name: "Device",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "stable",
  main: "dist/renderer.js",
  platforms: ["web"],
  capabilities: ["workspace.write", "storage"],
  ...extra,
});
const release = (extra, create) => ({
  manifest: manifest(extra),
  create: create ?? (() => ({ activate: (ctx) => ({ ctx }) })),
});

async function setup(t, options = {}, editors = 1) {
  const lab = await createWorkspace({ checkout, ...options });
  t.after(() => lab.dispose());
  const all = [];
  for (let i = 0; i < editors; i++) {
    const editor = await lab.editor(["A", "B", "C"][i]);
    await editor.install(release());
    all.push(editor);
  }
  return { lab, a: all[0], b: all[1] };
}

const selected = (editor) =>
  editor.exports.ctx.selection.getAll().map((target) => target.selected);

for (const [name, options] of [
  ["dom", { dom: true }],
  ["canvas", { canvas: true }],
]) {
  test(`after an eviction the open note of a ${name} editor loads until the next sync`, async (t) => {
    const { lab, a } = await setup(t, {
      ...options,
      paragraphs: { first: "Kept" },
    });
    await lab.sync();
    await a.storage.evict();
    assert.equal(a.plugin(id).status, "active");
    a.select([]);
    assert.throws(() => a.select("first"));
    if (options.canvas) assert.throws(() => a.canvas, /still loading/);

    await lab.sync();
    assert.equal(a.doc.block("first").text, "Kept");
    a.select({ id: "first", offset: 0, length: 4 });
    assert.deepEqual(selected(a), ["Kept"]);
    if (options.canvas) assert.deepEqual(a.canvas.selected, []);

    // Also twice, and with a restart while the note loads.
    await a.storage.evict();
    await a.restart();
    await lab.sync();
    a.select({ id: "first", offset: 0, length: 4 });
    assert.deepEqual(selected(a), ["Kept"]);
  });

  test(`a ${name} editor shows a missing or partial note as loading`, async (t) => {
    const docs = {
      doc: { paragraphs: { first: "Here" } },
      late: { state: "missing", paragraphs: { a: "Late" } },
      half: { state: "partial", paragraphs: { b: "Half" } },
    };
    const { a } = await setup(t, { ...options, docs });
    for (const [note, block, text] of [
      ["late", "a", "Late"],
      ["half", "b", "Half"],
    ]) {
      await a.navigate(note);
      assert.equal(a.docId, note);
      assert.throws(() => a.select(block));
      await a.navigate("doc");
      await a.navigate(note);
      a.docs.deliver(note);
      a.select(block);
      assert.equal(selected(a).length, 1);
      assert.equal(a.exports.ctx.selection.getAll()[0].doc, note);
      assert.equal((await a.exports.ctx.docs.current()).block(block).text, text);
    }
  });

  test(`a plugin starts in a ${name} editor whose first note has not arrived`, async (t) => {
    const { a } = await setup(t, {
      ...options,
      docs: { doc: { state: "missing", paragraphs: { first: "Late" } } },
    });
    assert.equal(a.plugin(id).status, "active");
    a.docs.deliver("doc");
    a.select({ id: "first", offset: 0, length: 4 });
    assert.deepEqual(selected(a), ["Late"]);
  });
}

test("a full device counts only what it keeps", async (t) => {
  const { a } = await setup(t);
  const { local } = a.exports.ctx.storage;
  const drafts = await local.open("drafts");
  await drafts.commit([{ key: "small", value: "s" }]);

  // A batch that does not fit leaves nothing behind, also not its first part.
  const before = a.storage.used();
  a.storage.setQuota(before + 3000);
  await assert.rejects(
    drafts.commit([
      { key: "one", value: "x".repeat(600) },
      { key: "two", value: "x".repeat(5000) },
    ]),
    { code: "quota" },
  );
  assert.equal(a.storage.used(), before);
  await drafts.commit([{ key: "smaller", value: "y".repeat(1200) }]);
  assert.equal((await drafts.get("smaller")).value, "y".repeat(1200));

  // Dropping a collection makes room.
  a.storage.setQuota(undefined);
  const without = a.storage.used();
  const big = await local.open("big");
  await big.commit([
    { key: "one", value: "z".repeat(5000) },
    { key: "two", value: "z".repeat(5000) },
  ]);
  assert.ok(a.storage.used() > without + 20000);
  await local.drop("big");
  assert.ok(a.storage.used() < without + 2000, String(a.storage.used()));
  a.storage.setQuota(a.storage.used() + 9000);
  const again = await local.open("big");
  await again.commit([{ key: "one", value: "z".repeat(3000) }]);

  // Removing a plugin deletes its data.
  a.storage.setQuota(undefined);
  await again.commit([{ key: "more", value: "z".repeat(8000) }]);
  const full = a.storage.used();
  await a.plugin(id).remove();
  assert.ok(a.storage.used() < full - 20000, `${full} ${a.storage.used()}`);
});

test("an eviction loses what had not reached the server", async (t) => {
  const { lab, a, b } = await setup(t, {}, 2);
  const stores = (editor) => {
    const { storage } = editor.exports.ctx;
    return [storage.user, storage.workspace, storage.device];
  };
  const read = (editor, key) => stores(editor).map((store) => store.get(key));
  const none = [undefined, undefined, undefined];

  for (const store of stores(a)) store.set("sent", "kept");
  await lab.sync();
  a.setOnline(false);
  for (const store of stores(a)) store.set("late", "lost");
  a.setOnline(true);
  await a.storage.evict();
  // The server has what was synced. Values of the device are gone with it.
  assert.deepEqual(read(a, "late"), none);
  await lab.sync();
  assert.deepEqual(read(a, "late"), none);
  assert.deepEqual(read(a, "sent"), ["kept", "kept", undefined]);
  assert.equal(b.exports.ctx.storage.workspace.get("late"), undefined);
});

test("an eviction also loses a note that only the device had", async (t) => {
  const { a } = await setup(t, { dom: true });
  a.setOnline(false);
  const { ctx } = a.exports;
  const made = await ctx.docs.create(ctx.workspaces.current, {
    title: "Draft",
  });
  await a.navigate(made);
  a.setOnline(true);
  await a.storage.evict();
  assert.equal(a.docId, "doc");
});

test("local data of one device says nothing to another", async (t) => {
  const { a, b } = await setup(t, {}, 2);
  const other = await createWorkspace({ checkout });
  t.after(() => other.dispose());
  const c = await other.editor("A");
  await c.install(release());

  const heard = [];
  const collections = [];
  for (const editor of [a, b, c]) {
    const collection = await editor.exports.ctx.storage.local.open("drafts");
    collections.push(collection);
    collection.onDidChange(({ local }) => heard.push([editor, local]));
  }
  await collections[0].commit([{ key: "x", value: "only here" }]);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(
    heard.map(([editor, local]) => [editor.name, editor === a, local]),
    [["A", true, true]],
  );
});

test("a built plugin gets the shared modules of its own workspace", async (t) => {
  const names = ["@blocksuite/affine/store", "lit", "yjs"];
  const built = {
    manifest: manifest(),
    files: {
      "dist/renderer.js": `
export function activate() {
  return {
    early: ${JSON.stringify(names)}.map((name) => globalThis.__AFFINE_EXT__.modules[name]),
    late: (name) => globalThis.__AFFINE_EXT__.modules[name],
  };
}
`,
    },
  };
  const first = await createWorkspace({ checkout });
  t.after(() => first.dispose());
  // A second host, with modules of its own.
  const second = await createWorkspace({ checkout, dom: true });
  t.after(() => second.dispose());
  for (const lab of [first, second]) {
    const editor = await lab.editor("A");
    await editor.install(built);
    names.forEach((name, index) => {
      assert.equal(editor.exports.early[index], lab.modules[name], name);
      assert.equal(editor.exports.late(name), lab.modules[name], name);
    });
  }
});

test("a worker takes ports and transfers as soon as it is created", async (t) => {
  const worker = `
self.onmessage = ({ data, ports }) => {
  if (data.port) {
    data.port.postMessage({ same: ports[0] === data.port, ports: ports.length });
    return;
  }
  if (data.buffer) {
    const channel = new MessageChannel();
    channel.port1.postMessage(new Uint8Array(data.buffer)[0]);
    self.postMessage({ back: channel.port2 }, [channel.port2]);
  }
};
`;
  const lab = await createWorkspace({ checkout, worker: "threads" });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install({
    ...release({ capabilities: [] }),
    files: { "assets/worker.js": worker },
  });
  const running = editor.exports.ctx.createWorker("assets/worker.js");
  const errors = [];
  running.addEventListener("error", (event) => errors.push(event.message));
  const next = (target) =>
    new Promise((resolve) => (target.onmessage = resolve));

  const { port1, port2 } = new MessageChannel();
  t.after(() => port1.close());
  const answer = next(port1);
  running.postMessage({ port: port2 }, [port2]);
  assert.deepEqual((await answer).data, { same: true, ports: 1 });

  const buffer = new Uint8Array([7]).buffer;
  const returned = next(running);
  running.postMessage({ buffer }, { transfer: [buffer] });
  assert.equal(buffer.byteLength, 0);
  const { data, ports } = await returned;
  assert.equal(ports[0], data.back);
  t.after(() => data.back.close());
  assert.equal((await next(data.back)).data, 7);

  // What cannot be sent fails at the call, as in a browser.
  assert.throws(() => running.postMessage(() => {}), {
    name: "DataCloneError",
  });
  assert.deepEqual(errors, []);
});

test("dom workspaces one after another do not add up in memory", async () => {
  setFlagsFromString("--expose-gc");
  const collect = runInNewContext("gc");
  const releases = [
    release(),
    {
      manifest: manifest(),
      files: {
        "dist/renderer.js": `
const store = globalThis.__AFFINE_EXT__.modules["@blocksuite/affine/store"];
export function activate(ctx) { return { ctx, store }; }
`,
      },
    },
  ];
  // Without `t.after`, which would keep each one until the test ends.
  async function once(installed, options) {
    const lab = await createWorkspace({ checkout, ...options });
    try {
      const editor = await lab.editor("A");
      await editor.install(installed);
      const local = await editor.exports.ctx.storage.local.open("drafts");
      await local.commit([{ key: "a", value: 1 }]);
      editor.doc.transact(() => editor.doc.setText("first", "Works"));
      await lab.sync();
    } finally {
      lab.dispose();
    }
  }
  async function used() {
    for (let i = 0; i < 4; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      collect();
    }
    return process.memoryUsage().heapUsed / 1e6;
  }
  for (const each of releases) await once(each, { dom: true });
  const before = await used();
  for (let i = 0; i < 4; i++) {
    for (const each of releases) await once(each, { dom: true });
  }
  // It was about 118 MB for each one.
  const each = ((await used()) - before) / 8;
  assert.ok(each < 15, `${each} MB for each workspace`);
});

test("globals of a page go with it, and scripts load once", async (t) => {
  assert.equal(typeof document, "undefined");
  // A workspace without a page that starts beside one can outlive it.
  const beside = await createWorkspace({ checkout, dom: true });
  t.after(() => beside.dispose());
  const later = await createWorkspace({ checkout });
  t.after(() => later.dispose());
  beside.dispose();
  const editor = await later.editor("A");
  await editor.install(release());
  editor.doc.transact(() => editor.doc.setText("first", "Still works"));
  await later.sync();
  assert.equal(editor.doc.block("first").text, "Still works");
  later.dispose();
  assert.equal(typeof document, "undefined");
  const next = await createWorkspace({ checkout, dom: true });
  t.after(() => next.dispose());
  assert.equal(document.body.childElementCount, 0);
  next.dispose();
});

// Runs `use` in a workspace with a page of its own, one after another.
async function onPage(installed, use) {
  const lab = await createWorkspace({ checkout, dom: true });
  try {
    const editor = await lab.editor("A");
    await editor.install(installed);
    return await use(editor);
  } finally {
    lab.dispose();
  }
}

test("each new dom workspace can define the elements of a plugin again", async () => {
  const badges = {
    manifest: manifest(),
    files: {
      "dist/renderer.js": `
export function activate(ctx) {
  class Badge extends HTMLElement {
    connectedCallback() { this.textContent = "badge"; }
  }
  class Library extends HTMLElement {}
  customElements.define("zz-badge", Badge);
  // As a bundled library of components does it.
  if (!customElements.get("zz-library")) customElements.define("zz-library", Library);
  return { ctx, Library };
}
`,
    },
  };
  for (let run = 0; run < 3; run++) {
    await onPage(badges, (editor) => {
      assert.equal(customElements.get("zz-library"), editor.exports.Library);
      const badge = document.createElement("zz-badge");
      document.body.append(badge);
      assert.equal(badge.textContent, "badge");
      // The app's own elements stay, as its scripts load once.
      assert.ok(customElements.get("editor-host"));
    });
  }
});

test("a new dom workspace finds the page as a new one has it", async () => {
  const heard = [];
  const hear = (event) => heard.push(event.type);
  const look = ({ exports: { ctx } }) => {
    const root = document.documentElement;
    return {
      theme: ctx.ui.appearance().theme,
      attributes: [root, document.body].map((each) => each.attributes.length),
      head: document.head.childElementCount,
      title: document.title,
      address: location.href,
      state: history.state,
      cookie: document.cookie,
      size: [innerWidth, innerHeight, devicePixelRatio],
      phone: matchMedia("(max-width: 640px)").matches,
      dark: matchMedia("(prefers-color-scheme: dark)").matches,
      own: [window.zzOnce, document.zzListening],
    };
  };
  const first = await onPage(release(), look);
  await onPage(release(), () => {
    document.documentElement.dataset.theme = "dark";
    document.body.className = "zz";
    document.head.append(document.createElement("style"));
    document.title = "Changed";
    history.pushState({ zz: 1 }, "", "/elsewhere?q=1#zz");
    document.cookie = "zz=1";
    document.cookie = "deep=2; path=/elsewhere; max-age=600";
    window.happyDOM.setViewport({
      width: 390,
      height: 700,
      devicePixelRatio: 3,
    });
    window.happyDOM.settings.device.prefersColorScheme = "dark";
    window.zzOnce = true;
    document.zzListening = true;
    for (const target of [window, document, document.body]) {
      target.addEventListener("zz-event", hear);
      target.addEventListener("zz-event", hear, true);
    }
    window.onresize = hear;
    document.onkeydown = hear;
  });
  await onPage(release(), (editor) => {
    assert.deepEqual(look(editor), first);
    // A cookie for another path shows only there.
    history.pushState(null, "", "/elsewhere");
    assert.equal(document.cookie, "");
    for (const target of [window, document, document.body]) {
      target.dispatchEvent(new Event("zz-event"));
    }
    window.dispatchEvent(new Event("resize"));
    document.dispatchEvent(new KeyboardEvent("keydown"));
    assert.deepEqual(heard, []);
  });
});
