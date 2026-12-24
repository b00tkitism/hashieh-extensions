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
  const seen = [];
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
      own: [window.zzOnce, document.zzListening, window.navigator.zzOnce],
      sheets: document.adoptedStyleSheets.length,
      color: getComputedStyle(document.body).color,
      nodes: [document, root, document.body].map(
        (each) => each.childNodes.length,
      ),
      skeleton: [...root.children].map((each) => each.tagName),
      selection: getSelection().rangeCount,
      name: window.name,
      open: window.open,
      width: screen.width,
      online: window.navigator.onLine,
      scroll: [scrollY, root.scrollTop, document.body.scrollTop],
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
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("body { color: red }");
    document.adoptedStyleSheets = [sheet];
    const overlay = () => document.createElement("div");
    document.documentElement.append(overlay());
    document.append(document.createComment("zz"));
    const paragraph = document.createElement("p");
    paragraph.textContent = "Selected";
    document.body.append(paragraph);
    getSelection().selectAllChildren(paragraph);
    window.name = "zz";
    window.open = () => null;
    screen.width = 1;
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      get: () => false,
    });
    window.navigator.zzOnce = true;
    window.scrollTo(0, 50);
    document.documentElement.scrollTop = 50;
    document.body.scrollTop = 50;
    new MutationObserver(() => seen.push("changed")).observe(document.body, {
      childList: true,
    });
  });
  // A test that writes the whole document leaves the next one a head and body.
  await onPage(release(), () => {
    document.documentElement.innerHTML = "<head></head><body>zz</body>";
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
    seen.length = 0;
    document.body.append(document.createElement("div"));
    return new Promise((done) => setImmediate(done)).then(() =>
      assert.deepEqual(seen, []),
    );
  });
});

const element = (name) => {
  const made = document.createElement(name);
  document.body.append(made);
  return made;
};

test("an element of a module that the test imports works in each dom workspace", async () => {
  // Node evaluates it once, as it does a component library of a test.
  const module = `data:text/javascript,${encodeURIComponent(`
export class Imported extends HTMLElement {
  connectedCallback() { this.textContent = "imported"; }
}
customElements.define("zz-imported", Imported);
`)}`;
  for (let run = 0; run < 3; run++) {
    await onPage(release(), async () => {
      const { Imported } = await import(module);
      const made = element("zz-imported");
      assert.ok(made instanceof Imported);
      assert.equal(made.textContent, "imported");
      assert.equal(element("zz-imported").textContent, "imported");
    });
  }
  // And the same class can be defined again.
  await onPage(release(), async () => {
    const { Imported } = await import(module);
    assert.equal(customElements.get("zz-imported"), undefined);
    customElements.define("zz-imported", Imported);
    assert.equal(customElements.get("zz-imported"), Imported);
  });
});

// Defines its element by a fixed name each time it starts.
const fixed = (plugin, name) => ({
  manifest: manifest({ id: plugin }),
  files: {
    "dist/renderer.js": `
export function activate(ctx) {
  class Fixed extends HTMLElement {
    connectedCallback() { this.textContent = "${name}"; }
  }
  customElements.define("${name}", Fixed);
  return { ctx, Fixed };
}
`,
  },
});

test("a plugin with a fixed element name goes through a restart and an eviction", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const a = await lab.editor("A");
  // Without plugins it runs none, so it holds no element back.
  await lab.editor("B");
  const first = "org.example.first";
  const current = () => {
    const { Fixed } = a.plugin(first).exports;
    assert.equal(customElements.get("zz-fixed"), Fixed);
    assert.ok(element("zz-fixed") instanceof Fixed);
    return Fixed;
  };
  await a.install(fixed(first, "zz-fixed"));
  const before = current();
  await a.restart();
  assert.notEqual(current(), before);
  await lab.sync();
  await a.storage.evict();
  assert.equal(a.plugin(first).status, "active");
  current();
  // Another install starts the host of the kit anew.
  await a.install(fixed("org.example.second", "zz-second"));
  assert.equal(a.plugin(first).status, "active");
  current();
});

