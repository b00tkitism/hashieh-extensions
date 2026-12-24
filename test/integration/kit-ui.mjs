// editor.ui does what a person can do on the page, whatever a plugin draws its
// panels with, and ctx.clipboard and ctx.files use that page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@affine-ext/test-kit";
import { keys, listenToKeys } from "./kit-keys.mjs";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const id = "org.example.ui";

async function setup(t, dom = true) {
  const lab = await createWorkspace({ checkout, dom });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install({
    manifest: {
      id,
      name: "Panels",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web"],
      capabilities: [],
      contributes: { views: [{ id: `${id}.view`, title: "View" }] },
    },
    create: () => ({
      activate(ctx) {
        ctx.ui.views.register(`${id}.view`, (element) => {
          element.innerHTML = '<input aria-label="Search">';
          return { dispose() {} };
        });
        return { ctx };
      },
    }),
  });
  const { ctx } = editor.exports;
  const ui = dom ? editor.ui : undefined;
  /** Opens a panel with this HTML, or what a function draws. */
  const open = async (draw) => {
    let content;
    ctx.ui.openPanel("Edit", (element) => {
      content = element;
      if (typeof draw === "function") return draw(element);
      element.innerHTML = draw;
      return undefined;
    });
    await settled();
    return content;
  };
  return { lab, ctx, ui, open, editor };
}
const settled = () => new Promise((done) => setTimeout(done, 20));

test("a React form takes what fill and click do", async (t) => {
  const { lab, ui, open } = await setup(t);
  const { createElement: h, useState } = lab.modules.react;
  const { createRoot } = lab.modules["react-dom/client"];
  const sent = [];
  function Form() {
    const [value, setValue] = useState({ kind: "a" });
    const set = (key, from) => (event) =>
      setValue((old) => ({ ...old, [key]: event.target[from] }));
    const submit = (event) => {
      event.preventDefault();
      sent.push(value);
    };
    return h(
      "form",
      { onSubmit: submit },
      h("input", {
        "aria-label": "Name",
        value: value.name ?? "",
        onChange: set("name", "value"),
      }),
      h("textarea", {
        "aria-label": "Text",
        onChange: set("text", "value"),
      }),
      h("input", {
        "aria-label": "Pinned",
        type: "checkbox",
        onChange: set("pinned", "checked"),
      }),
      h(
        "select",
        {
          "aria-label": "Kind",
          value: value.kind,
          onChange: set("kind", "value"),
        },
        h("option", { value: "a" }, "First"),
        h("option", { value: "b" }, "Second"),
      ),
      h("button", { disabled: !value.name }, "Save"),
    );
  }
  await open((element) => {
    const root = createRoot(element);
    root.render(h(Form));
    return { dispose: () => root.unmount() };
  });
  assert.throws(() => ui.click("Save"), /"Save" is disabled/);
  ui.fill("Name", "Ann");
  ui.fill("Text", "Hello");
  ui.fill("Pinned", true);
  ui.fill("Kind", "Second");
  await settled();
  ui.click("Save");
  const filled = { kind: "b", name: "Ann", text: "Hello", pinned: true };
  assert.deepEqual(sent, [filled]);
  // It is so already, so nothing is pressed.
  ui.fill("Pinned", true);
  ui.fill("Pinned", false);
  await settled();
  // The click has moved the focus there.
  ui.press("Enter");
  assert.deepEqual(sent, [filled, { ...filled, pinned: false }]);
});

test("the controls of a Lit element are found in its shadow root", async (t) => {
  const { lab, ui, open } = await setup(t);
  const { LitElement, css, html } = lab.modules.lit;
  const sent = [];
  class Inner extends LitElement {
    render() {
      return html`<label for="name">Name</label
        ><input
          id="name"
          @input=${(event) => (this.name = event.target.value)}
        />`;
    }
  }
  class Outer extends LitElement {
    static styles = css`
      :host {
        color: red;
      }
    `;
    render() {
      return html`<form
        @submit=${(event) => {
          event.preventDefault();
          sent.push(this.renderRoot.querySelector("zz-inner").name);
        }}
      >
        <h2><slot></slot></h2>
        <zz-inner></zz-inner><input aria-label="Tag" />
        <button>Save</button>
      </form>`;
    }
  }
  customElements.define("zz-inner", Inner);
  customElements.define("zz-outer", Outer);
  const content = await open("<zz-outer>Your <b>name</b></zz-outer>");
  await settled();
  assert.equal(ui.panels()[0].text, "Your name Name Save");
  ui.fill("Name", "Ann");
  const inner = content.firstChild.shadowRoot.querySelector("zz-inner");
  assert.equal(inner.shadowRoot.activeElement?.id, "name");
  const keys = [];
  content.addEventListener("keydown", (event) => keys.push(event.key));
  ui.press("a");
  ui.click("Save");
  ui.fill("Tag", "x");
  ui.press("Enter");
  assert.deepEqual(keys, ["a", "Enter"]);
  assert.deepEqual(sent, ["Ann", "Ann"]);
  assert.throws(() => ui.click("Nope"), /There is: .*Save/);
});

