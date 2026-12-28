// Runs plugins that use the libraries of the app, in the built web or mobile
// app: node test/integration/shared-modules.mjs [../affine] [--mobile]
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { packagePlugin } from "../../packages/cli/build.mjs";

const mobile = process.argv.includes("--mobile");
const [folder = "../affine"] = process.argv
  .slice(2)
  .filter((arg) => !arg.startsWith("--"));
const checkout = resolve(folder);
const app = join(checkout, "packages/frontend/apps", mobile ? "mobile" : "web");
const dist = join(app, "dist");
const { savedApproval } = await import(
  pathToFileURL(
    join(checkout, "packages/frontend/plugin-host/test/catalog-fixture.mjs"),
  )
);
const { chromium, devices } = createRequire(join(checkout, "package.json"))(
  "playwright",
);
const site = "https://app.example.test";
const { version } = JSON.parse(await readFile(join(app, "package.json")));
const base = {
  version: "1.0.0",
  sdkVersion: "1.0.0",
  main: "dist/renderer.js",
  platforms: ["web", "mobile"],
  activation: ["onDoc"],
  capabilities: ["workspace.write"],
};
const stable = "org.example.libraries";
const internals = "org.example.inside";
const plugins = {
  [stable]: {
    manifest: {
      tier: "stable",
      contributes: { blockFlavours: [stable + ":card"] },
    },
    source: `
import { type ConfigureHost, mountLit, mountReact, type PluginContext } from "@hashieh-ext/api";
import { LitElement, html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { useState } from "react";
import { createPortal } from "react-dom";

@customElement("example-shared-list")
class List extends LitElement {
  @property({ attribute: false }) accessor items = ["one", "two"];
  override render() {
    return html\`\${repeat(this.items, (item) => item, (item) => html\`<li>\${item}</li>\`)}\`;
  }
}
function Counter() {
  const [count, setCount] = useState(0);
  return createPortal(
    <button data-portal onClick={() => setCount(count + 1)}>{count}</button>,
    document.body,
  );
}
export function configure(host: ConfigureHost) {
  host.registerBlock({
    flavour: "${stable}:card", version: 1, defaults: {},
    mount(el) {
      const parts = [mountReact(Counter), mountLit(List && "example-shared-list")];
      const mounted = parts.map((mount) => mount(el.appendChild(document.createElement("div")), {}));
      return { dispose: () => mounted.forEach((part) => part.dispose()) };
    },
  });
}
export function activate(ctx: PluginContext) {
  Object.assign(globalThis, { stableContext: ctx });
}`,
  },
  [internals]: {
    manifest: {
      tier: "internals",
      engines: { affine: "~" + version },
      contributes: { blockFlavours: [internals + ":card"] },
    },
    source: `
import type { InternalsConfigureHost, InternalsContext } from "@hashieh-ext/internals";
import { KeymapExtension } from "@blocksuite/affine/std";
import { BaseTool, GfxControllerIdentifier } from "@blocksuite/affine/std/gfx";
import { Service } from "@toeverything/infra";

class InWorkspace extends Service {
  constructor(readonly docs: unknown) {
    super();
    record.started.push("workspace");
  }
}
class InPage extends Service {
  constructor() {
    super();
    record.started.push("page");
  }
}
class Stamp extends BaseTool {
  static override toolName = "org.example.stamp";
}
const record = { keys: 0, tool: false, replaced: 0, started: [] as string[] };
export function configure(host: InternalsConfigureHost) {
  const { WorkspaceScope, DocScope } = host.framework.scopes;
  // The clients register this one after all the others.
  class Workbench extends host.services.WorkbenchService {
    constructor() {
      super();
      record.replaced++;
    }
  }
  host.framework.configure((draft) => {
    draft.scope(WorkspaceScope).override(host.services.WorkbenchService, Workbench, []);
    draft.scope(WorkspaceScope).service(InWorkspace, [host.services.DocsService]);
    draft.scope(WorkspaceScope).scope(DocScope).service(InPage);
  });
  host.registerBlock({
    flavour: "${internals}:card", version: 1, defaults: { count: 0 },
    mount(el, block) {
      const card = el.appendChild(document.createElement("b"));
      card.dataset.inside = "";
      card.textContent = block.text + " " + block.props.count;
      return { dispose: () => card.remove() };
    },
  });
  host.editor.registerView(["page", "edgeless", "mobile-page", "mobile-edgeless"], (scope) => [
    Stamp,
    KeymapExtension((std) => ({
      "Mod-Shift-9": () => {
        record.keys++;
        if (scope.endsWith("edgeless")) {
          const { tool } = std.get(GfxControllerIdentifier);
          tool.setTool(Stamp);
          record.tool = tool.currentTool$.peek() instanceof Stamp;
        }
        return true;
      },
    })),
  ]);
}
export function activate(ctx: InternalsContext) {
  const start = () => {
    if (ctx.workspaces.current) ctx.framework.get(InWorkspace);
    if (ctx.workspaces.current?.activeDocId) ctx.framework.get(InPage);
  };
  start();
  ctx.workspaces.onDidOpen(start);
  ctx.docs.onDidChangeActive(start);
  Object.assign(globalThis, { insideContext: ctx, insideRecord: record, insideServices: { InWorkspace, InPage } });
}`,
  },
};

