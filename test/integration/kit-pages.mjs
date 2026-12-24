// Small pages and what a person does on them. kit-browser.mjs does the same in
// the kit and in Chromium, and compares what happened. `data-n` is the name of a
// control. `data-shadow` is the shadow root of an element.

/** Draws one, and notes in `window.seen` what happens. */
export function draw(root, { html, init }, libs) {
  window.seen = [];
  root.innerHTML = html;
  for (const host of root.querySelectorAll("[data-shadow]")) {
    host.attachShadow({ mode: "open" }).innerHTML = host.dataset.shadow;
  }
  watch(root);
  return init?.(root, (text) => window.seen.push(String(text)), libs);
}

/** Notes the events of named controls, and where else the mouse does something. */
export function watch(root) {
  const nameOf = (element, type) =>
    element?.closest?.("[data-n]")?.dataset.n ??
    (/down|up|click/.test(type) ? element?.tagName : undefined);
  const types =
    "pointerenter mouseenter pointerdown mousedown focusin focusout pointerup mouseup click input submit reset".split(
      " ",
    );
  const note = (event) => {
    const name = nameOf(event.composedPath()[0], event.type);
    if (name) window.seen.push(`${event.type} ${name}`);
  };
  for (const type of types) root.addEventListener(type, note, true);
  return () => {
    for (const type of types) root.removeEventListener(type, note, true);
  };
}

/** Does so for what the SDK draws, which has no \`data-n\` of its own. */
export function watchAll(root) {
  window.seen = [];
  return watch(root);
}
/** Gives each control the name that a person reads. */
export function label(root) {
  for (const each of root.querySelectorAll(
    "button,input,select,textarea,[role=option]",
  )) {
    const own = each.getAttribute("aria-label") ?? each.textContent;
    const text = each.matches("button,[role=option]")
      ? own
      : (document.getElementById(each.getAttribute("aria-labelledby"))
          ?.textContent ??
        each.closest("label")?.textContent ??
        each.placeholder);
    each.dataset.n = text.replace("*", "").trim();
  }
}
/** Its HTML without what is counted up. */
export const htmlOf = (element) =>
  element?.outerHTML
    .replace(/ (id|for|name|aria-[a-z]+|list)="[^"]*\d[^"]*"/g, " $1")
    .replace(/ style="[^"]*"| class=""/g, "");
export const tell = (text) => window.seen.push(String(text));

/** What has the focus. */
export function focused() {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement;
  }
  return element?.dataset?.n ?? element?.tagName;
}

const at = (top) =>
  `style="position:absolute;left:300px;top:${top}px;width:90px;height:60px"`;

// A list of choices beside a field, as in every autocomplete: what the press on
// a choice does, and what the field does when it loses the focus.
const acts = {
  nothing() {},
  prevent: (event) => event.preventDefault(),
  remove: (_event, list) => list.replaceChildren(),
  hide(_event, list) {
    list.hidden = true;
  },
  disable(_event, list) {
    for (const button of list.querySelectorAll("button"))
      button.disabled = true;
  },
};
export const lists = [];
for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
  for (const [name, act] of Object.entries(acts)) {
    for (const lost of ["nothing", "remove", "hide", "disable"]) {
      for (const choice of [
        '<button data-n="Paris">Paris</button>',
        '<div role="option" data-n="Paris">Paris</div>',
        '<button data-n="Paris"><b data-n="Text">Paris</b></button>',
      ]) {
        lists.push({
          title: `${type}: ${name}, blur: ${lost}, ${choice}`,
          html: `<input data-n="City" aria-label="City"><div id="list" ${at(200)}>${choice}</div>`,
          init(root) {
            const [field, list] = root.children;
            list.addEventListener(type, (event) => act(event, list));
            field.addEventListener("blur", (event) => acts[lost](event, list));
          },
          // happy-dom does not tell one that is removed.
          ignore: act === acts.remove ? /^focusout Paris/ : undefined,
          steps: [
            ["fill", "City", "Par"],
            ["click", "Paris"],
            ["wait"],
            ["focus"],
          ],
        });
      }
    }
  }
}