test("an editor cannot take the element of one that runs", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const a = await lab.editor("A");
  const b = await lab.editor("B");
  await a.install(fixed(id, "zz-shared"));
  const { Fixed } = a.exports;
  await assert.rejects(b.install(fixed(id, "zz-shared")), /already been used/);
  assert.equal(customElements.get("zz-shared"), Fixed);
  // As a closed tab, the first one leaves its names free.
  a.dispose();
  await b.restart();
  assert.equal(customElements.get("zz-shared"), b.exports.Fixed);
});

// Runs `act` and gives what nothing caught meanwhile.
async function uncaught(act) {
  const found = [];
  process.setUncaughtExceptionCaptureCallback((error) =>
    found.push(error.message),
  );
  try {
    await act();
    await new Promise((done) => setTimeout(done, 50));
  } finally {
    process.setUncaughtExceptionCaptureCallback(null);
  }
  return found;
}

test("what a handler on the page throws is uncaught, as in a browser", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const fail = (message) => () => {
    throw new Error(message);
  };
  const button = element("button");
  const ran = [];
  button.onclick = fail("property");
  button.addEventListener("click", fail("listener"));
  button.addEventListener("click", async () => fail("async")());
  button.addEventListener("click", () => ran.push("last"));
  window.addEventListener("zz-fail", fail("window"));
  const found = await uncaught(() => {
    button.click();
    window.dispatchEvent(new Event("zz-fail"));
    requestAnimationFrame(fail("frame"));
  });
  assert.deepEqual(
    found.sort(),
    ["async", "frame", "listener", "property", "window"],
  );
  // The others ran, as in a browser.
  assert.deepEqual(ran, ["last"]);

  const told = [];
  window.addEventListener("error", (event) => {
    told.push(event.message);
    event.preventDefault();
  });
  assert.deepEqual(await uncaught(() => button.click()), []);
  assert.deepEqual(told.sort(), ["async", "listener", "property"]);
});

test("what React catches on the page is uncaught, as in a browser", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const { createElement, useEffect } = lab.modules.react;
  const { createRoot } = lab.modules["react-dom/client"];
  const fail = (message) => () => {
    throw new Error(message);
  };
  const render = (component) => {
    const host = document.body.appendChild(element("div"));
    const root = createRoot(host);
    t.after(() => root.unmount());
    root.render(createElement(component));
    return host;
  };
  const found = await uncaught(async () => {
    const host = render(() =>
      createElement("button", { onClick: fail("handler") }),
    );
    await new Promise((done) => setTimeout(done, 20));
    host.firstChild.click();
    render(fail("render"));
    render(() => {
      useEffect(fail("effect"));
      return null;
    });
  });
  assert.deepEqual(found.sort(), ["effect", "handler", "render"]);

  window.addEventListener("error", (event) => event.preventDefault());
  assert.deepEqual(await uncaught(() => reportError(new Error("seen"))), []);
});

test("what an async connectedCallback rejects with is not handled", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  let ran = 0;
  customElements.define(
    "zz-late",
    class extends HTMLElement {
      async connectedCallback() {
        ran++;
        await Promise.resolve();
        if (this.hasAttribute("broken")) throw new Error("late");
      }
    },
  );
  // The test runner would fail this test for it.
  const runner = process.listeners("unhandledRejection");
  process.removeAllListeners("unhandledRejection");
  const found = [];
  process.on("unhandledRejection", (error) => found.push(error.message));
  try {
    element("zz-late");
    const broken = document.createElement("zz-late");
    broken.setAttribute("broken", "");
    document.body.append(broken);
    await window.happyDOM.waitUntilComplete();
    await new Promise((done) => setTimeout(done, 50));
  } finally {
    process.removeAllListeners("unhandledRejection");
    for (const listener of runner) process.on("unhandledRejection", listener);
  }
  assert.equal(ran, 2);
  assert.deepEqual(found, ["late"]);
});