test("ui helpers refuse what a person cannot do", async (t) => {
  const { ctx, ui, open } = await setup(t);
  const content = await open(`
    <style>.off { display: none }</style>
    <div hidden><button>Secret</button></div>
    <div class="off"><button>Styled</button><input aria-label="Unseen"></div>
    <div inert><button>Asleep</button></div>
    <details><summary>More</summary><button>Inside</button></details>
    <button hidden>Save</button><button>Save</button>
    <fieldset disabled><button>Group</button><input aria-label="Grouped"></fieldset>
    <input aria-label="Closed" disabled><input aria-label="Fixed" readonly value="1">
    <select aria-label="Kind">
      <option value="a">First</option><option value="b" disabled>Second</option>
    </select>
    <input aria-label="Short" maxlength="3"><input aria-label="File" type="file">
    <label><input type="checkbox" class="off">Switch</label>
    <label><input type="radio" name="r" checked>One</label>
    <label><input type="radio" name="r">Two</label>
    <input type="submit" value="Send"><button aria-disabled="true">Later</button>
    <p hidden>Not said</p>`);
  const pressed = [];
  content.addEventListener("click", ({ target }) =>
    pressed.push(target.textContent || target.value),
  );
  const changed = [];
  content.addEventListener("change", ({ target }) =>
    changed.push(target.ariaLabel ?? target.getAttribute("aria-label")),
  );
  for (const name of ["Secret", "Styled", "Inside"]) {
    assert.throws(() => ui.click(name), new RegExp(`"${name}" is not shown`));
  }
  assert.throws(
    () => ui.click("Asleep"),
    /"Asleep" cannot be pressed: it is inert/,
  );
  assert.throws(() => ui.fill("Unseen", "x"), /is not shown/);
  assert.throws(() => ui.click("Group"), /"Group" is disabled/);
  assert.throws(() => ui.click("Later"), /"Later" is disabled/);
  assert.throws(() => ui.fill("Grouped", "x"), /"Grouped" is disabled/);
  assert.throws(() => ui.fill("Closed", "x"), /"Closed" is disabled/);
  assert.throws(() => ui.fill("Fixed", "x"), /"Fixed" is read-only/);
  assert.throws(() => ui.fill("Kind", "c"), /no "c"\. There is: First, Second/);
  assert.throws(() => ui.fill("Kind", "Second"), /"Second" .* is disabled/);
  assert.throws(() => ui.fill("File", "x"), /"File" takes files/);
  assert.throws(() => ui.fill("One", false), /another option/);
  void ctx.ui.confirm("Sure?");
  const [behind, dialog] = ui.panels();
  assert.throws(() => behind.fill("Fixed", "x"), /cannot be pressed.*dialog/);
  assert.throws(() => behind.close(), /behind a dialog/);
  dialog.click("Cancel");
  // It is chosen already.
  ui.fill("Kind", "First");
  assert.deepEqual([pressed, changed], [[], []]);
  assert.doesNotMatch(ui.panels()[0].text, /Not said|display/);

  ui.click("Save");
  ui.click("More");
  ui.click("Inside");
  ui.click("Send");
  assert.deepEqual(pressed, ["Save", "More", "Inside", "Send"]);
  ui.fill("Short", "abcdef");
  const field = (selector) => content.querySelector(selector);
  assert.equal(field('[aria-label="Short"]').value, "abc");
  ui.click("Switch");
  assert.equal(field("[type=checkbox]").checked, true);
  ui.fill("Two", true);
  assert.equal(field("[type=radio]").checked, false);
  const panel = ui.panels()[0];
  panel.close();
  assert.throws(() => panel.click("Send"), /is not shown/);
});

test("fill finds a field of a view if no dialog is open", async (t) => {
  const { editor, ui } = await setup(t);
  const view = await editor.mount(`${id}.view`);
  ui.fill("Search", "x");
  assert.equal(view.element.querySelector("input").value, "x");
});

test("Enter and Space do what they do in a browser", async (t) => {
  const { ui, open } = await setup(t);
  for (const [html, expected] of Object.entries(keys)) {
    const content = await open(html);
    listenToKeys(content);
    for (const key of ["Enter", "Control+Enter", " "]) {
      window.seen.length = 0;
      const ctrlKey = key.startsWith("Control");
      ui.press(key.split("+").at(-1), { ctrlKey });
      assert.equal(window.seen.join(), expected[key] ?? "", `${html} ${key}`);
    }
    content.addEventListener("keydown", (event) => event.preventDefault());
    window.seen.length = 0;
    ui.press("Enter");
    ui.press(" ");
    assert.deepEqual(window.seen, []);
    ui.press("Escape");
    ui.panels()[0]?.close();
  }
  assert.equal(ui.panels().length, 0);
});

