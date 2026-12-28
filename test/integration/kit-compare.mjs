// Runs the pages of kit-pages.mjs in the kit and in Chromium, and compares.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createWorkspace } from "@hashieh-ext/test-kit";
import { openBrowser } from "@hashieh-ext/test-kit/browser";
import { build } from "esbuild";
import { look } from "../../packages/test-kit/page.mjs";
import { askAll } from "./kit-facts.mjs";
import * as pages from "./kit-pages.mjs";

const checkout = resolve(process.argv[2] ?? "../affine");
const frontend = join(checkout, "packages/frontend");
const id = "org.example.pages";
const settled = () => new Promise((done) => setTimeout(done, 30));

/** The kit, with one editor. */
async function openKit(t) {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install({
    manifest: {
      id,
      name: "Pages",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web"],
      capabilities: [],
    },
    create: () => ({ activate: (ctx) => ({ ctx }) }),
  });
  const { ui } = editor;
  const { lit, react } = lab.modules;
  const { createRoot } = lab.modules["react-dom/client"];
  const libs = { ...lit, React: react, createRoot };
  const named = (names) => names.map((name) => new File([name], name));
  const steps = {
    click: (name) => ui.click(name),
    notice: (name) => ui.notices()[0].click(name),
    fill: (name, value) => ui.fill(name, value),
    files: (name, names) => ui.fill(name, named(names)),
    choose: (names) => ui.chooseFiles(named(names)),
    press: (key) => ui.press(key),
  };
  return {
    ctx: editor.exports.ctx,
    ui,
    libs,
    steps,
    async run(page) {
      const root = document.createElement("main");
      ui.body.append(root);
      const end = pages.draw(root, page, libs);
      await perform(page.steps, window.seen, steps, () => pages.focused());
      const { seen } = window;
      end?.();
      root.remove();
      return seen;
    },
  };
}

/** Does the steps, and notes what a person could not do. */
async function perform(all, seen, steps, focused) {
  for (const [name, ...values] of all) {
    await steps.before?.();
    if (name === "wait") await settled();
    else if (name === "focus") await seen.push(`focus: ${await focused()}`);
    else if (name === "blur") await steps.blur?.();
    else {
      try {
        await steps[name](...values);
      } catch (error) {
        if (error instanceof TypeError) throw error;
        await seen.push(`refused: ${name} ${values[0]}`);
      }
    }
  }
}

/** The texts of the host in English, as the kit has them. */
const english = {
  name: "english",
  setup({ onResolve, onLoad }) {
    onResolve({ filter: /^@affine\/i18n$/ }, ({ path }) => ({
      path,
      namespace: "english",
    }));
    onLoad({ filter: /./, namespace: "english" }, async () => ({
      contents: `const texts = ${await readFile(join(frontend, "i18n/src/resources/en.json"), "utf8")};
        export const I18n = new Proxy(texts, {
          get: (_, key) => (values = {}) =>
            (texts[key] ?? key).replace(/{{(\\w+)}}/g, (_, name) => values[name]),
        });`,
    }));
  },
};