test("files, forms and the clipboard of a page work together, as in a browser", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  for (const name of ["Blob", "File", "FormData", "URL", "DOMException"]) {
    assert.equal(window[name], globalThis[name], name);
  }
  assert.equal(window.navigator, navigator);
  assert.equal(navigator.onLine, true);

  const form = element("form");
  form.innerHTML =
    '<input name="title" value="Plan"><input type="file" name="none">' +
    '<input type="file" name="notes">';
  const transfer = new DataTransfer();
  transfer.items.add(new File(["drop"], "drop.txt", { type: "text/plain" }));
  form.lastElementChild.files = transfer.files;
  const data = new FormData(form);
  assert.equal(data.get("title"), "Plan");
  assert.equal(data.get("none").size, 0);
  assert.equal(await data.get("notes").text(), "drop");
  data.append("more", new Blob(["x"]));
  // What `fetch` sends.
  const sent = await new Request("https://kit.example.test", {
    method: "POST",
    body: data,
  }).formData();
  assert.equal(sent.get("title"), "Plan");
  assert.equal(await sent.get("notes").text(), "drop");
  assert.equal(await sent.get("more").text(), "x");

  const read = (method, blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader[method](blob);
      assert.equal(reader.readyState, 1);
      assert.throws(() => reader[method](blob), { name: "InvalidStateError" });
    });
  const file = new File(["a"], "a.txt", { type: "text/plain" });
  assert.equal(await read("readAsText", file), "a");
  assert.equal(
    await read("readAsDataURL", file),
    "data:text/plain;base64,YQ==",
  );
  const buffer = await read("readAsArrayBuffer", new Blob(["ab"]));
  assert.equal(buffer.byteLength, 2);
  const reader = new FileReader();
  const events = [];
  for (const type of ["load", "abort", "loadend"]) {
    reader.addEventListener(type, () => events.push(type));
  }
  reader.readAsText(file);
  reader.abort();
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual(events, ["abort", "loadend"]);
  reader.readAsText(file);
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(reader.result, "a");
  assert.throws(() => reader.readAsText("a"), { name: "TypeError" });

  await navigator.clipboard.writeText("copied");
  assert.equal(await navigator.clipboard.readText(), "copied");
  await navigator.clipboard.write([
    new ClipboardItem({ "text/plain": new Blob(["rich"]) }),
  ]);
  assert.equal(await navigator.clipboard.readText(), "rich");

  const url = window.URL.createObjectURL(file);
  assert.equal(await (await fetch(url)).text(), "a");
  URL.revokeObjectURL(url);
  assert.throws(() => document.body.append(document.body), DOMException);
});

test("a form of a page sends the fields that a browser would send", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const form = element("form");
  form.id = "sent";
  form.innerHTML = `
    <select multiple name="many">
      <option selected>x</option><option selected>y</option><option>z</option>
      <option selected disabled>off</option>
      <optgroup disabled><option selected>group</option></optgroup>
    </select>
    <select multiple name="none"><option>x</option></select>
    <select name="one"><option disabled>Pick</option><option>a</option></select>
    <select name="closed"><option selected disabled>Pick</option></select>
    <select disabled name="s"><option>x</option></select>
    <textarea disabled name="t">x</textarea>
    <input disabled name="i" value="x">
    <fieldset disabled>
      <legend><input name="legend" value="kept"></legend>
      <input name="inside" value="x"><select name="within"><option>x</option></select>
      <legend><input name="second" value="x"></legend>
    </fieldset>
    <datalist><input name="listed" value="x"></datalist>
    <input type="checkbox" name="box" checked><input type="checkbox" name="off">
    <input type="radio" name="pick" value="1"><input type="radio" name="pick" value="2" checked>
    <textarea name="note">text</textarea>
    <input form="elsewhere" name="other" value="x">
    <button name="save" value="now">Save</button>
    <button name="bare">Bare</button>
    <button type="button" name="plain" value="x">Plain</button>
    <input type="image" name="map">`;
  const outside = element("input");
  outside.setAttribute("form", "sent");
  outside.name = "outside";
  outside.value = "too";
  const fields = [
    ["many", "x"],
    ["many", "y"],
    ["one", "a"],
    ["legend", "kept"],
    ["box", "on"],
    ["pick", "2"],
    ["note", "text"],
  ];
  const last = ["outside", "too"];
  assert.deepEqual([...new FormData(form)], [...fields, last]);

  const button = (name) => form.querySelector(`[name="${name}"]`);
  const sent = [];
  form.onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(event.target, event.submitter);
    sent.push([event.submitter?.getAttribute("name") ?? null, [...data]]);
  };
  // As from a key, which names no button.
  form.requestSubmit();
  form.requestSubmit(button("save"));
  button("bare").click();
  form.requestSubmit(button("map"));
  assert.deepEqual(sent, [
    [null, [...fields, last]],
    ["save", [...fields, ["save", "now"], last]],
    ["bare", [...fields, ["bare", ""], last]],
    ["map", [...fields, ["map.x", "0"], ["map.y", "0"], last]],
  ]);
  assert.throws(() => new FormData(form, button("plain")), TypeError);
  const stray = element("button");
  assert.throws(() => new FormData(form, stray), { name: "NotFoundError" });
  assert.throws(() => new FormData(document.body), TypeError);

  // A form that is not on the page.
  const loose = document.createElement("form");
  loose.innerHTML = '<input name="a" value="1">';
  assert.deepEqual([...new FormData(loose)], [["a", "1"]]);
});

