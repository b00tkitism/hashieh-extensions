// What scripts ask a page. kit-browser.mjs asks the same in the kit and in
// Chromium, and compares the answers. The SDK or an example uses each of these.

const page = (html) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
};
const attempt = (run) => {
  try {
    return run();
  } catch (error) {
    return `throws ${error.name}`;
  }
};
const focus = () => document.activeElement?.id;
const later = () => new Promise((done) => setTimeout(done, 20));

const tags = "button input textarea select option a img div dialog x-y";
const values = {
  ...{ accessKey: "k", autocapitalize: "none", autofocus: true, dir: "rtl" },
  ...{
    draggable: true,
    enterKeyHint: "go",
    hidden: true,
    id: "i",
    inert: true,
  },
  ...{ inputMode: "numeric", lang: "fa", popover: "manual", role: "tab" },
  ...{ slot: "s", spellcheck: false, tabIndex: -1, title: "t" },
  ...{ translate: false, contentEditable: "true", className: "c" },
  ...{ ariaCurrent: "page", ariaDisabled: true, ariaExpanded: false },
  ...{ ariaHidden: "true", ariaLabel: "l", ariaRoleDescription: "r" },
  ...{ ariaValueNow: 5, ariaLive: "polite", ariaPressed: "mixed" },
};
/** Of one tag only. */
const own = {
  input: {
    ...{ accept: "a", checked: true, disabled: true, max: "5", min: "1" },
    ...{ multiple: true, placeholder: "p", readOnly: true, required: true },
    ...{ type: "number", webkitdirectory: true, autocomplete: "off" },
  },
  option: { disabled: true, label: "l", value: "v" },
  select: { disabled: true, multiple: true, required: true, size: 3 },
  button: { disabled: true, type: "button", value: "v" },
  details: { open: true },
  iframe: { allow: "a", srcdoc: "p" },
  label: { htmlFor: "x" },
  ol: { start: 3 },
  a: { download: "f", rel: "r", target: "t" },
};

const tree = `<section id="root"><dialog id="closed"><button id="c1">x</button></dialog>
  <dialog id="shown"><button id="s1" autofocus>x</button></dialog>
  <dialog id="modal"><input id="m1"></dialog>
  <details id="det" open><summary id="sum">s</summary></details>
  <fieldset id="set" disabled><legend id="leg"><input id="l1"></legend><input id="f1"><select id="f2"><option id="f3"></select></fieldset>
  <form id="form"><input id="t" value="v" required><input id="ro" readonly><input id="ph" placeholder="x">
    <input type="checkbox" id="cb" checked><textarea id="ta" placeholder="x"></textarea>
    <select id="sel"><option id="o1">a<option id="o2" selected>b<optgroup id="og" disabled label="g"><option id="o3">c</optgroup></select>
    <button id="b1" type="button">s</button><button id="b2" disabled>t</button><input id="em" type="email" value="zz"></form>
  <a id="a1" href="#x">l</a><a id="a2">n</a>
  <div id="ed" contenteditable="true"><p id="ep">x</p><p id="ne" contenteditable="false">y</p></div>
  <div id="e0"></div><div id="tab" tabindex="0" lang="fa-IR" dir="rtl"><b id="bb">x</b></div>
  <div id="auto" dir="auto">سلام</div><x-y id="xy"></x-y></section>`;
const asked = `:modal|dialog:modal|dialog:not(:modal)|:open|[autofocus]:not(:disabled):not([hidden])
input:enabled,textarea:enabled,button:enabled,[tabindex="0"]|:enabled|:disabled|button:not(:disabled)
:focus|:focus-within|:hover,:focus-within|:checked|:required|:optional|:read-only|:read-write
:placeholder-shown|input:valid|:invalid|:empty|:link|:any-link|:lang(fa)|:dir(rtl)|:defined
:first-of-type|:last-child|:only-of-type|form:has(:checked)|:is(form,select):not(:disabled)`;