const root = await mkdtemp(join(tmpdir(), "affine-libraries-"));
let browser;
try {
  await mkdir(join(root, "node_modules/@hashieh-ext"), { recursive: true });
  for (const name of ["api", "internals"]) {
    await symlink(
      resolve(import.meta.dirname, "../../packages", name),
      join(root, "node_modules/@hashieh-ext", name),
    );
  }
  const catalog = join(root, "catalog");
  const entries = [];
  for (const [id, { manifest, source }] of Object.entries(plugins)) {
    const dir = join(root, id);
    await mkdir(dir);
    await writeFile(
      join(dir, "affine-plugin.json"),
      JSON.stringify({ ...base, id, name: id, ...manifest }),
    );
    await writeFile(join(dir, "renderer.tsx"), source);
    entries.push(await packagePlugin(dir, catalog));
  }
  browser = await chromium.launch();
  const page = await browser.newPage(
    mobile ? devices["Pixel 5"] : { viewport: { width: 1440, height: 920 } },
  );
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    ({ site, approvals }) => {
      if (window !== top || localStorage.getItem("profile")) {
        return;
      }
      localStorage.setItem("profile", "created");
      localStorage.setItem("app_config", '{"onBoarding":false}');
      localStorage.setItem("disableSharedWorker", "true");
      localStorage.setItem(
        "extensions:local:affine:trusted-plugin-server",
        site,
      );
      for (const [id, token] of approvals) {
        localStorage.setItem("extensions:local:enabled:" + id, token);
      }
    },
    { site, approvals: entries.map((e) => [e.id, savedApproval(site, e)]) },
  );
  await page.route(/^https?:/, async (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== site) {
      return route.abort();
    }
    if (pathname === "/api/auth/session") {
      return route.fulfill({ json: { user: null } });
    }
    if (pathname === "/plugins/index.json") {
      return route.fulfill({ json: entries });
    }
    if (pathname.startsWith("/api/") || pathname === "/graphql") {
      return route.fulfill({ status: 404 });
    }
    const plugin = pathname.startsWith("/plugins/");
    const from = plugin ? catalog : dist;
    const path = resolve(
      from,
      plugin
        ? pathname.slice(9)
        : extname(pathname)
          ? "." + pathname
          : "index.html",
    );
    assert(path.startsWith(from + sep));
    return route.fulfill({ path }).catch(() => route.fulfill({ status: 404 }));
  });
  await page.goto(site, { waitUntil: "domcontentloaded" });
  const detail = page.getByTestId("detail-page-header-more-button");
  if (mobile) {
    // The first run ends in the welcome note or on the home page.
    const home = page.getByTestId("settings-button");
    await detail.or(home).filter({ visible: true }).first().waitFor();
    if (!(await detail.isVisible())) {
      await page.getByRole("tab", { name: "New Page" }).tap();
    }
  }
  await page.waitForFunction(
    () => window.stableContext && window.insideContext && window.currentEditor,
  );
  const inserted = await page.evaluate(
    async (flavours) => {
      const doc = await window.insideContext.docs.current();
      const target = doc
        .blocks()
        .find((block) => block.flavour === "affine:paragraph").id;
      const stableDoc = await window.stableContext.docs.current();
      stableDoc.transact(() =>
        stableDoc.insertCustomBlock(
          { flavour: flavours[0], text: "Libraries", props: {} },
          target,
        ),
      );
      let key;
      doc.transact(() => {
        key = doc.insertCustomBlock(
          { flavour: flavours[1], text: "Inside", props: { count: 1 } },
          target,
        );
      });
      doc.transact(() =>
        doc.updateCustomBlock(key, {
          flavour: flavours[1],
          text: "Inside",
          props: { count: 2 },
        }),
      );
      return { key, props: doc.customBlock(key).props };
    },
    [stable + ":card", internals + ":card"],
  );
  assert.equal(inserted.props.count, 2);
  await page.locator("[data-inside]", { hasText: "Inside 2" }).waitFor();
  const portal = page.locator("body > [data-portal]");
  await portal.waitFor({ state: "attached" });
  await portal.evaluate((button) => button.click());
  await portal.filter({ hasText: "1" }).waitFor({ state: "attached" });
  const list = page.locator("example-shared-list li");
  assert.deepEqual(await list.allInnerTexts(), ["one", "two"]);
  await page
    .locator("example-shared-list")
    .evaluate((el) => (el.items = ["two", "three"]));
  await list.filter({ hasText: "three" }).waitFor();
  assert.deepEqual(await list.allInnerTexts(), ["two", "three"]);

  const services = await page.evaluate(() => {
    const { framework, services } = window.insideContext;
    return Object.keys(services).filter((name) => {
      return framework.get(services[name]) instanceof services[name];
    });
  });
  assert.deepEqual(services.sort(), [
    "CollectionService",
    "DocsService",
    "JournalService",
    "OrganizeService",
    "TagService",
    "WorkbenchService",
    "WorkspacePropertyService",
  ]);
  // The app itself uses the replacement, and the plugin started its own.
  const { replaced, started } = await page.evaluate(() => window.insideRecord);
  assert(replaced > 0, "WorkbenchService was not replaced");
  assert.deepEqual([...new Set(started)].sort(), ["page", "workspace"]);
  const scoped = await page.evaluate(() => {
    const { framework, services } = window.insideContext;
    const { InWorkspace, InPage } = window.insideServices;
    return [
      framework.get(InWorkspace).docs === framework.get(services.DocsService),
      framework.get(InPage) instanceof InPage,
    ];
  });
  assert.deepEqual(scoped, [true, true]);
  const [current, listed] = await page.evaluate(() => {
    const { framework, services, workspaces } = window.insideContext;
    const id = workspaces.current.activeDocId;
    return [id, framework.get(services.DocsService).list.doc$(id).value?.id];
  });
  assert.equal(listed, current);

  const versions = await page.evaluate(() => window.stableContext.env.modules);
  assert.match(versions.react, /^19\./);
  assert.equal(versions["@blocksuite/affine/std"], version);

  const text = page.locator("affine-paragraph v-line").first();
  await text.click();
  await page.keyboard.press("ControlOrMeta+Shift+9");
  await page.waitForFunction(() => window.insideRecord.keys === 1);
  if (mobile) {
    const mode = page.getByTestId("editor-option-menu-mode-switch");
    await detail.tap();
    await mode.tap();
    await mode.waitFor({ state: "hidden" });
  } else {
    await page.getByTestId("switch-edgeless-mode-button").click();
  }
  const canvas = page.locator("affine-edgeless-root");
  await canvas.waitFor();
  // A click on the canvas makes this editor the active one.
  // Until the canvas is ready, the click has no effect.
  for (let tries = 0; tries < 20; tries++) {
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + 20, box.y + box.height / 2);
    await page.keyboard.press("ControlOrMeta+Shift+9");
    if (await page.evaluate(() => window.insideRecord.tool)) {
      break;
    }
    await page.waitForTimeout(500);
  }
  assert(await page.evaluate(() => window.insideRecord.tool));
  assert.deepEqual(errors, []);

  // Without its approval a plugin does not load, and the note keeps its block.
  await page.evaluate(async () => {
    const doc = window.currentEditor.host?.store.id;
    const { engine, id } = window.currentWorkspace;
    for (const key of [id, doc]) {
      await engine.doc.waitForSynced(key, AbortSignal.timeout(30000));
    }
  });
  await page.evaluate((id) => {
    localStorage.removeItem("extensions:local:enabled:" + id);
  }, internals);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("affine-paragraph").first().waitFor();
  await page.waitForFunction(() => window.stableContext);
  assert.equal(
    await page.evaluate(() => typeof window.insideContext),
    "undefined",
  );
  assert.equal(await page.locator("[data-inside]").count(), 0);
  const kept = await page.evaluate(async (key) => {
    const doc = await window.stableContext.docs.current();
    return doc.blocks().some((block) => block.id === key);
  }, inserted.key);
  assert(kept);
  assert.deepEqual(errors, []);
  console.log(
    `${mobile ? "Mobile" : "Web"}: a portal, a decorated Lit element, repeat, ` +
      "a block, a keymap, a canvas tool, seven services, a replaced one and two of its own work. Zero page errors.",
  );
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page && !page.isClosed()) {
    console.error(
      (
        await page.locator("body").innerText({ timeout: 2000 }).catch(String)
      ).slice(-900),
    );
  }
  throw error;
} finally {
  await browser?.close();
  await rm(root, { force: true, recursive: true });
}