test("ctx.clipboard and navigator.clipboard are one", async (t) => {
  const { ctx } = await setup(t);
  await ctx.clipboard.writeText("by the plugin");
  assert.equal(await navigator.clipboard.readText(), "by the plugin");
  await navigator.clipboard.writeText("by the page");
  assert.equal(await ctx.clipboard.readText(), "by the page");
  await ctx.clipboard.write({ text: "b", html: "<b>b</b>" });
  const read = await ctx.clipboard.read();
  assert.deepEqual([read.text, read.html], ["b", "<b>b</b>"]);
  const canvas = document.createElement("canvas");
  const image = await new Promise((done) => canvas.toBlob(done));
  await ctx.clipboard.write({ image });
  const { images } = await ctx.clipboard.read();
  assert.deepEqual(await images[0].bytes(), await image.bytes());
  const photo = new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)]);
  await ctx.clipboard.write({ image: photo });
  assert.equal((await ctx.clipboard.read()).images[0].type, "image/png");
  const none = new Blob(["no picture"], { type: "image/png" });
  await assert.rejects(ctx.clipboard.write({ image: none }), {
    code: "invalid",
  });

  const query = { name: "clipboard-write" };
  (await navigator.permissions.query(query)).state = "denied";
  const denied = { name: "NotAllowedError" };
  await assert.rejects(navigator.clipboard.writeText("x"), denied);
  await assert.rejects(ctx.clipboard.writeText("x"), {
    code: "permission_denied",
  });
});

test("ctx.clipboard uses what a test puts on navigator", async (t) => {
  const { ctx } = await setup(t);
  const stub = t.mock.method(navigator.clipboard, "writeText", async () => {});
  await ctx.clipboard.writeText("a");
  assert.deepEqual(stub.mock.calls[0].arguments, ["a"]);
  const copied = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text) => void copied.push(text) },
  });
  await ctx.clipboard.writeText("b");
  assert.deepEqual(copied, ["b"]);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: undefined,
  });
  await assert.rejects(ctx.clipboard.writeText("c"), { code: "unavailable" });

  assert.equal(await ctx.files.share("a.txt", new Blob(["a"])), "unsupported");
  const shared = [];
  Object.assign(navigator, {
    canShare: () => true,
    share: async ({ files }) => void shared.push(files[0].name),
  });
  assert.equal(await ctx.files.share("a.txt", new Blob(["a"])), "shared");
  assert.deepEqual(shared, ["a.txt"]);
});

test("a copy that fails to prepare is not copied", async (t) => {
  await setup(t);
  await navigator.clipboard.writeText("before");
  const broken = Promise.reject(new Error("render"));
  const item = new ClipboardItem({ "text/plain": broken });
  await assert.rejects(navigator.clipboard.write([item]), /render/);
  assert.equal(await navigator.clipboard.readText(), "before");
  await assert.rejects(navigator.clipboard.write("text"), TypeError);
  assert.throws(() => new ClipboardItem({}), TypeError);
  assert.equal(ClipboardItem.supports("image/png"), true);
  assert.equal(ClipboardItem.supports("image/jpeg"), false);
});

test("files need a page", async (t) => {
  const { ctx } = await setup(t, false);
  const { files } = ctx;
  const code = "unavailable";
  await assert.rejects(files.save("a.txt", new Blob(["a"])), { code });
  await assert.rejects(files.pick(), { code });
  await assert.rejects(files.pickDirectory(), { code });
  assert.equal(await files.openForWrite("a.txt"), "unsupported");
  assert.equal(await files.share("a.txt", new Blob(["a"])), "unsupported");
});

test("saving a file leaves the page where it is", async (t) => {
  const { ctx, open } = await setup(t);
  const { href } = location;
  assert.equal(await ctx.files.save("a.txt", new Blob(["a"])), "started");
  const content = await open('<a download="b.txt"><b>Save</b></a>');
  const link = content.firstChild;
  link.href = URL.createObjectURL(new Blob(["b"]));
  let clicks = 0;
  link.onclick = () => clicks++;
  link.firstChild.click();
  await settled();
  assert.equal(clicks, 1);
  assert.equal(location.href, href);
});

test("a stub in both places is what a plugin calls", async (t) => {
  await setup(t);
  for (const place of [window, globalThis]) {
    t.mock.method(place, "matchMedia", () => "stub");
  }
  assert.equal(matchMedia("x"), "stub");
  assert.equal(window.matchMedia("x"), "stub");
  window.confirm = globalThis.confirm = () => true;
  t.after(() => delete globalThis.confirm);
  assert.equal(confirm("x") && window.confirm("x"), true);
});
