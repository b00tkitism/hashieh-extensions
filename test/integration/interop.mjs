// All seven plugins as they ship, installed together, while one that others
// use is switched off, removed, updated, or fails. First in the test kit, then
// in the built web app with a tag, a synced copy and a PDF citation on screen.
//
//   node test/integration/interop.mjs ../affine [--kit | --browser] [--webkit]
//
// BA_SHOTS saves a picture of a failure there.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  createWorkspace,
  expectNoLeaks,
  releaseFromDirectory,
} from "@hashieh-ext/test-kit";

import { packagePlugin } from "../../packages/cli/build.mjs";

const checkout = resolve(
  process.argv[2]?.startsWith("--")
    ? "../affine"
    : (process.argv[2] ?? "../affine"),
);
const sdk = resolve(import.meta.dirname, "../..");
const kit = !process.argv.includes("--browser");
const app = !process.argv.includes("--kit");
const sources = [
  "addons/excalidraw",
  "addons/knowledge-graph",
  "plugins/annotations",
  "plugins/flashcards",
  "plugins/linked-blocks",
  "plugins/workbench",
  "plugins/block-index",
];
const index = "ir.abnoos.block-index";
const linked = "ir.abnoos.linked";
const workbench = "ir.abnoos.workbench";
const annotations = "ir.abnoos.annotations";
const embed = `${linked}:transclusion`;
let folder;
const releases = new Map();

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "interop-"));
  for (const source of sources) {
    const { id } = await packagePlugin(
      join(sdk, source),
      join(folder, "built"),
    );
    releases.set(id, await releaseFromDirectory(join(folder, "built", id)));
  }
});
after(() => rm(folder, { recursive: true, force: true }));

const ids = () => [...releases.keys()];
const others = () =>
  ids().filter((id) => ![index, linked, workbench].includes(id));

/** Block index as another version, with other files if given. */
function version(number, files = {}) {
  const { manifest, files: own } = releases.get(index);
  return {
    manifest: { ...manifest, version: number },
    files: { ...own, ...files },
  };
}

async function open(t) {
  const workspace = await createWorkspace({
    checkout,
    canvas: true,
    docs: {
      doc: {
        title: "Today",
        paragraphs: { one: "An answer #research" },
        blocks: [
          {
            flavour: embed,
            id: "copy",
            props: { expression: "two", sourceDoc: "plan" },
          },
          {
            flavour: "affine:attachment",
            id: "pdf",
            props: {
              name: "Paper.pdf",
              type: "application/pdf",
              sourceId: "paper",
              size: 9,
            },
          },
        ],
      },
      plan: {
        title: "Plan",
        paragraphs: { two: "Source #research" },
        state: "closed",
      },
    },
  });
  t.after(() => workspace.dispose());
  const editor = await workspace.editor("A");
  // Listed in another order than they can start.
  await editor.install([...releases.values()]);
  const status = (id) => editor.plugin(id).status;
  return {
    editor,
    status,
    all: (list, expected) => {
      for (const id of list) {
        assert.equal(
          status(id),
          expected,
          `${id}: ${editor.plugin(id).reason}`,
        );
      }
    },
    note: () => JSON.stringify(editor.doc.blocks()),
    tagged: async () =>
      (await editor.plugin(index).exports.tagged("research"))
        .map(({ doc, id }) => `${doc}/${id}`)
        .sort(),
    /** The citation, asked for as Linked blocks does. */
    cite: () =>
      editor
        .plugin(linked)
        .context.plugins.call(annotations, "resolve", "doc", "pdf", "mark"),
  };
}

/** A highlight, as PDF annotations stores it. */
function highlight(editor) {
  const mark = {
    id: "mark",
    x: 0.1,
    y: 0.1,
    width: 0.2,
    height: 0.1,
    note: "Main result",
  };
  const edit = { id: "mark", page: 0, replaces: [], mark };
  return editor
    .plugin(annotations)
    .context.docs.current()
    .then((doc) =>
      doc.transact(() => doc.records("pdf").set("highlight:first", edit)),
    );
}