export const facts = {
  "properties and their attributes"() {
    const all = tags
      .split(" ")
      .map((tag) => [tag, { ...values, ...own[tag] }])
      .concat(Object.entries(own));
    return all.flatMap(([tag, some]) =>
      Object.entries(some).map(([name, value]) => {
        const element = document.createElement(tag);
        const before = element[name];
        element[name] = value;
        const html = element.cloneNode().outerHTML;
        const after = element[name];
        if (/^aria|role/.test(name)) element[name] = null;
        if (typeof value === "boolean") element[name] = !value;
        return [tag, name, before, html, after, element.outerHTML];
      }),
    );
  },
  "attributes and their properties"() {
    const html =
      '<a draggable="false" href="#x"></a><img><div spellcheck="false" translate="no" aria-busy="true" role="x" autofocus><p></p></div>';
    return [...page(html).querySelectorAll("*")].map((element) =>
      "draggable spellcheck translate ariaBusy ariaLabel role autofocus"
        .split(" ")
        .map((name) => element[name]),
    );
  },
  selectors() {
    const root = page(tree);
    root.querySelector("#shown").show();
    root.querySelector("#modal").showModal();
    root.querySelector("#sel").value = "a";
    root.querySelector("#ta").value = "typed";
    root.querySelector("#cb").checked = false;
    root.querySelector("#m1").focus();
    const all = [...root.querySelectorAll("[id]")];
    const ids = (some) => some.map(({ id }) => id).join(" ");
    const answers = () =>
      asked
        .split(/[|\n]/)
        .map((each) => [
          each,
          ids([...root.querySelectorAll(each)]),
          ids(all.filter((element) => element.matches(each))),
          root.querySelector("#o1").closest(each)?.id,
        ]);
    const first = answers();
    root.querySelector("#modal").close();
    root.querySelector("#ph").value = "typed";
    root.querySelector("#t").value = "";
    root.querySelector("#cb").checked = true;
    root.querySelector("#t").focus();
    const second = answers();
    // Nothing else changes with these.
    root.querySelector("#sel").value = "b";
    root.querySelector("#ta").value = "";
    return [first, second, answers()];
  },
  "selectors with escaped names"() {
    const root = page("<i></i>");
    const [element] = root.children;
    return ["1a-b", '1a"b', 'a"b', "x\\y", "q'z", "a b", "é.:#x"].map((id) => {
      element.id = element.className = element.dataset.id = id;
      const name = CSS.escape(id);
      return [`[data-id="${name}"]`, `div > [data-id='${name}']:not(.zz), p .a`]
        .concat(
          /^[a-z]["'\\ ]/.test(id) ? [] : [`#${name}`, `.${name}:first-child`],
        )
        .map((each) => root.querySelector(each) === element);
    });
  },
  async "events of a dialog"() {
    const root = page(
      '<dialog id="d"><form method="dialog"><button value="yes"></button></form></dialog>',
    );
    const [dialog] = root.children;
    const seen = [];
    for (const type of ["cancel", "close"]) {
      dialog.addEventListener(type, () => seen.push(type, dialog.returnValue));
    }
    dialog.close("not open");
    dialog.showModal();
    dialog.close("a");
    seen.push("closed");
    await later();
    dialog.show();
    root.querySelector("button").click();
    await later();
    dialog.showModal();
    dialog.requestClose("b");
    await later();
    dialog.oncancel = (event) => event.preventDefault();
    dialog.showModal();
    dialog.requestClose("c");
    await later();
    return [seen, dialog.open, dialog.returnValue];
  },
  "a dialog that cannot open"() {
    const root = page("<dialog></dialog>");
    const [dialog] = root.children;
    const open = ["show", "showModal"];
    const seen = [];
    for (const first of open) {
      dialog[first]();
      for (const next of open) seen.push(attempt(() => dialog[next]()) ?? "ok");
      dialog.close();
    }
    dialog.remove();
    return [seen, attempt(() => dialog.showModal()), dialog.open];
  },
  "autofocus as a property"() {
    const root = page('<dialog><button id="a"></button></dialog>');
    const [dialog] = root.children;
    return ["button", "input", "select", "textarea", "div"].map((tag) => {
      const element = document.createElement(tag);
      element.id = tag;
      element.tabIndex = 0;
      element.autofocus = true;
      dialog.append(element);
      dialog.showModal();
      const found = focus();
      dialog.close();
      element.remove();
      return found;
    });
  },
  styles() {
    const style = document.createElement("style");
    style.textContent =
      ".q { --v: 5px; display: flex; overflow: auto; } .v { visibility: hidden; }";
    const root = page(
      '<p dir="rtl"><b>x</b></p><p dir="auto">سلام</p><p dir="ltr">x</p><p hidden>x</p><div class="q" hidden><p>x</p></div><div class="v"><i>x</i></div><dialog>x</dialog>',
    );
    root.append(style);
    const names = "direction display visibility opacity overflow-y --v --none";
    return [...root.querySelectorAll("p,b,i,div,dialog")].map((element) => {
      const computed = getComputedStyle(element);
      return names
        .split(" ")
        .map((name) => computed.getPropertyValue(name))
        .concat(computed.overflowX, computed.direction)
        .concat(element.checkVisibility())
        .concat(element.checkVisibility({ visibilityProperty: true }));
    });
  },
  events() {
    const written = () => {
      const data = new DataTransfer();
      data.setDragImage(document.body, 0, 0);
      const of = "text text/plain Text/HTML url".split(" ");
      const all = () => [...data.types].concat(of.map((x) => data.getData(x)));
      data.setData("text", "a");
      data.setData("text/html", "<b>a</b>");
      const first = all();
      data.setData("text/plain", "b");
      data.setData("URL", "https://example.test/");
      const second = all();
      data.clearData("text/html");
      const third = all();
      data.clearData();
      return [first, second, third, all()];
    };
    const data = new DataTransfer();
    data.setData("text/plain", "a");
    const before = [...data.types];
    data.items.add(new File(["a"], "a.txt", { type: "text/plain" }));
    const drop = new DragEvent("drop", { dataTransfer: data, clientX: 3 });
    const mouse = new MouseEvent("click", {
      ...{ clientX: 5, clientY: 6, shiftKey: true },
    });
    return [
      [before, [...data.types], data.files.length],
      written(),
      [drop.dataTransfer === data, drop.clientX, drop instanceof MouseEvent],
      [mouse.x, mouse.y, mouse.isTrusted],
      ["Shift", "Control"].map((key) => mouse.getModifierState(key)),
      new CompositionEvent("compositionend", { data: "d" }).data,
      new InputEvent("beforeinput").getTargetRanges(),
    ];
  },
  "what can be edited"() {
    const root = page(
      '<div contenteditable><i>a</i><b contenteditable="false">a</b></div><div contenteditable="true"></div><div contenteditable="no"></div>',
    );
    return [...root.querySelectorAll("*")].map((each) => [
      each.contentEditable,
      each.isContentEditable,
    ]);
  },
  "the direction of a selection"() {
    const [text] = page("abcd").childNodes;
    const selection = getSelection();
    selection.removeAllRanges();
    const seen = [selection.direction];
    for (const [from, to] of [
      [1, 1],
      [1, 3],
      [3, 1],
    ]) {
      selection.setBaseAndExtent(text, from, text, to);
      seen.push(selection.direction);
    }
    return seen;
  },
  "a new canvas"() {
    const context = document.createElement("canvas").getContext("2d");
    const { fillStyle, font, globalAlpha, lineWidth, textBaseline } = context;
    const { fontBoundingBoxAscent } = context.measureText("a");
    return [fillStyle, font, globalAlpha, lineWidth, textBaseline].concat(
      fontBoundingBoxAscent > 0,
    );
  },
};

const box = '<input id="c" type="checkbox">';
const button = '<button id="c">A</button>';
const field = '<input id="c" placeholder="x">';
const select = '<select id="c"><option value="a">A<option value="b">B</select>';
const chosen = "#c:has([value=b]:checked) ~ .m";
/** What `.m` looks like depends on `#c`: a selector, HTML and a script. */
const states = {
  checked: ["#c:checked ~ .m", box, (c) => (c.checked = true)],
  "checked in it": [":has(> :checked) .m", box, (c) => (c.checked = true)],
  indeterminate: [
    "#c:indeterminate ~ .m",
    box,
    (c) => (c.indeterminate = true),
  ],
  "an option": [chosen, select, (c) => (c.options[1].selected = true)],
  "a value of a select": [chosen, select, (c) => (c.value = "b")],
  "an index of a select": [chosen, select, (c) => (c.selectedIndex = 1)],
  value: ["#c:not(:placeholder-shown) ~ .m", field, (c) => (c.value = "b")],
  "a text": [
    "#c:valid ~ .m",
    '<textarea id="c" required></textarea>',
    (c) => (c.value = "b"),
  ],
  "an own message": [
    "#c:invalid ~ .m",
    field,
    (c) => c.setCustomValidity("wrong"),
  ],
  reset: [
    "#c:has(:not(:checked)) ~ .m",
    '<form id="c"><input type="checkbox"></form>',
    (c) => c.reset(),
    (c) => (c.firstChild.checked = true),
  ],
  disabled: ["#c:disabled ~ .m", button, (c) => (c.disabled = true)],
  "a group": [
    "#c:has(:disabled) ~ .m",
    `<fieldset id="c"><button>A</button></fieldset>`,
    (c) => (c.disabled = true),
  ],
  open: [
    "#c[open] ~ .m",
    '<details id="c"><summary>A</summary></details>',
    (c) => (c.open = true),
  ],
  modal: ["#c:modal ~ .m", '<dialog id="c">A</dialog>', (c) => c.showModal()],
  focus: ["#c:focus + .m", button, (c) => c.focus()],
  "focus in it": [":focus-within > .m", button, (c) => c.focus()],
  blur: ["#c:not(:focus) + .m", button, (c) => c.blur(), (c) => c.focus()],
  "a class": [".on + .m", button, (c) => (c.className = "on")],
  "an attribute": [
    "[aria-expanded=true] ~ .m",
    button,
    (c) => c.setAttribute("aria-expanded", "true"),
  ],
  "a class further in": [
    "#c:has(.on) + .m",
    '<p id="c"><i><b>A</b></i></p>',
    (c) => (c.querySelector("b").className = "on"),
  ],
  "one that comes": [
    "#c:has(u) + .m",
    '<p id="c"><i><b>A</b></i></p>',
    (c) => (c.querySelector("b").innerHTML = "<u>A</u>"),
  ],
  "one directly in front": [
    "u + .m",
    button,
    (c) => c.after(document.createElement("u")),
  ],
  "one that goes": [".m:first-child", button, (c) => c.remove()],
  "nothing in it": ["#c:empty + .m", button, (c) => (c.textContent = "")],
  "an element that is defined": [
    ":defined + .m",
    "<zz-NAME id=c></zz-NAME>",
    ({ localName }) =>
      customElements.define(localName, class extends HTMLElement {}),
  ],
};
for (const [title, [selector, html, run, first]] of Object.entries(states)) {
  facts[`styles by ${title}`] = () =>
    [false, true].flatMap((shows) =>
      [false, true].map((inShadow) => {
        const host = page("");
        const root = inShadow ? host.attachShadow({ mode: "open" }) : host;
        const [before, after] = shows ? ["none", "block"] : ["block", "none"];
        root.innerHTML = `<style>.m{display:${before}} ${selector}{display:${after}}</style><section>${html.replaceAll("NAME", `${shows}-${inShadow}`)}<div class="m"><i>A</i></div></section>`;
        const c = root.querySelector("#c");
        first?.(c);
        const shown = root.querySelector(".m");
        const seen = () => [getComputedStyle(shown).display];
        const answer = seen();
        run(c);
        answer.push(...seen(), shown.firstChild.checkVisibility());
        host.remove();
        return answer;
      }),
    );
}

/** All answers, as text that both sides can compare. */
export async function askAll() {
  const answers = {};
  for (const [title, ask] of Object.entries(facts)) {
    let answer;
    try {
      answer = await ask();
    } catch (error) {
      answer = String(error);
    }
    answers[title] = JSON.parse(JSON.stringify(answer) ?? null);
    for (const each of document.querySelectorAll("dialog[open]")) each.close();
    for (const each of [...document.body.children]) {
      if (each.localName === "div" && !each.id && !each.className) {
        each.remove();
      }
    }
  }
  return answers;
}