// Each control in each place: whether it can be pressed, and its text is read.
const places = {
  plain: "*",
  hidden: "<div hidden>*</div>",
  "hidden but flex": '<div hidden class="flex">*</div>',
  "display: none": '<div class="off">*</div>',
  "display: none inline": '<div style="display:none">*</div>',
  "display: none by a variable": '<div class="vary">*</div>',
  "visibility: hidden": '<div class="unseen">*</div>',
  "visible in hidden": '<div class="unseen"><div class="seen">*</div></div>',
  inert: "<div inert>*</div>",
  "aria-hidden": '<div aria-hidden="true">*</div>',
  "closed details": "<details><summary>More</summary><p>*</p></details>",
  "open details": "<details open><summary>More</summary><p>*</p></details>",
  "closed dialog": "<dialog>*</dialog>",
  "open dialog": "<dialog open>*</dialog>",
  popover: "<div popover>*</div>",
  "disabled group": "<fieldset disabled>*</fieldset>",
  "legend of a disabled group":
    "<fieldset disabled><legend>*</legend></fieldset>",
  "no pointer events": '<div class="through">*</div>',
  slot: '<div data-shadow="<p><slot></slot></p>">*</div>',
  "hidden slot": '<div data-shadow="<p hidden><slot></slot></p>">*</div>',
  "slot styled away":
    '<div data-shadow="<style>p{display:none}</style><p><slot></slot></p>">*</div>',
  "slot in an unseen part":
    '<div data-shadow="<p style=visibility:hidden><slot></slot></p>">*</div>',
  "named slot":
    '<div data-shadow="<p hidden><slot></slot></p><slot name=a></slot>"><div slot="a">*</div></div>',
  "no such slot": '<div data-shadow="<slot name=a></slot>">*</div>',
  "no slot": '<div data-shadow="<p>Other</p>">*</div>',
  "unseen host":
    '<div data-shadow="<style>:host{visibility:hidden}</style><slot></slot>">*</div>',
};
places["a rule in a group"] =
  '<style>@media (min-width:1px){.small{display:none}}</style><div class="small">*</div>';
// On a long page the kit first looks which classes are there at all.
const long = "<p>Row</p>".repeat(60);
for (const [name, rule, around = '<div class="a b">*</div>'] of [
  ["a class", ".a"],
  ["a class that is nowhere", ".a .none"],
  ["one of a list", ".none, .a"],
  [":is", "div:is(.none, .a)"],
  [":not", ".a:not(.none)"],
  ["brackets in brackets", ".a:not(:is(.b).none)"],
  ["an attribute", "[class~='a']"],
  [
    "an attribute with signs",
    "[title='a].none (']",
    "<div title='a].none ('>*</div>",
  ],
  ["an escaped class", ".md\\:a", '<div class="md:a">*</div>'],
  ["a class with an accent", ".café", '<div class="café">*</div>'],
  ["no rule", ".none"],
]) {
  places[`long page, ${name}`] =
    `${long}<style>${rule}{display:none}</style>${around}`;
}
const controls = {
  button: '<button data-n="X">X</button>',
  "button with an element": '<button data-n="X"><b>X</b></button>',
  link: '<a href="#x" data-n="X">X</a>',
  text: '<input data-n="X" aria-label="X">',
  area: '<textarea data-n="X" aria-label="X"></textarea>',
  select: '<select data-n="X" aria-label="X"><option>a<option>b</select>',
  checkbox: '<label><input type="checkbox" data-n="X">X</label>',
  toggle: '<div role="menuitemcheckbox" data-n="X">X</div>',
  submit: '<form><input type="submit" value="X" data-n="X"></form>',
};
const css =
  ".off{display:none} .vary{--d:none;display:var(--d)} .unseen{visibility:hidden} .seen{visibility:visible} .flex{display:flex} .through{pointer-events:none}";
export const reach = Object.entries(places).flatMap(([place, around]) =>
  Object.entries(controls).map(([control, html]) => ({
    title: `${control}, ${place}`,
    isField: ["text", "area", "select"].includes(control),
    html: `<style>${css}</style>${around.replace("*", () => `<i id="word">Word</i>${html}`)}`,
    init: (root) => {
      root.addEventListener("submit", (event) => event.preventDefault());
    },
  })),
);

// What a field takes.
const values = {
  text: ["12345"],
  search: ["12345"],
  url: ["12345"],
  tel: ["12345"],
  email: ["a@b.c"],
  password: ["12345"],
  number: ["12345", "word"],
  date: ["2026-03-04", "tomorrow"],
  time: ["10:30", "25:99"],
  "datetime-local": ["2026-03-04T10:30", "now"],
  month: ["2026-03", "March"],
  week: ["2026-W10", "10"],
  color: ["#ff0000", "red"],
  range: ["40", "4000"],
};
export const fields = Object.entries(values)
  .flatMap(([type, all]) =>
    all.map((value) => [`<input type="${type}" maxlength="3" *>`, value]),
  )
  .concat([
    ['<textarea maxlength="3" *></textarea>', "12345"],
    ["<textarea *>old</textarea>", "a\nb"],
    ['<div contenteditable role="textbox" *>old</div>', "new"],
    ["<select *><option value=a>One<option value=b>Two</select>", "Two"],
    ["<select *><option value=a>One<option value=b>Two</select>", "b"],
    ["<select *><option value=a>One<option value=b>Two</select>", "One"],
    ["<select *><option value=a>One<option value=b>Two</select>", "Three"],
    ["<select *><option>One<option disabled>Two</select>", "Two"],
    ["<input readonly *>", "a"],
    ["<input disabled *>", "a"],
  ])
  .map(([html, value]) => ({
    title: `${html} takes ${JSON.stringify(value)}`,
    html: html.replace("*", 'data-n="X" aria-label="X"'),
    init(root, log) {
      const field = root.firstElementChild;
      field.addEventListener("change", () => log(`changed ${field.value}`));
      field.addEventListener("input", () =>
        log(`typed ${field.value ?? field.textContent}`),
      );
    },
    steps: [["fill", "X", value], ["blur"]],
  }));