test("what a page copies is read as blobs of Node, also when it was a promise", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const read = async (type = "text/plain") => {
    const [item] = await navigator.clipboard.read();
    const blob = await item.getType(type);
    assert.ok(blob instanceof Blob, "a Blob");
    return [blob.type, await blob.text()];
  };

  await navigator.clipboard.writeText("copied");
  assert.deepEqual(await read(), ["text/plain", "copied"]);

  // As for content that is prepared, which Safari needs.
  const later = (value) => Promise.resolve(value);
  await navigator.clipboard.write([
    new ClipboardItem({
      "text/plain": later(new Blob(["p"], { type: "text/plain" })),
      "text/html": later("<b>p</b>"),
    }),
  ]);
  assert.equal(await navigator.clipboard.readText(), "p");
  assert.deepEqual(await read(), ["text/plain", "p"]);
  assert.deepEqual(await read("text/html"), ["text/html", "<b>p</b>"]);
  await assert.rejects(() => read("image/png"), { name: "NotFoundError" });

  const button = element("button");
  const done = new Promise((resolve, reject) => {
    button.onclick = () =>
      navigator.clipboard
        .write([
          new ClipboardItem({ "text/plain": later(new Blob(["click"])) }),
        ])
        .then(resolve, reject);
  });
  button.click();
  await done;
  assert.equal(await navigator.clipboard.readText(), "click");
});

test("the next dom workspace finds nothing copied, permitted or visited", async () => {
  const agent = () => window.navigator.userAgent;
  const state = () => ({
    length: history.length,
    agent: agent(),
  });
  let first;
  await onPage(release(), async () => {
    first = state();
    history.pushState(null, "", "/one");
    history.pushState(null, "", "/two");
    window.happyDOM.settings.navigator.userAgent = "Phone";
    await navigator.clipboard.writeText("mine");
    const query = { name: "clipboard-read" };
    (await navigator.permissions.query(query)).state = "denied";
    await assert.rejects(() => navigator.clipboard.readText());
  });
  // A module that the test imports may keep the clipboard.
  let kept;
  await onPage(release(), async () => {
    kept = navigator.clipboard;
    assert.deepEqual(state(), first);
    assert.equal(await kept.readText(), "");
    assert.deepEqual(await kept.read(), []);
    await kept.writeText("again");
    navigator.clipboard.writeText = async () => {};
  });
  await onPage(release(), async () => {
    assert.equal(navigator.clipboard, kept);
    assert.equal(await kept.readText(), "");
    await kept.writeText("real");
    assert.equal(await kept.readText(), "real");
  });
});