async function eventually(read, expected) {
  let found;
  for (let i = 0; i < 100; i++) {
    found = await read();
    if (JSON.stringify(found) === JSON.stringify(expected)) break;
    await new Promise((done) => setTimeout(done, 20));
  }
  assert.deepEqual(found, expected);
}
/**
 * Runs in the worker that stores notes. Its databases open later than plugins
 * start, as on a slow device: what plugins ask for early must wait.
 */
const slowDatabases = `{
  const { addEventListener } = IDBOpenDBRequest.prototype;
  IDBOpenDBRequest.prototype.addEventListener = function (type, fn, ...rest) {
    const later = event => setTimeout(() => fn.call(this, event), 300);
    addEventListener.call(this, type, type === "success" ? later : fn, ...rest);
  };
}
`;

/** Counts the listeners on these targets. Also runs in the browser. */
function countListeners(...targets) {
  let count = 0;
  const restore = targets.map((target) => {
    const { addEventListener, removeEventListener } = target;
    const held = [];
    const key = ([type, callback, options]) => [
      type,
      callback,
      Boolean(typeof options === "object" ? options?.capture : options),
    ];
    const at = (entry) =>
      held.findIndex((other) => other.every((part, i) => part === entry[i]));
    const drop = (entry) => {
      if (at(entry) >= 0) {
        held.splice(at(entry), 1);
        count--;
      }
    };
    target.addEventListener = function (...args) {
      const entry = key(args);
      // happy-dom listens to `resize` for each media query, and forgets all but
      // the last if several have the same listener. A browser does not.
      const query = String(args[1]).includes("matchesState");
      if (args[1] && !query && at(entry) < 0) {
        held.push(entry);
        count++;
        if (args[2]?.once) {
          addEventListener.call(this, args[0], () => drop(entry), args[2]);
        }
        args[2]?.signal?.addEventListener("abort", () => drop(entry));
      }
      return addEventListener.apply(this, args);
    };
    target.removeEventListener = function (...args) {
      drop(key(args));
      return removeEventListener.apply(this, args);
    };
    return () =>
      Object.assign(target, { addEventListener, removeEventListener });
  });
  return { count: () => count, restore: () => restore.forEach((put) => put()) };
}

const both = ["doc/one", "plan/two"];

test(
  "Block index switched off stops what needs it, and comes back",
  { skip: !kit },
  async (t) => {
    const { editor, all, note, tagged } = await open(t);
    all(ids(), "active");
    await eventually(tagged, both);
    const before = note();
    assert.match(before, /transclusion/);

    await editor.plugin(index).disable();
    // Linked blocks has block types, which the app unloads at the next reload.
    all([linked], "pending reload");
    all([index, workbench], "disabled");
    all(others(), "active");
    await editor.restart();
    all([index, linked, workbench], "disabled");
    all(others(), "active");
    assert.equal(note(), before, "The synced copy is kept without its plugin");

    for (const id of [index, linked, workbench]) {
      await editor.plugin(id).enable();
    }
    all(ids(), "active");
    await eventually(tagged, both);
    assert.equal(note(), before);
  },
);

test(
  "PDF annotations can be removed and installed again below Linked blocks",
  { skip: !kit },
  async (t) => {
    const { editor, all, status, cite } = await open(t);
    await highlight(editor);
    const expected = "Paper.pdf · p. 1 · Main result";
    assert.equal(await cite(), expected);
    const consumer = editor.plugin(linked).context;
    const { plugins } = consumer;
    const seen = [];
    plugins.onDidChange(annotations, ({ status }) => seen.push(status));

    await editor.plugin(annotations).remove();
    assert.equal(plugins.status(annotations).status, "missing");
    assert.equal(seen.at(-1), "missing");
    await assert.rejects(cite(), { code: "unavailable" });
    all(
      ids().filter((id) => id !== annotations),
      "active",
    );
    // "Reinstall" in Settings, without a reload.
    await editor.plugin(annotations).enable();
    assert.equal(status(annotations), "active");
    assert(!consumer.signal.aborted, "Linked blocks was not started again");
    assert.equal(await cite(), expected, "The highlights stay in the note");
    assert.equal(seen.at(-1), "available");
  },
);