// The name of `x`, as Chromium computes it for screen readers.
export const names = [
  "<button id=x>Save <b>all</b></button>",
  '<button id=x aria-label="Save">s</button>',
  '<button id=x title="Save"></button>',
  '<button id=x><img alt="Save" src="data:,"></button>',
  "<button id=x><svg><title>Save</title></svg></button>",
  '<button id=x><span aria-hidden="true">+</span>Add</button>',
  "<button id=x><span hidden>Busy</span>Add</button>",
  "<button id=x><style>b{color:red}</style>Add</button>",
  "<button id=x><span style='display:none'>Busy</span>Add</button>",
  '<input id=x aria-label="Old" aria-labelledby="l"><b id=l>New</b>',
  '<input id=x aria-labelledby="a b"><b id=b>two</b><b id=a>one</b>',
  '<input id=x><label for=x>Mail<span aria-hidden="true">*</span></label>',
  "<label>Mail <input id=x></label>",
  "<label for=x>One</label><label for=x>Two</label><input id=x>",
  "<label><input type=checkbox id=x> Pin <b>it</b></label>",
  "<label>Kind <select id=x><option>a<option>b</select></label>",
  '<input id=x placeholder="Search">',
  '<input id=x placeholder="Search" title="Find">',
  "<input id=x type=submit value=Send>",
  "<input id=x type=submit>",
  '<input id=x type=image alt="Go" src="data:,">',
  '<a id=x href="#a"><img alt="Home" src="data:,"></a>',
  "<div id=x role=menuitemradio>Left <kbd>L</kbd></div>",
  "<div id=x role=option><p>One</p><p>Two</p></div>",
  "<details><summary id=x>More</summary></details>",
  '<div data-shadow="<label for=x>Name</label><input id=x>"></div>',
  '<div data-shadow="<button id=x><slot></slot></button>">Slotted</div>',
  '<div data-shadow="<button id=x><slot>Fallback</slot></button>"></div>',
  '<button id=x><span data-shadow="<b>Drawn</b>"></span></button>',
  "<button id=x><div>One</div><div>Two</div></button>",
  "<button id=x><i>One</i><i>Two</i></button>",
];

const upload = (root, log) =>
  root.addEventListener("change", ({ target }) => {
    const { files } = target;
    if (files) log(`got ${files.length} ${files.item(0).name}`);
  });
const reactIn =
  (element) =>
  (root, log, { React, createRoot }) => {
    const made = createRoot(root);
    made.render(React.createElement(() => element(React, log)));
    return () => made.unmount();
  };

const button = (h, name, props, ...content) =>
  h(
    "button",
    { "data-n": name, ...props },
    ...(content.length ? content : [name]),
  );
/** Two pictures in a button, of which its class says which is shown. */
const pictures =
  '<style>.on .off,.new{display:none}.on .new{display:inline}</style><button data-n="Play"><i class="off">Play</i><i class="new">Play</i></button>';
const play = (type) => (root, log) => {
  const button = root.querySelector("button");
  button.addEventListener(type, () => button.classList.add("on"));
  button.onclick = () => log("played");
};