async function openChromium(t) {
  const { page, close } = await openBrowser();
  t.after(close);
  const { outputFiles } = await build({
    stdin: {
      contents: `import * as React from "react";
        import { createRoot } from "react-dom/client";
        import * as lit from "lit";
        import { Lifetime } from "${frontend}/plugin-host/src/lifetime";
        import { platformUI } from "${frontend}/plugin-host/src/platform-ui";
        import { ui } from "${frontend}/plugin-host/src/ui";
        export * from "./kit-facts.mjs";
        export * from "./kit-pages.mjs";
        export const libs = { ...lit, React, createRoot };
        /** \`ctx.ui\` of the host, by the code that the kit runs. */
        export const sdk = () => {
          const lifetime = new Lifetime();
          return { ...ui(lifetime), ...platformUI(lifetime) };
        };`,
      resolveDir: import.meta.dirname,
    },
    plugins: [english],
    nodePaths: [
      join(checkout, "node_modules"),
      join(
        createRequire(join(checkout, "package.json")).resolve("lit"),
        "../..",
      ),
    ],
    bundle: true,
    globalName: "pages",
    format: "iife",
    define: { "process.env.NODE_ENV": '"production"' },
    write: false,
  });
  const script = outputFiles[0].text;
  let chooser;
  page.on("filechooser", (opened) => (chooser = opened));
  const control = (name) => page.locator(`[data-n="${name}"]`);
  const options = { timeout: 1000 };
  async function hasFocus(field) {
    const has = await field.evaluate(
      (element) =>
        element.getRootNode().activeElement === element && !element.readOnly,
    );
    if (!has) throw new Error("Nothing can be typed there");
  }
  const steps = {
    click: (name) => control(name).click(options),
    notice: (name) => control(name).click(options),
    async fill(name, value) {
      const field = control(name);
      // As the kit does, and as a person does.
      await field.click(options);
      const tag = await field.evaluate(({ tagName }) => tagName);
      if (tag === "SELECT") {
        // Closes its list, which is not part of the page.
        await page.keyboard.press("Escape");
        const is = await field.evaluate(
          ({ options, selectedIndex }) => options[selectedIndex].text,
        );
        // Choosing the same again changes nothing in a browser.
        if (is === value) return;
        await hasFocus(field);
        await field.selectOption(value, options);
        return;
      }
      await hasFocus(field);
      // Playwright's `fill` would take the focus. This types where it is.
      const isText = await field.evaluate(
        ({ type }) =>
          !type || /^(email|password|search|tel|text|textarea|url)$/.test(type),
      );
      if (!isText) return field.fill(value, options);
      await page.keyboard.press("Control+A");
      return page.keyboard.insertText(value);
    },
    async files(name, names) {
      chooser = undefined;
      await control(name).click(options);
      await steps.choose(names);
    },
    async choose(names) {
      for (let i = 0; !chooser && i < 40; i++) await settled();
      const opened = chooser;
      chooser = undefined;
      if (!opened) throw new Error("No chooser");
      await opened.setFiles(
        names.map((name) => ({
          name,
          mimeType: "text/plain",
          buffer: Buffer.from(name),
        })),
      );
    },
    press: (key) => page.keyboard.press(key === " " ? "Space" : key),
    blur: () => page.evaluate(() => document.activeElement.blur()),
  };
  return {
    page,
    steps,
    async start() {
      await page.mouse.move(1400, 880);
      await page.setContent('<main style="min-height:850px"></main>');
      await page.addScriptTag({ content: script });
    },
    async run(kind, index) {
      await this.start();
      await page.evaluate(
        ([kind, index]) => {
          pages.draw(
            document.querySelector("main"),
            pages[kind][index],
            pages.libs,
          );
        },
        [kind, index],
      );
      const { steps: all } = pages[kind][index];
      const seen = {
        push: (text) => page.evaluate((text) => window.seen.push(text), text),
      };
      await perform(all, seen, steps, () =>
        page.evaluate(() => pages.focused()),
      );
      return page.evaluate(() => window.seen);
    },
  };
}

export async function compare(t) {
  const [kit, chromium] = await Promise.all([openKit(t), openChromium(t)]);
  const different = [];
  const describeDiff = (title, own, real) => {
    if (
      Array.isArray(own) &&
      Array.isArray(real) &&
      own.length === real.length &&
      JSON.stringify(own).length > 300
    ) {
      const diffs = [];
      const walk = (a, b, path) => {
        if (isDeepStrictEqual(a, b)) return;
        if (
          Array.isArray(a) &&
          Array.isArray(b) &&
          a.length === b.length &&
          a.some((v) => Array.isArray(v))
        ) {
          for (let i = 0; i < a.length; i++) {
            walk(a[i], b[i], `${path}[${i}]`);
          }
          return;
        }
        diffs.push(
          `  ${path}\n    kit      ${JSON.stringify(a)}\n    Chromium ${JSON.stringify(b)}`,
        );
      };
      walk(own, real, title);
      if (diffs.length) {
        const shown = diffs.slice(0, 12);
        if (diffs.length > shown.length) {
          shown.push(`  ...and ${diffs.length - shown.length} more`);
        }
        return `${title} (${diffs.length} differing entries)\n${shown.join("\n")}`;
      }
    }
    return `${title}\n  kit      ${JSON.stringify(own)}\n  Chromium ${JSON.stringify(real)}`;
  };
  const check = (title, own, real) => {
    // Not by `assert`, which needs gigabytes to describe a long difference.
    if (isDeepStrictEqual(own, real)) return;
    different.push(describeDiff(title, own, real));
  };
  for (const kind of ["lists", "fields", "flows"]) {
    for (const [index, page] of pages[kind].entries()) {
      const all = [await kit.run(page), await chromium.run(kind, index)];
      // Playwright types line by line, and a date has a field for each part.
      const [own, real] = (kind === "fields" ? all.map(answers) : all).map(
        (seen) => seen.filter((each) => !page.ignore?.test(each)),
      );
      check(page.title, own, real);
    }
  }
  await names(kit, chromium, check);
  await reach(kit, chromium, check);
  await ownPanels(kit, chromium, check);
  await chromium.start();
  const real = await chromium.page.evaluate(() => pages.askAll());
  for (const [title, own] of Object.entries(await askAll())) {
    check(title, own, real[title]);
  }
  console.log(`${different.length} differences`);
  assert.equal(different.length, 0, different.join("\n"));
}

