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

/** Notes the events of named controls. */
export function watch(root) {
  const nameOf = (element) => element?.closest?.("[data-n]")?.dataset.n;
  const types =
    "pointerenter mouseenter pointerdown mousedown focusin focusout pointerup mouseup click input submit reset";
  for (const type of types.split(" ")) {
    root.addEventListener(
      type,
      (event) => {
        const name = nameOf(event.composedPath()[0]);
        if (name) window.seen.push(`${type} ${name}`);
      },
      true,
    );
  }
}

/** What has the focus. */
export function focused() {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement;
  }
  return element?.dataset?.n ?? element?.tagName;
}

const at = (top) => `style="position:absolute;left:300px;top:${top}px"`;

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
};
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
  ".off{display:none} .unseen{visibility:hidden} .seen{visibility:visible} .flex{display:flex} .through{pointer-events:none}";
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

export const flows = [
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
  ...["keydown", "keypress"].flatMap((type) =>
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
        null,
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