test("a mock that ends after its dom workspace leaves the next one whole", async (t) => {
  const open = async (s) => {
    const lab = await createWorkspace({ checkout, dom: true });
    s.after(() => lab.dispose());
  };
  const copies = async (s) => {
    await open(s);
    await navigator.clipboard.writeText("x");
    assert.equal(await navigator.clipboard.readText(), "x");
    assert.ok(navigator.clipboard instanceof window.Clipboard);
    assert.ok(navigator.permissions instanceof window.Permissions);
  };
  const denied = { name: "NotAllowedError" };
  const refuse = async () => {
    throw new DOMException("Refused", denied.name);
  };
  // Of the class, which each workspace in turn reaches.
  for (const turn of ["first", "second"]) {
    await t.test(`${turn} stub of the class`, async (s) => {
      await open(s);
      const { prototype } = window.Clipboard;
      const stub = s.mock.method(prototype, "writeText", refuse);
      await assert.rejects(() => navigator.clipboard.writeText("x"), denied);
      assert.equal(stub.mock.callCount(), 1);
    });
  }
  // `t.mock` puts back what it saved only after `lab.dispose()` has run.
  for (const [object, method] of [
    ["clipboard", "writeText"],
    ["clipboard", "readText"],
    ["permissions", "query"],
  ]) {
    await t.test(`refused ${method}`, async (s) => {
      await open(s);
      s.mock.method(navigator[object], method, refuse);
      await assert.rejects(() => navigator[object][method]("x"), denied);
    });
    await t.test(`after a refused ${method}`, copies);
  }
  await t.test("a stub of the class after those of the object", async (s) => {
    await open(s);
    const stub = s.mock.method(window.Clipboard.prototype, "readText", refuse);
    await assert.rejects(() => navigator.clipboard.readText(), denied);
    assert.equal(stub.mock.callCount(), 1);
  });
});

test("timers and observers of the page run in the next dom workspace", async () => {
  const create = () => createWorkspace({ checkout, dom: true });
  const ran = [];
  const first = await create();
  // A module that the test imports may keep its own element and observer.
  const node = document.createElement("div");
  new MutationObserver(() => ran.push("observed")).observe(node, {
    childList: true,
  });
  // Both still wait when the workspace goes.
  node.append("first");
  window.setTimeout(() => ran.push("of the disposed one"), 0);
  first.dispose();

  const next = await create();
  window.setTimeout(() => ran.push("timeout"), 0);
  window.setTimeout(() => ran.push("later"), 5);
  node.append("second");
  await new Promise((done) => setTimeout(done, 50));
  next.dispose();
  // A queued report still runs, as a microtask does. The timer does not.
  assert.deepEqual(ran.sort(), ["later", "observed", "observed", "timeout"]);
});

test("a canvas takes the calls of a browser and draws nothing", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const canvas = document.createElement("canvas");
  const found = await uncaught(() => {
    requestAnimationFrame(() => {
      const context = canvas.getContext("2d");
      assert.equal(canvas.getContext("2d"), context);
      assert.equal(context.canvas, canvas);
      context.setTransform(2, 0, 0, 2, 0, 0);
      context.clearRect(0, 0, 10, 10);
      context.save();
      context.beginPath();
      context.arc(1, 1, 1, 0, Math.PI);
      context.fill(new Path2D("M0 0"));
      context.restore();
      context.createLinearGradient(0, 0, 1, 1).addColorStop(0, "red");
      assert.equal(context.getImageData(0, 0, 2, 3).data.length, 24);
      canvas.dataset.drawn = "true";
    });
  });
  assert.deepEqual(found, []);
  assert.equal(canvas.dataset.drawn, "true");
  assert.equal(canvas.getContext("webgl"), null);
});

// Last in this file: what is defined here cannot be removed from the page.
test("what a test defines for good does not stop the page from being put back", async (t) => {
  const copied = [];
  const fake = { writeText: async (text) => void copied.push(text) };
  for (const turn of ["one", "two"]) {
    await t.test(turn, async (s) => {
      const lab = await createWorkspace({ checkout, dom: true });
      s.after(() => lab.dispose());
      assert.equal(location.pathname, "/");
      history.pushState(null, "", "/left");
      // Without `configurable`, so as to stay.
      Object.defineProperty(navigator, "clipboard", { value: fake });
      Object.defineProperty(navigator, "permissions", { value: undefined });
      for (const name of [
        "getSelection",
        "history",
        "localStorage",
        "scrollTo",
        "sessionStorage",
      ]) {
        Object.defineProperty(window, name, { value: undefined });
      }
      // The fake of the test is as the test made it.
      await navigator.clipboard.writeText(turn);
    });
    assert.equal(typeof window, "undefined");
  }
  assert.deepEqual(copied, ["one", "two"]);
});