test(
  "a patch of Block index reaches its consumers, and a new major version stops them",
  { skip: !kit },
  async (t) => {
    const { editor, all, note, tagged, status } = await open(t);
    const before = note();
    await editor.install(version("2.3.99"));
    all(ids(), "active");
    assert.equal(editor.plugin(index).manifest.version, "2.3.99");
    assert.equal(
      editor.plugin(linked).context.plugins.status(index).version,
      "2.3.99",
    );
    await eventually(tagged, both);

    await editor.install(version("3.0.0")).catch(() => {});
    assert.equal(status(index), "active");
    for (const id of [linked, workbench]) {
      assert.notEqual(status(id), "active");
      assert.match(editor.plugin(id).reason, /Block index|block-index/);
    }
    all(others(), "active");
    assert.equal(note(), before);

    await editor.plugin(index).rollback();
    all(ids(), "active");
    assert.equal(editor.plugin(index).manifest.version, "2.3.99");
    await eventually(tagged, both);
  },
);

test(
  "a version of Block index that fails to start stops only what needs it",
  { skip: !kit },
  async (t) => {
    const { editor, all, note, tagged } = await open(t);
    const before = note();
    const broken = version("2.4.0", {
      "dist/renderer.js": new TextEncoder().encode(
        "export function activate() { throw Error('Broken start') }",
      ),
    });
    await assert.rejects(editor.install(broken), /Broken start/);
    for (const again of [false, true]) {
      if (again) await editor.restart();
      all([index], "failed");
      all([linked, workbench], "blocked");
      assert.match(editor.plugin(linked).reason, /Block index/);
      all(others(), "active");
      assert.equal(note(), before);
    }
    await editor.plugin(index).rollback();
    all(ids(), "active");
    await eventually(tagged, both);
  },
);

test(
  "switching plugins off and on again leaves nothing behind",
  { skip: !kit },
  async (t) => {
    const { editor, all } = await open(t);
    // What plugins add to the page itself. Their contexts are counted by the kit.
    const page = globalThis;
    const listeners = countListeners(
      page.window,
      page.document,
      page.document.body,
    );
    t.after(() => listeners.restore());
    const count = () => ({
      listeners: listeners.count(),
      elements: page.document.querySelectorAll("*").length,
    });
    for (const id of others()) {
      let first;
      const cycle = async () => {
        await editor.plugin(id).disable();
        await editor.plugin(id).enable();
      };
      // Linked blocks watches PDF annotations; the others must not notice.
      await expectNoLeaks(editor.plugin(linked), async () => {
        await cycle();
        first ??= count();
      });
      assert.deepEqual(count(), first, id);
    }
    // The provider, with the consumers that it stops.
    let first;
    for (let i = 0; i < 5; i++) {
      await editor.plugin(index).disable();
      await editor.plugin(index).enable();
      await editor.plugin(workbench).enable();
      first ??= count();
    }
    assert.deepEqual(count(), first, index);
    await editor.restart();
    await editor.plugin(linked).enable();
    all(ids(), "active");
  },
);

// The built web app, with the seven plugins from a server.

const site = "http://localhost:33149";
const feed = "https://interop.example.test";
const chosen = process.argv.includes("--webkit") ? "webkit" : "chromium";