export const flows = [
  ...[
    "<b>Docs</b>",
    "Docs",
    "<svg width=9 height=9><title>Docs</title></svg>",
    '<span data-shadow="<i>Docs</i>"></span>',
  ].map((inner) => ({
    title: `a link with ${inner}`,
    html: `<input data-n="Text" aria-label="Text"><a href="https://example.test/a" data-n="Docs">${inner}</a>`,
    init(_root, log) {
      _root.lastChild.onclick = (event) => {
        event.preventDefault();
        log("followed");
      };
    },
    steps: [
      ["fill", "Text", "a"],
      ["click", "Docs"],
      ["focus"],
      ["press", "Enter"],
    ],
  })),
  ...["pointerdown", "mousedown", "focus"].map((type) => ({
    title: `a button that changes its picture on ${type}`,
    // The mouse of Chromium enters the other picture.
    ignore: /enter/,
    html: pictures,
    init: play(type),
    steps: [["click", "Play"]],
  })),
  {
    title: "a button that replaces its content on mousedown",
    ignore: /enter/,
    html: '<button data-n="Go"><b>Go</b></button>',
    init(root, log) {
      const go = root.firstChild;
      go.onmousedown = () => (go.innerHTML = "<i>Go</i>");
      go.onclick = () => log("went");
    },
    steps: [["click", "Go"]],
  },
  {
    title: "a button that is gone on pointerdown, in a row that can be focused",
    ignore: /enter/,
    html: '<p tabindex="-1" style="height:50px" data-n="Row"><button data-n="Go">Go</button></p>',
    init(root) {
      const go = root.querySelector("button");
      go.onpointerdown = () => go.remove();
    },
    steps: [["click", "Go"], ["focus"]],
  },
  {
    title: "a submit button whose click is prevented, by the element in it",
    html: '<form data-n="Form"><button data-n="Send"><b>Send</b></button></form>',
    init(root) {
      root.querySelector("button").onclick = (event) => event.preventDefault();
      root.onsubmit = (event) => event.preventDefault();
    },
    steps: [["click", "Send"]],
  },
  {
    title: "a picture that the mouse goes through, and a slot",
    html: '<button data-n="Go"><b data-n="Picture" style="pointer-events:none">Go</b></button><div data-shadow="<button data-n=Own><slot data-n=Slot></slot></button>">Own</div>',
    steps: [
      ["click", "Go"],
      ["click", "Own"],
    ],
  },
  ...["focus", "beforeinput"].map((type) => ({
    title: `a field that takes nothing from ${type} on`,
    html: '<input data-n="Text" aria-label="Text">',
    init(root) {
      root.firstChild.addEventListener(type, (event) => {
        if (type === "focus") event.target.readOnly = true;
        else event.preventDefault();
      });
    },
    steps: [["fill", "Text", "a"], ["focus"]],
  })),
  {
    title: "a field in a toolbar that keeps the caret",
    html: '<textarea data-n="Text" aria-label="Text"></textarea><div><input data-n="Size" aria-label="Size"><select data-n="Kind" aria-label="Kind"><option>a<option>b</select></div>',
    init(root) {
      root.lastChild.onmousedown = (event) => event.preventDefault();
    },
    steps: [
      ["fill", "Text", "a"],
      ["fill", "Size", "12"],
      ["focus"],
      ["fill", "Kind", "b"],
      ["focus"],
    ],
  },
  {
    title: "a field that gives the focus away",
    html: '<input data-n="A" aria-label="A"><input data-n="B" aria-label="B">',
    // happy-dom tells the first one of its focus after all.
    ignore: /^focusin/,
    init(root) {
      root.firstChild.onfocus = () => root.lastChild.focus();
    },
    steps: [["fill", "A", "1"], ["focus"]],
  },
  {
    title: "a checkbox that only its label shows",
    html: '<style>[type=checkbox]{position:absolute;opacity:0;pointer-events:none}</style><input data-n="Text" aria-label="Text"><input type="checkbox" id="pin"><label for="pin" data-n="Pin">Pin</label>',
    init(root, log) {
      root.addEventListener("change", ({ target }) => log(target.checked));
    },
    ignore: /^(true|false)$/,
    steps: [["fill", "Text", "a"], ["click", "Pin"], ["focus"], ["press", " "]],
  },
  {
    title: "a link and a button in a label",
    html: '<label data-n="Label"><input type="checkbox" data-n="Pin" aria-label="Pin"><a href="#x" data-n="Terms">Terms</a><button data-n="More">More</button></label>',
    init(root, log) {
      root.addEventListener("change", ({ target }) => log(target.checked));
      root.querySelector("a").onclick = (event) => event.preventDefault();
    },
    steps: [
      ["click", "Terms"],
      ["focus"],
      ["click", "More"],
      ["click", "Pin"],
      ["focus"],
    ],
  },
  ...["display:none", "position:absolute;opacity:0;pointer-events:none"].map(
    (style) => ({
      title: `a file field with ${style} in its label`,
      html: `<label data-n="Upload">Upload<input type="file" style="${style}"></label>`,
      init: upload,
      steps: [["files", "Upload", ["a.txt"]], ["focus"]],
    }),
  ),
  {
    title: "a file field whose click is prevented",
    html: '<input type="file" data-n="File" aria-label="File">',
    init(root, log) {
      upload(root, log);
      root.firstChild.onclick = (event) => event.preventDefault();
    },
    steps: [["files", "File", ["a.txt"]]],
  },
  {
    title: "a dialog that does not close on Escape",
    ignore: /enter/,
    html: '<button data-n="Open">Open</button><dialog><button data-n="In">In</button></dialog>',
    init(root, log) {
      const dialog = root.lastChild;
      root.firstChild.onclick = () => dialog.showModal();
      dialog.oncancel = (event) => event.preventDefault();
      dialog.onclose = () => log("closed");
    },
    steps: [
      ["click", "Open"],
      ["press", "Escape"],
      ["wait"],
      ["focus"],
      ["click", "In"],
    ],
  },
  {
    title: "a control that only an empty slot shows",
    html: '<div data-shadow="<slot><button data-n=Own>Own</button></slot>"><b>Given</b></div><div data-shadow="<slot><button data-n=Used>Used</button></slot>"></div>',
    steps: [
      ["click", "Own"],
      ["click", "Used"],
    ],
  },
  {
    title: "rules that change",
    html: '<style>.a{color:red}.b{display:none}</style><button class="a" data-n="A">A</button><button class="b" data-n="B">B</button><button data-n="Swap">Swap</button><button data-n="Rule">Rule</button>',
    init(root) {
      const [style, , , swap, rule] = root.children;
      swap.onclick = () =>
        (style.textContent = ".a{display:none}.b{color:red}");
      rule.onclick = () => {
        style.sheet.deleteRule(1);
        style.sheet.insertRule(".b{display:none}", 1);
      };
    },
    // Without these, the other controls move under the mouse.
    ignore: /enter/,
    steps: [
      ["click", "A"],
      ["click", "B"],
      ["click", "Swap"],
      ["click", "A"],
      ["click", "B"],
      ["click", "Rule"],
      ["click", "B"],
    ],
  },
  ...[
    [
      "a checkbox that hides",
      "#c:checked ~ .m{display:none}",
      '<input type="checkbox" id="c" data-n="A" aria-label="A">',
      ["click", "A"],
      ["click", "A"],
    ],
    [
      "tabs of radio buttons",
      ".m{display:none} #c:checked ~ .m{display:block}",
      '<input type="radio" name="r" data-n="A" aria-label="A" checked><input type="radio" name="r" id="c" data-n="B" aria-label="B">',
      ["click", "B"],
      ["click", "A"],
    ],
    [
      "a menu by the focus",
      ".m{display:none} div:focus-within > .m{display:block}",
      '<button data-n="A">A</button>',
      ["click", "A"],
      ["click", "Out"],
    ],
    [
      "a message by the validity",
      ".m{display:none} input:invalid ~ .m{display:block}",
      '<input type="email" data-n="A" aria-label="A" value="a@example.test">',
      ["fill", "A", "zz"],
      ["fill", "A", "b@example.test"],
    ],
    [
      "a control by the placeholder",
      "input:placeholder-shown ~ .m{display:none}",
      '<input placeholder="x" data-n="A" aria-label="A">',
      ["fill", "A", "zz"],
      ["fill", "A", ""],
    ],
    [
      "a control by :has(:checked)",
      ".m{display:none} div:has(:checked) > .m{display:block}",
      '<input type="checkbox" data-n="A" aria-label="A">',
      ["click", "A"],
      ["click", "A"],
    ],
    [
      "a control by the chosen option",
      ".m{display:none} select:has([value=b]:checked) ~ .m{display:block}",
      '<select data-n="A" aria-label="A"><option value="a">a<option value="b">b</select>',
      ["fill", "A", "b"],
      ["fill", "A", "a"],
    ],
  ].map(([title, css, html, there, back]) => ({
    title: `styles: ${title}`,
    ignore: /enter/,
    html: `<style>${css}</style><button data-n="Out">Out</button><div>${html}<p class="m"><button data-n="M">M</button></p></div>`,
    steps: [["click", "M"], there, ["click", "M"], back, ["click", "M"]],
  })),
  {
    title: "the code of a key",
    // Playwright also types it, and chooses the text before it fills a field.
    ignore: /^input|^(Control|A) is/,
    html: '<input data-n="Text" aria-label="Text">',
    init(root, log) {
      root.onkeydown = ({ code, key }) => log(`${key} is ${code}`);
    },
    steps: [
      ["fill", "Text", "a"],
      ...["a", "Z", "7", " ", "Enter", "ArrowDown", "F2", "Shift", "Alt"].map(
        (key) => ["press", key],
      ),
    ],
  },
  {
    title: "what the events of a mouse say",
    html: '<button data-n="One">One</button><button data-n="Two">Two</button>',
    init(root, log) {
      const types = "over enter move down up out leave"
        .split(" ")
        .flatMap((type) => [`pointer${type}`, `mouse${type}`]);
      for (const type of [...types, "click"]) {
        for (const each of root.children) {
          each.addEventListener(type, ({ buttons, detail, relatedTarget }) => {
            const from = relatedTarget?.dataset.n;
            log(`${type} ${each.dataset.n} ${buttons} ${detail} ${from}`);
          });
        }
      }
    },
    steps: [
      ["click", "One"],
      ["click", "Two"],
    ],
  },
  {
    title: "React: each event of a press sees what the one before it changed",
    html: "",
    init: reactIn(({ createElement: h, useState }, log) => {
      const [count, setCount] = useState(0);
      const more = () => setCount(count + 1);
      log(count);
      return button(h, "Add", {
        onPointerDown: more,
        onMouseDown: more,
        onMouseUp: more,
        onClick: more,
      });
    }),
    steps: [["wait"], ["click", "Add"], ["wait"]],
  },
  ...["pointerdown", "mousedown"].flatMap((type) =>
    [false, true].map((guard) => ({
      title: `React: a menu that a ${type} on the page closes, ${guard ? "with" : "without"} a guard`,
      html: "",
      // happy-dom does not tell one that is removed.
      ignore: /^focusout Item/,
      init: reactIn(
        ({ createElement: h, useEffect, useRef, useState }, log) => {
          const [open, setOpen] = useState(false);
          const menu = useRef();
          useEffect(() => {
            const close = ({ target }) => {
              if (!guard || !menu.current.contains(target)) setOpen(false);
            };
            document.addEventListener(type, close);
            return () => document.removeEventListener(type, close);
          }, []);
          return h(
            "div",
            null,
            button(h, "Tell", { onClick: () => log(`open ${open}`) }),
            h(
              "div",
              { ref: menu, style: { height: 90 } },
              button(h, "Menu", { onClick: () => setOpen(true) }),
              open && button(h, "Item", { onClick: () => log("item") }),
            ),
          );
        },
      ),
      steps: [
        ["wait"],
        ["click", "Menu"],
        ["click", "Item"],
        ["click", "Tell"],
        ["click", "Menu"],
        ["click", "Tell"],
      ],
    })),
  ),
  {
    title:
      "React: what follows at once, from listeners of the page and effects",
    html: "",
    init: reactIn(({ createElement: h, useEffect, useRef, useState }, log) => {
      const [text, setText] = useState("");
      const [isReady, setReady] = useState(false);
      const [row, setRow] = useState(0);
      const field = useRef();
      useEffect(() => {
        const type = () => setText(field.current.value);
        const move = ({ key }) =>
          key === "ArrowDown" && setRow((old) => old + 1);
        field.current.addEventListener("input", type);
        window.addEventListener("keydown", move);
        return () => window.removeEventListener("keydown", move);
      }, []);
      useEffect(() => setReady(!!text), [text]);
      const onKeyDown = ({ key }) => key === "Enter" && log(`row ${row}`);
      return h(
        "div",
        null,
        h("input", {
          ref: field,
          "data-n": "Text",
          "aria-label": "Text",
          onKeyDown,
        }),
        button(h, "Save", {
          disabled: !isReady,
          onClick: () => log(`saved ${text}`),
        }),
      );
    }),
    steps: [
      ["wait"],
      ["fill", "Text", "a"],
      ["press", "ArrowDown"],
      ["press", "Enter"],
      ["click", "Save"],
    ],
  },
  ...["blur", "mousedown", "pointerdown"].map((type) => ({
    title: `a list of Lit that closes on ${type}`,
    ignore: /^focus/,
    html: `<zz-list-${type} style="display:block;height:200px"></zz-list-${type}>`,
    init(_root, log, { LitElement, html }) {
      class List extends LitElement {
        static properties = { open: {}, over: {} };
        firstUpdated() {
          const place =
            type === "blur" ? this.renderRoot.querySelector("input") : document;
          place.addEventListener(type, () => (this.open = false));
        }
        render() {
          return html`<input
              data-n="City"
              aria-label="City"
              @click=${() => (this.open = true)}
            />${this.open
              ? html`<p @mouseenter=${() => (this.over = true)}>
                  <button data-n="Paris" @click=${() => log("Paris")}>
                    Paris
                  </button>
                </p>`
              : ""}<b data-n="Over">${this.over}</b>`;
        }
      }
      if (!customElements.get(`zz-list-${type}`))
        customElements.define(`zz-list-${type}`, List);
    },
    steps: [["wait"], ["fill", "City", "P"], ["click", "Paris"], ["wait"]],
  })),
  {
    title: "Lit: a click uses what the mouse changed",
    ignore: /^focus/,
    html: "<zz-over></zz-over>",
    init(_root, log, { LitElement, html }) {
      class Over extends LitElement {
        static properties = { over: {} };
        render() {
          return html`<button
              data-n="One"
              @mouseenter=${() => (this.over = "over")}
              @click=${() =>
                log(this.renderRoot.querySelector("b").textContent)}
            >
              One</button
            ><b>${this.over}</b>`;
        }
      }
      if (!customElements.get("zz-over"))
        customElements.define("zz-over", Over);
    },
    steps: [["wait"], ["click", "One"]],
  },
  {
    title: "a format button keeps the caret",
    html: '<button data-n="Bold">Bold</button><textarea data-n="Text" aria-label="Text"></textarea>',
    init(root, log) {
      const [bold, text] = root.children;
      bold.onmousedown = (event) => event.preventDefault();
      bold.onclick = () => log(document.activeElement === text);
    },
    steps: [["fill", "Text", "hi"], ["click", "Bold"], ["focus"]],
  },
  {
    title: "a click on what cannot have the focus takes it away",
    html: '<input data-n="Text" aria-label="Text"><p><span role="button" data-n="No">No</span></p><p tabindex="-1" data-n="Row"><span role="button" data-n="In a row">In a row</span></p>',
    steps: [
      ["fill", "Text", "hi"],
      ["click", "No"],
      ["focus"],
      ["click", "In a row"],
      ["focus"],
    ],
  },
  {
    title: "the mouse goes in and out",
    html: '<ul data-n="List"><li><button data-n="One">One</button></li><li><button data-n="Two">Two</button></li></ul>',
    init(root, log) {
      for (const type of ["mouseover", "mouseout", "mouseleave"]) {
        for (const each of root.querySelectorAll("[data-n]")) {
          each.addEventListener(type, () =>
            log(`${type} at ${each.dataset.n}`),
          );
        }
      }
    },
    steps: [
      ["click", "One"],
      ["click", "Two"],
    ],
  },
  {
    title: "a button of a form, by the element in it",
    html: '<form data-n="Form"><input name="a" value="1" data-n="A" aria-label="A"><button data-n="Send"><b data-n="Word">Send</b></button><button type="reset" data-n="Reset"><b>Reset</b></button><button type="button" data-n="None"><b>None</b></button></form>',
    init(root, log) {
      root.onsubmit = (event) => {
        event.preventDefault();
        log(
          `${event.submitter.dataset.n} ${new FormData(event.target).get("a")}`,
        );
      };
    },
    steps: [
      ["fill", "A", "2"],
      ["click", "Send"],
      ["click", "None"],
      ["click", "Reset"],
      ["press", "Enter"],
    ],
  },
  {
    title: "a form with an empty required field is not sent",
    html: '<form data-n="Form"><input required data-n="A" aria-label="A"><button data-n="Send">Send</button></form>',
    init: (root) => root.addEventListener("submit", (e) => e.preventDefault()),
    // A browser goes to the field, which happy-dom does not.
    ignore: /^focus/,
    steps: [
      ["click", "Send"],
      ["fill", "A", "2"],
      ["click", "Send"],
    ],
  },
  ...["keydown", "keypress", "keyup"].flatMap((type) =>
    ["Enter", " "].map((key) => ({
      title: `${key} on a button whose ${type} is prevented, or moves the focus`,
      html: '<button data-n="A">A</button><button data-n="B">B</button><button data-n="C">C</button>',
      init(root) {
        const [a, b, c] = root.children;
        a.addEventListener(type, (event) => event.preventDefault());
        b.addEventListener(type, () => c.focus());
      },
      steps: [
        ["click", "A"],
        ["press", key],
        ["click", "B"],
        ["press", key],
        ["focus"],
        ["press", key],
      ],
    })),
  ),
  {
    title: "a dialog of the page",
    // The mouse of Chromium is over what comes up under it.
    ignore: /enter/,
    html: '<button data-n="Open">Open</button><button data-n="Behind">Behind</button><dialog><p>Sure?</p><button data-n="No">No</button><button autofocus data-n="Yes">Yes</button></dialog>',
    init(root, log) {
      const dialog = root.querySelector("dialog");
      root.firstChild.onclick = () => dialog.showModal();
      root.querySelector("[data-n=No]").onclick = () => dialog.close();
      dialog.oncancel = () => log("cancel");
      dialog.onclose = () => log("closed");
    },
    steps: [
      ["click", "Open"],
      ["focus"],
      ["click", "Behind"],
      ["press", "Escape"],
      ["wait"],
      ["focus"],
      ["click", "Open"],
      ["press", "Enter"],
      ["click", "No"],
      ["wait"],
      ["focus"],
      ["click", "Behind"],
    ],
  },
  ...[
    '<p>Text</p><input data-n="A" aria-label="A">',
    '<button disabled>No</button><button hidden>No</button><button data-n="A">A</button>',
    '<div tabindex="-1" data-n="A">A</div><button data-n="B">B</button>',
    '<div data-shadow="<button data-n=A>A</button>"></div><button data-n="B">B</button>',
    '<div data-shadow="<button data-n=A>A</button>"></div>',
    "<p>Text</p>",
  ].map((html) => ({
    title: `the focus in a dialog: ${html}`,
    ignore: /enter/,
    html: `<button data-n="Open">Open</button><dialog data-n="Dialog">${html}</dialog>`,
    init(root) {
      root.firstChild.onclick = () => root.querySelector("dialog").showModal();
    },
    steps: [["click", "Open"], ["focus"], ["press", "Escape"], ["focus"]],
  })),
  ...["", " multiple"].map((multiple) => ({
    title: `a file field${multiple}`,
    html: `<input type="file"${multiple} data-n="File" aria-label="File">`,
    init: upload,
    steps: [
      ["files", "File", ["a.txt"]],
      ["files", "File", ["b.txt", "c.txt"]],
    ],
  })),
  {
    title: "a file field in a shadow root",
    html: '<div data-shadow="<input type=file data-n=File aria-label=File>"></div>',
    init(root, log) {
      upload(root.firstChild.shadowRoot, log);
    },
    steps: [["files", "File", ["a.txt"]]],
  },
  {
    title: "a hidden file field behind a button",
    html: '<button data-n="Upload">Upload</button><input type="file" hidden>',
    init(root, log) {
      upload(root, log);
      root.firstChild.onclick = () => root.lastChild.click();
    },
    steps: [
      ["click", "Upload"],
      ["choose", ["a.txt"]],
    ],
  },
  {
    title: "a file field that never was on the page",
    html: '<button data-n="Upload">Upload</button>',
    init(root, log) {
      root.firstChild.onclick = () => {
        const input = document.createElement("input");
        input.type = "file";
        input.onchange = () => log(input.files[0].name);
        input.click();
      };
    },
    steps: [
      ["click", "Upload"],
      ["choose", ["a.txt"]],
    ],
  },
  {
    title: "a file field of React",
    html: "",
    init: reactIn(({ createElement: h, useRef }, log) => {
      const field = useRef();
      const onChange = ({ target }) => log(target.files[0].name);
      return h(
        "div",
        null,
        h("input", { type: "file", hidden: true, ref: field, onChange }),
        h(
          "button",
          { "data-n": "Upload", onClick: () => field.current.click() },
          "Upload",
        ),
      );
    }),
    steps: [["wait"], ["click", "Upload"], ["choose", ["a.txt"]]],
  },
  ...[false, true].map((guard) => ({
    title: `a list of React that closes on blur, ${guard ? "with" : "without"} a guard`,
    html: "",
    init: reactIn(({ createElement: h, useState }, log) => {
      const [open, setOpen] = useState(false);
      const [value, setValue] = useState("");
      log(`${value} ${open}`);
      const pick = {
        "data-n": "Paris",
        onClick: () => setValue("Paris"),
        onMouseEnter: () => log("over it"),
        onMouseDown: (event) => guard && event.preventDefault(),
      };
      return h(
        "div",
        { style: { height: 200 } },
        h("input", {
          "data-n": "City",
          "aria-label": "City",
          value,
          onFocus: () => setOpen(true),
          onBlur: () => setOpen(false),
          onChange: (event) => setValue(event.target.value),
        }),
        open && h("p", null, h("button", pick, "Paris")),
      );
    }),
    steps: [
      ["wait"],
      ["fill", "City", "P"],
      ["wait"],
      ["click", "Paris"],
      ["wait"],
    ],
  })),
  {
    title: "a form of Lit",
    // Between two in one shadow root, these do not leave it in a browser.
    ignore: /^focus(in|out)/,
    html: "<zz-form></zz-form>",
    init(root, log, { LitElement, html }) {
      class Form extends LitElement {
        static properties = { value: {} };
        render() {
          return html`<label for="a">Name</label
            ><input
              id="a"
              data-n="Name"
              @input=${(event) => (this.value = event.target.value)}
            /><button
              data-n="Save"
              ?disabled=${!this.value}
              @click=${() => log(this.value)}
            >
              <slot></slot>
            </button>`;
        }
      }
      if (!customElements.get("zz-form"))
        customElements.define("zz-form", Form);
      root.firstChild.textContent = "Save";
    },
    steps: [
      ["wait"],
      ["click", "Save"],
      ["fill", "Name", "Ann"],
      ["wait"],
      ["click", "Save"],
      ["focus"],
    ],
  },
];