/** What a field said about its value, each thing once. */
const answers = (seen) =>
  seen
    .filter((each) => /^(typed|changed|refused)/.test(each))
    .filter((each, index, all) => each !== all[index - 1]);

/** The names that Chromium gives to screen readers. */
async function names({ ui }, { page, start }, check) {
  await start();
  const session = await page.context().newCDPSession(page);
  await session.send("Accessibility.enable");
  for (const html of pages.names) {
    const root = document.createElement("main");
    ui.body.append(root);
    pages.draw(root, { html });
    const find = (root) =>
      root.querySelector("#x") ??
      root.querySelector("[data-shadow]").shadowRoot.querySelector("#x");
    const own = look(window).nameOf(find(root));
    root.remove();
    const { result } = await session.send("Runtime.evaluate", {
      expression: `pages.draw(document.querySelector("main"), { html: ${JSON.stringify(html)} });
        (${find})(document.querySelector("main"))`,
    });
    const { nodes } = await session.send("Accessibility.getPartialAXTree", {
      objectId: result.objectId,
      fetchRelatives: false,
    });
    check(`name of ${html}`, own, (nodes[0].name?.value ?? "").trim());
  }
}

/** What can be pressed, and what is there to read. */
async function reach({ ui }, { page, start }, check) {
  await start();
  const pressed = (seen) => seen.some((each) => each === "click X");
  for (const [index, one] of pages.reach.entries()) {
    const root = document.createElement("main");
    ui.body.append(root);
    pages.draw(root, one);
    const text = look(window).textOf(root).includes("Word");
    try {
      if (one.isField) ui.fill("X", "b");
      else ui.click("X");
    } catch {
      // It says so in `seen`: nothing was pressed.
    }
    const own = [text, pressed(window.seen)];
    root.remove();
    const spot = await page.evaluate((index) => {
      const root = document.querySelector("main");
      pages.draw(root, pages.reach[index]);
      const isRead = document
        .querySelector("#word")
        .checkVisibility({ visibilityProperty: true });
      const control = document.querySelector("[data-n=X]");
      control.scrollIntoView();
      const box = control.getBoundingClientRect();
      return [isRead, box.x + box.width / 2, box.y + box.height / 2, box.width];
    }, index);
    const [isRead, x, y, width] = spot;
    if (width) await page.mouse.click(x, y);
    const seen = await page.evaluate(() => window.seen);
    await page.keyboard.press("Escape");
    check(one.title, own, [isRead, pressed(seen)]);
  }
}

/** What the SDK draws, by the same code in both. */
async function ownPanels({ ctx, ui, steps }, chromium, check) {
  const { page } = chromium;
  const html = () => pages.htmlOf(document.querySelector("dialog[open]"));
  for (const [index, { title, open, steps: all }] of pages.panels.entries()) {
    const end = pages.watchAll(ui.body);
    open(ctx.ui, pages.tell);
    await settled();
    const [own, ...seen] = [html()];
    const named = { ...steps, before: () => pages.label(ui.body) };
    await perform(all, window.seen, named, () => pages.focused());
    await settled();
    seen.push(...window.seen);
    end();
    for (const each of ui.panels().reverse()) each.close();
    for (const each of ui.notices()) each.element.remove();

    await chromium.start();
    await page.evaluate((index) => {
      pages.watchAll(document.body);
      pages.panels[index].open(pages.sdk(), pages.tell);
    }, index);
    await settled();
    check(
      `HTML of ${title}`,
      own,
      await page.evaluate(() =>
        pages.htmlOf(document.querySelector("dialog[open]")),
      ),
    );
    const real = {
      push: (text) => page.evaluate((text) => pages.tell(text), text),
    };
    const labelled = {
      ...chromium.steps,
      before: () => page.evaluate(() => pages.label(document.body)),
    };
    await perform(all, real, labelled, () =>
      page.evaluate(() => pages.focused()),
    );
    await settled();
    // The mouse of Chromium is over what comes up under it.
    const told = (some) => some.filter((each) => !/enter|^focusout/.test(each));
    check(title, told(seen), told(await page.evaluate(() => window.seen)));
  }
}