test(
  `the plugins in the app, with a tag, a synced copy and a PDF citation on screen (${chosen})`,
  {
    skip: !app,
  },
  async (t) => {
    const engine = createRequire(join(checkout, "package.json"))("playwright")[
      chosen
    ];
    const { catalogEntry, savedApproval } = await import(
      pathToFileURL(
        join(
          checkout,
          "packages/frontend/plugin-host/test/catalog-fixture.mjs",
        ),
      )
    );
    const dist = join(checkout, "packages/frontend/apps/web/dist");
    /** What the server offers. */
    const served = new Map();
    let isOffline = false;
    const offer = (id, { manifest, files }) => {
      const all = { ...files, "affine-plugin.json": JSON.stringify(manifest) };
      served.set(id, { all, entry: catalogEntry(id, all) });
    };
    for (const [id, release] of releases) offer(id, release);

    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
    });
    page.setDefaultTimeout(20000);
    let slowed = 0;
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
    if (process.env.BA_LOG) {
      page.on("console", (e) =>
        console.log("console:", e.text().slice(0, 300)),
      );
    }
    await page.addInitScript(
      ({ feed, approvals }) => {
        if (window !== top || localStorage.getItem("profile")) return;
        localStorage.setItem("profile", "created");
        localStorage.setItem("app_config", '{"onBoarding":false}');
        localStorage.setItem("disableSharedWorker", "true");
        localStorage.setItem(
          "extensions:local:affine:trusted-plugin-server",
          feed,
        );
        for (const [id, token] of approvals) {
          localStorage.setItem("extensions:local:enabled:" + id, token);
        }
      },
      {
        feed,
        approvals: [...served].map(([id, { entry }]) => [
          id,
          savedApproval(feed, entry),
        ]),
      },
    );
    await page.addInitScript(
      `window.pageListeners = (${countListeners})(window, document).count;`,
    );
    await page.route(/^https?:/, async (route) => {
      const { origin, pathname } = new URL(route.request().url());
      const headers = { "Access-Control-Allow-Origin": "*" };
      if (origin === feed) {
        if (isOffline) return route.abort();
        const [id, ...file] = pathname.slice("/plugins/".length).split("/");
        if (id === "index.json") {
          const entries = [...served.values()].map(({ entry }) => entry);
          return route.fulfill({ json: entries, headers });
        }
        const body = served.get(id)?.all[file.join("/")];
        return body === undefined
          ? route.fulfill({ status: 404, headers })
          : route.fulfill({ body: Buffer.from(body), headers });
      }
      if (origin !== site) return route.abort();
      if (pathname === "/api/auth/session") return route.fulfill({ json: {} });
      if (pathname.startsWith("/api/") || pathname === "/graphql") {
        return route.fulfill({ status: 404 });
      }
      const path = resolve(
        dist,
        extname(pathname) ? "." + pathname : "index.html",
      );
      assert(path.startsWith(dist + sep));
      if (/^\/js\/nbstore.*\.worker\.js$/.test(pathname)) {
        slowed++;
        const body = slowDatabases + (await readFile(path, "utf8"));
        return route.fulfill({ body, contentType: "text/javascript" });
      }
      return route
        .fulfill({ path })
        .catch(() => route.fulfill({ status: 404 }));
    });
    try {
      await use(page);
      assert.deepEqual(errors, []);
      assert(slowed, "The databases were not slow");
    } catch (error) {
      if (process.env.BA_SHOTS) {
        await page.screenshot({
          path: join(process.env.BA_SHOTS, `interop-${chosen}.png`),
        });
      }
      console.log("Page errors:", errors.slice(0, 5));
      throw error;
    }

    async function use(page) {
      const first = page.locator("affine-paragraph").first();
      const dialog = page.locator("dialog[open]");
      const link = page.locator("linked-inline-reference").first();
      const copy = page.locator(".hsh-synced").first();
      const keyboard = page.keyboard;
      async function create(title, text) {
        const old = await first.getAttribute("data-block-id");
        await page.getByTestId("sidebar-new-page-button").click();
        await page.waitForFunction((old) => {
          const now =
            document.querySelector("affine-paragraph")?.dataset.blockId;
          return now && now !== old;
        }, old);
        await page.locator("doc-title .inline-editor").first().click();
        await keyboard.type(title, { delay: 30 });
        await first.locator("v-line").first().click();
        await keyboard.type(text, { delay: 30 });
        await first.filter({ hasText: text }).waitFor();
        return first.getAttribute("data-block-id");
      }
      async function pick(term, title, ref) {
        await first
          .locator("v-line")
          .first()
          .click({ position: { x: 4, y: 8 } });
        await keyboard.press("End");
        await keyboard.type(" /" + term, { delay: 35 });
        await page.getByText(title, { exact: true }).last().click();
        const field = dialog.getByLabel("Find a block");
        await field.fill(`((${ref}))`);
        await field.press("Enter");
        await dialog.waitFor({ state: "detached" });
      }
      await page.goto(site, { waitUntil: "domcontentloaded" });
      await first.waitFor({ timeout: 45000 });
      const source = await create("Source", "Reference text #research");
      await create("Destination", "Reader #research");
      await pick("embed", "Embed synced block", source);
      await copy.filter({ hasText: "Reference text" }).waitFor();

      const pdf = await first.evaluate(
        async (el, data) => {
          const { store } = el.closest("editor-host");
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          const file = new File([bytes], "Paper.pdf", {
            type: "application/pdf",
          });
          const sourceId = await store.blobSync.set(file);
          const { name, size, type } = file;
          const [note] = store.getModelsByFlavour("affine:note");
          return store.addBlock(
            "affine:attachment",
            { name, size, type, sourceId },
            note.id,
          );
        },
        (
          await readFile(join(checkout, "tests/fixtures/lorem-ipsum.pdf"))
        ).toString("base64"),
      );
      await page.locator("affine-attachment").first().dblclick();
      const toggle = page
        .getByRole("button", { name: "Highlight", exact: true })
        .first();
      await toggle.click();
      const box = await toggle.locator("..").boundingBox();
      await page.mouse.move(box.x + 80, box.y + 100);
      await page.mouse.down();
      await page.mouse.move(box.x + 175, box.y + 125, { steps: 4 });
      await page.mouse.up();
      await dialog.getByLabel("Annotation").fill("Main result");
      await dialog.getByRole("button", { name: "Save note" }).click();
      await page.getByRole("button", { name: "Main result" }).waitFor();
      const anchor = await first.evaluate((el) => {
        const doc = el.closest("editor-host").store.spaceDoc;
        for (const [name, value] of doc.share) {
          if (!name.includes("annotations")) continue;
          for (const edit of doc.getMap(name).values()) {
            if (edit?.mark?.note === "Main result") return edit.id;
          }
        }
      });
      assert(anchor);
      await keyboard.press("Escape");
      await toggle.waitFor({ state: "detached" });
      await pick("ref", "Insert reference", `${pdf}#${anchor}`);
      const cited = "Paper.pdf · p. 1 · Main result";
      /** The tag, the synced copy and the citation, drawn by the plugins. */
      const drawn = async () => {
        await link.filter({ hasText: cited }).waitFor();
        await copy.filter({ hasText: "Reference text" }).waitFor();
        await page.waitForFunction(() =>
          [...CSS.highlights.values()].some((set) =>
            [...set].some((range) => range.toString() === "#research"),
          ),
        );
      };
      await drawn();
      const content = () =>
        first.evaluate((el) => {
          const { store } = el.closest("editor-host");
          return JSON.stringify(
            store
              .getAllModels()
              .map((model) => [
                model.id,
                model.flavour,
                model.text?.toDelta?.() ?? null,
                model.props.expression ?? null,
              ]),
          );
        });
      const before = await content();
      const saved = () =>
        page.evaluate(async () => {
          const doc = document.querySelector("editor-host").store.id;
          const ws = window.currentWorkspace;
          for (const key of [ws.id, doc]) {
            await ws.engine.doc.waitForSynced(key, AbortSignal.timeout(30000));
          }
        });
      await saved();
      const row = (id) => page.locator(`article[data-plugin="${id}"]`);
      const toggleOf = (id) => row(id).getByRole("switch");
      const settings = async () => {
        if (await row(index).isVisible()) return;
        await page.getByTestId("settings-modal-trigger").first().click();
        await page.getByTestId("plugin-settings").first().click();
        await row(index).waitFor();
      };
      const close = async () => {
        await keyboard.press("Escape");
        await row(index).waitFor({ state: "detached" });
      };
      const loaded = async (action) => {
        await Promise.all([page.waitForEvent("domcontentloaded"), action()]);
        await first.waitFor({ timeout: 45000 });
      };
      // The settings open again after a reload that began there.
      const reloaded = async (action) => {
        await loaded(action);
        await row(index).waitFor();
        await close();
      };
      const questions = [];
      page.on("dialog", (question) => {
        questions.push(question.message());
        void question.accept();
      });

      const accept = () => dialog.locator(".ext-accept").click();

      // Without PDF annotations the citation shows its address. No reload.
      const address = `((${pdf}#${anchor}))`;
      await page.evaluate(() => (window.sameWindow = true));
      await settings();
      await toggleOf(annotations).click();
      await link.filter({ hasText: address }).waitFor();
      await copy.filter({ hasText: "Reference text" }).waitFor();
      await toggleOf(annotations).click();
      await accept();
      await drawn();
      assert(await page.evaluate(() => window.sameWindow));
      assert.deepEqual(questions, []);

      // Removed, and installed again: the highlight is part of the note.
      await row(annotations)
        .getByRole("button", { name: "PDF annotations details" })
        .click();
      await reloaded(() =>
        row(annotations)
          .getByRole("button", { name: "Remove", exact: true })
          .click(),
      );
      await link.filter({ hasText: address }).waitFor();
      await settings();
      await page.getByRole("button", { name: "Add plugin" }).click();
      await row(annotations).getByRole("button", { name: "Reinstall" }).click();
      await accept();
      await drawn();
      await close();
      assert.equal(await content(), before);
      console.log("PDF annotations: off, on, removed and installed again");

      // Block index takes its dependents along, and they bring it back.
      questions.length = 0;
      await settings();
      await reloaded(() => toggleOf(index).click());
      assert.equal(questions.length, 1);
      assert.match(questions[0], /Linked blocks.*Block tools/);
      const plain = page.locator("affine-paragraph", {
        hasText: "Reference text #research",
      });
      await plain.waitFor();
      await first.filter({ hasText: address }).waitFor();
      assert.equal(await copy.count(), 0);
      assert.equal(await content(), before, "The note is not changed");
      await settings();
      assert.equal(
        await toggleOf(annotations).getAttribute("aria-checked"),
        "true",
      );
      await toggleOf(linked).click();
      await dialog
        .getByText("Needed by another plugin in this list.")
        .waitFor();
      await reloaded(accept);
      await drawn();
      await settings();
      const on = () =>
        page.locator("article[data-plugin] [role=switch][aria-checked=true]");
      assert.equal(await on().count(), 7, "Block tools came back as well");
      await close();
      assert.equal(await content(), before);
      console.log("Block index: off and on, with the plugins that need it");

      // A patch waits for its approval, and its dependents wait with it.
      const start = async () => {
        await loaded(() => page.reload({ waitUntil: "domcontentloaded" }));
      };
      offer(index, version("2.3.99"));
      await start();
      await plain.waitFor();
      await settings();
      await row(linked)
        .getByText(/Waits for your decision about Block index/)
        .waitFor();
      await row(index)
        .getByRole("button", { name: "Update Block index", exact: true })
        .click();
      await reloaded(accept);
      await drawn();
      assert.equal(await content(), before);
      console.log("Block index: updated");

      const rollBack = async (number) => {
        await settings();
        await row(index)
          .getByRole("button", { name: "Block index details" })
          .click();
        await row(index)
          .getByRole("button", { name: `Roll back to ${number}` })
          .click();
        await reloaded(accept);
        await drawn();
        assert.equal(await content(), before);
      };
      // Whoever approves a new major version is told what stops.
      offer(index, version("3.0.0"));
      await start();
      await settings();
      await row(index)
        .getByRole("button", { name: "Update Block index", exact: true })
        .click();
      for (const name of ["Linked blocks", "Block tools"]) {
        await dialog
          .getByText(`${name} will stop: it needs Block index`)
          .waitFor();
      }
      await reloaded(accept);
      await plain.waitFor();
      assert.equal(await copy.count(), 0);
      assert.equal(await content(), before);
      await settings();
      await row(linked)
        .getByText(/\^2\.1\.0.*3\.0\.0/)
        .waitFor();
      await close();
      await rollBack("2.3.99");
      console.log("Block index: a new major version, and back");

      // The start fails: the others run, and the way back is there.
      offer(
        index,
        version("2.4.0", {
          "dist/renderer.js":
            "export function activate() { throw Error('Broken start') }",
        }),
      );
      await start();
      await settings();
      await row(index)
        .getByRole("button", { name: "Update Block index", exact: true })
        .click();
      await reloaded(accept);
      await plain.waitFor();
      assert.equal(await content(), before);
      await page
        .getByRole("button", { name: "Whiteboards", exact: true })
        .first()
        .waitFor();
      await settings();
      await row(index)
        .getByText(/Broken start/)
        .first()
        .waitFor();
      await close();
      await rollBack("2.3.99");
      console.log("Block index: a version that fails to start, and back");

      // What the plugins add to the page goes with them.
      const count = () =>
        page.evaluate(() => ({
          listeners: window.pageListeners(),
          styles: document.querySelectorAll("style").length,
        }));
      await settings();
      for (const id of others()) {
        const counts = [];
        for (let i = 0; i < 5; i++) {
          await toggleOf(id).click();
          await toggleOf(id)
            .and(page.locator('[aria-checked="false"]'))
            .waitFor();
          await toggleOf(id).click();
          await accept();
          await toggleOf(id)
            .and(page.locator('[aria-checked="true"]'))
            .waitFor();
          await dialog.waitFor({ state: "detached" });
          await page.waitForTimeout(300);
          counts.push(await count());
        }
        // The app adds some of its own now and then. A leak grows every time.
        for (const kind of ["listeners", "styles"]) {
          const list = counts.map((each) => each[kind]);
          assert(
            list.some((n, i) => i && n <= list[i - 1]),
            `${id} leaves ${kind} behind: ${list}`,
          );
        }
      }
      console.log(
        "Switched off and on again without a trace:",
        others().join(", "),
      );
      await close();
      await drawn();
      assert.equal(await content(), before);

      // All seven at once: each waits for its own approval, and then the new
      // bytes start without a server.
      const newer = new Map();
      for (const [id, { manifest, files }] of releases) {
        const [major, minor] = manifest.version.split(".");
        const number = `${major}.${Number(minor) + 1}.0`;
        newer.set(id, number);
        const code = Buffer.from(files["dist/renderer.js"]).toString();
        offer(id, {
          manifest: { ...manifest, version: number },
          files: { ...files, "dist/renderer.js": `${code}\n// ${number}` },
        });
      }
      await start();
      await settings();
      for (const id of [index, linked, workbench, ...others()]) {
        await settings();
        await row(id)
          .getByRole("button", { name: /^Update / })
          .click();
        await reloaded(accept);
      }
      await drawn();
      isOffline = true;
      await start();
      await drawn();
      await settings();
      assert.equal(await on().count(), 7);
      for (const [id, number] of newer) {
        await row(id).getByText(number, { exact: true }).first().waitFor();
        console.log(id, "updated and started offline:", number);
      }
      await close();
      assert.equal(await content(), before);
    }
  },
);