/** Tells what a dialog of the SDK answers. */
const answer = (asked, tell) =>
  asked.then((value) => tell(`answer: ${JSON.stringify(value)}`));
const form = (ui) => (element) => {
  const { controls } = ui;
  const field = (...args) => controls.formField(...args);
  element.append(
    field("Email", controls.field("x"), { required: true }),
    field("Kind", controls.select("y", ["a", "b"])),
    controls.checkbox("Pin"),
    controls.toolbar("Tools", [{ label: "Bold", onClick() {} }]),
  );
  return { dispose() {} };
};
const pick = (count) => (ui, tell) =>
  answer(
    ui.quickPick(
      Array.from({ length: count }, (_, index) => ({ label: `Item ${index}` })),
    ),
    tell,
  );

/** What the SDK draws, as `open` calls it, and what a person does there. */
export const panels = [
  ...[
    [["focus"], ["press", "Enter"]],
    [["click", "OK"]],
    [["click", "Cancel"]],
    [["press", "Escape"]],
  ].map((steps) => ({
    title: `a question, ${JSON.stringify(steps)}`,
    open: (ui, tell) => answer(ui.confirm("Sure?"), tell),
    steps,
  })),
  {
    title: "a question about something dangerous",
    open: (ui, tell) =>
      answer(ui.confirm({ title: "Delete?", danger: true }), tell),
    steps: [["focus"], ["press", "Enter"]],
  },
  {
    title: "a question for a text",
    open: (ui, tell) => answer(ui.input("Your name"), tell),
    steps: [["focus"], ["press", "Enter"]],
  },
  ...[3, 30].map((count) => ({
    title: `a list of ${count}`,
    open: pick(count),
    steps: [["focus"], ["press", "ArrowDown"], ["focus"], ["press", "Enter"]],
  })),
  {
    title: "a form",
    open: (ui) => ui.openPanel("Form", form(ui)),
    steps: [
      ["focus"],
      ["fill", "Email", "a@b.c"],
      ["focus"],
      ["fill", "Kind", "b"],
      ["click", "Pin"],
      ["press", " "],
      ["click", "Bold"],
    ],
  },
  ...["dialog", "popover"].map((presentation) => ({
    title: `a notice beside a ${presentation}`,
    open: (ui, tell) =>
      ui.openPanel(
        "Notes",
        (element) => {
          const button = document.createElement("button");
          button.textContent = "Delete";
          button.onclick = () =>
            ui.notify("Deleted", {
              action: { label: "Undo", run: () => tell("undone") },
            });
          element.append(button);
          return { dispose() {} };
        },
        { presentation },
      ),
    steps: [["click", "Delete"], ["wait"], ["notice", "Undo"], ["wait"]],
  })),
];
