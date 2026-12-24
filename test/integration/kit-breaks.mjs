// Breaks a copy of the kit in one place at a time, and tells which of these
// breaks neither kit-ui.mjs nor kit-browser.mjs notices.
//
//   node test/integration/kit-breaks.mjs ../affine [part of a file and title]
import { execFile } from "node:child_process";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";

/** By file: a title, what stands there, and what stands there instead. */
const breaks = {
  "press.mjs": [
    [
      "nothing is drawn after an event",
      "    drawn();\n    return goesOn;",
      "    return goesOn;",
    ],
    ["React is not drawn", 'modules["react-dom"].flushSync()', "modules"],
    [
      "one update asks for another",
      "round < 9",
      "round < 1",
      "a test gets there after a promise, when Lit has drawn it",
    ],
    ["Lit is hurried", "element.scheduleUpdate();", "element.performUpdate();"],
    ["Lit is asked again", " && !later.has(each)", ""],
    ["the pointer of a finger", 'pointerType: "mouse"', 'pointerType: "touch"'],
    ["Lit is not drawn", "if (!waiting.length) return;", "return;"],
    ["no pointerover", 'tell("over", [target], { relatedTarget: from });', ""],
    [
      "no pointerout",
      'if (from) tell("out", [from], { relatedTarget: target });',
      "",
    ],
    [
      "no mouseenter",
      'tell("enter", come, { ...only, relatedTarget: from });',
      "",
    ],
    [
      "mouseenter says not from where",
      "come, { ...only, relatedTarget: from }",
      "come, only",
    ],
    ["mouseenter from the inside out", ".reverse();", ";"],
    [
      "no mouseleave",
      'tell("leave", gone, { ...only, relatedTarget: target });',
      "",
    ],
    ["no mousemove", '["pointermove", "mousemove"]', "[]"],
    [
      "the mouse before the pointer",
      '["pointer", "mouse"]',
      '["mouse", "pointer"]',
    ],
    [
      "a prevented pointerdown",
      "const hasMouse = send(",
      "const hasMouse = true || send(",
    ],
    [
      "no pointerdown",
      'const hasMouse = send(target, "pointerdown", { buttons: 1 });',
      "const hasMouse = true;",
    ],
    [
      "a prevented mousedown",
      '(isOff(target) || send(target, "mousedown", { buttons: 1, detail: 1 }))',
      '(isOff(target) || send(target, "mousedown", { buttons: 1, detail: 1 }) || true)',
    ],
    ["mousedown says no button", "{ buttons: 1, detail: 1 }", "{ detail: 1 }"],
    ["mousedown on a disabled control", "(isOff(target) ||", "("],
    ["a press does not move the focus", "      focusFrom(target);\n", ""],
    [
      "a press goes up where it went down",
      "const end = path.find(look(window).isShown) ?? body;",
      "const end = target;",
    ],
    ["no pointerup", 'send(end, "pointerup");', ""],
    ["no mouseup", 'send(end, "mouseup", { detail: 1 });', ";"],
    [
      "mouseup on a disabled control",
      "if (hasMouse && !isOff(left(end)))",
      "if (hasMouse)",
    ],
    [
      "a click on what is gone",
      "if (target.isConnected && !isOff(end))",
      "if (!isOff(end))",
    ],
    [
      "a click on a disabled control",
      "if (target.isConnected && !isOff(end))",
      "if (target.isConnected)",
    ],
    [
      "a click only where it went down",
      "if (target.isConnected && !isOff(end))",
      "if (end === target && target.isConnected && !isOff(end))",
    ],
    [
      "a click says no detail",
      'send(end, "click", { detail: 1 })',
      'send(end, "click")',
    ],
    [
      "an element in a button does not submit",
      'if (type === "submit" && isConnected) form?.requestSubmit(control);',
      "",
    ],
    [
      "an element in a button does not reset",
      'if (type === "reset") form?.reset();',
      "",
    ],
    ["a prevented click submits", "if (goesOn && isInside", "if (isInside"],
    ["a hidden control keeps the focus", "      leave(active);\n", ""],
    [
      "only the target can get the focus",
      "outward(element).find(\n",
      "[element].find(\n",
    ],
    [
      "a hidden control gets the focus",
      "isFocusable(each) && look(window).isShown(each),",
      "isFocusable(each),",
    ],
    [
      "nothing takes the focus away",
      "      deepActive(document)?.blur();\n",
      "",
    ],
    [
      "blur cannot take away the next one",
      "      return isLost || dispatchEvent",
      "      return dispatchEvent",
    ],
    [
      "what blur took away keeps the focus",
      "    if (isLost) leave(next);\n",
      "",
    ],
    [
      "Enter on a link",
      'if (element.matches("a[href]")) return element.click();',
      "",
    ],
    [
      "Control and Enter",
      "if (ctrlKey || altKey || metaKey) return undefined;",
      "",
    ],
    [
      "Enter on a button",
      'if (element.matches("summary") || isButton(element)) return element.click();',
      "",
    ],
    [
      "Enter with a disabled button",
      "return disabled(button) ? undefined : button.click();",
      "return disabled(button) ? element.form.requestSubmit() : button.click();",
    ],
    ["Enter with two fields", ").length > 1)", ").length > 9)"],
    [
      "a key goes on where it went down",
      "(!hadFocus || target === deepActive(document))",
      "true",
    ],
    [
      "a prevented keydown",
      'const goesOn = send("keydown");',
      'const goesOn = send("keydown") || true;',
    ],
    [
      "a prevented keypress",
      'if (send("keypress", at) && key',
      'if ((send("keypress", at) || true) && key',
    ],
    [
      "a prevented keyup",
      'send("keyup") && goesOn',
      '(send("keyup") || true) && goesOn',
    ],
    [
      "a prevented cancel",
      'if (modal?.dispatchEvent(new window.Event("cancel", init))) modal.close();',
      'modal?.dispatchEvent(new window.Event("cancel", init)); modal?.close();',
    ],
    [
      "keys need a pointer",
      "    look(window).isShown(element) && !disabled(element);",
      "    canUse(element);",
    ],
    [
      "Space on a checkbox",
      "        isCheckable(target)) &&",
      "        false) &&",
    ],
  ],
  "page.mjs": [
    ["what a variable hides", "|pointer-events|var\\(/", "|pointer-events/"],
    ["the host of a link", "if (parent.nodeType === 11)", "if (parent.host)"],
    [
      "a slot shows nothing",
      "parent.shadowRoot ? slotOf(element, parent) : parent",
      "parent",
    ],
    [
      "the first slot shows all",
      '(slot) => (slot.getAttribute("name") ?? "") === name,',
      "() => true,",
    ],
    [
      "text of the light tree",
      "if (element.shadowRoot) return [...element.shadowRoot.childNodes];",
      "",
    ],
    [
      "text of an unused slot",
      "slotted.length ? slotted : element.childNodes",
      "element.childNodes",
    ],
    [
      "shadow roots are not searched",
      "if (element.shadowRoot) yield* inside(element.shadowRoot);",
      "",
    ],
    ["pointer-events in rules", "!!pointerEvents || ", ""],
    [
      "rules never hide",
      "return rule.selectorText && hides(rule)",
      "return false",
    ],
    ["rules in groups", "if (rule.cssRules?.length) return hiding(rule);", ""],
    ["rules on a long page", "return all.has(element);", "return false;"],
    [
      "a class with an escape",
      'if (selector.includes("\\\\")) return true;',
      "",
    ],
    [
      "one selector of a list",
      ".some((each) =>\n      (each.match",
      ".every((each) =>\n      (each.match",
    ],
    ["a letter with an accent", "/\\.[^\\s.#:>+~*]+/g", "/\\.[\\w-]+/g"],
    [
      "all selectors are tried",
      ".filter((each) => canFit(each, classes))",
      "",
      "only slower",
    ],
    ["the hidden attribute", "      element.hidden ||\n", ""],
    ["styles of the host", "      !!element.shadowRoot ||\n", ""],
    [
      "styles of the element",
      'takesAway.test(element.getAttribute("style") ?? "")',
      "false",
    ],
    [
      "hidden, but off the page",
      "|| (element.hidden && !display)",
      "",
      "only the text of a panel that is closed would tell",
    ],
    [
      "the content of a script",
      "/^(DATALIST|HEAD|SCRIPT|STYLE|TEMPLATE)$/",
      "/^(DATALIST|HEAD)$/",
    ],
    [
      "a closed dialog",
      'if (tagName === "DIALOG" && !element.open) return true;',
      "",
    ],
    ["a popover", 'if (element.hasAttribute("popover")) return true;', ""],
    [
      "the content of a used slot",
      'if (parent?.tagName === "SLOT") return parent.assignedNodes().length > 0;',
      "",
    ],
    ["closed details", "!parent.open &&", "false &&"],
    [
      "the summary of closed details",
      'element !== [...parent.children].find((each) => each.matches("summary"))',
      "true",
    ],
    [
      "visibility",
      'window.getComputedStyle(element).visibility !== "hidden" &&',
      "true &&",
    ],
    [
      "visibility of a slot",
      'window.getComputedStyle(slot).visibility !== "hidden"',
      "true",
    ],
    [
      "what is not on the page",
      "path.at(-1) === window.document.documentElement &&",
      "",
    ],
    ["inert", '!path.some((each) => each.hasAttribute("inert")) &&', ""],
    ["behind a dialog", "(!modal || path.includes(modal)) &&", ""],
    ["no pointer events", '.find(Boolean) === "none"', '.find(Boolean) === ""'],
    [
      "text of a hidden part",
      'if (node.nodeType !== 1 || isClosed(node)) return "";',
      'if (node.nodeType !== 1) return "";',
    ],
    ["unseen text", 'within.shown ? node.data : ""', "node.data"],
    ["one label of two", "[...(found.get(control) ?? []), label]", "[label]"],
    [
      "names with a hidden part",
      'name === "display" && isClosed(element)',
      "false",
    ],
    [
      "spaces between blocks",
      'block.test(element.tagName) ? "block" : "inline"',
      '"inline"',
    ],
    ["the name of a hidden control", "          compute(true) ||\n", ""],
    ["a name by the content", "(!isField && textOf(element)) ||", ""],
    ["a name by the placeholder", 'element.getAttribute("placeholder") ||', ""],
    [
      "a press on the outer element",
      "  function middleOf(element) {",
      "  function middleOf(element) {\n    return element;",
    ],
    [
      "a press through a picture",
      'styleOf(only).pointerEvents === "none"',
      "false",
    ],
    [
      "a press in a picture",
      'only.tagName === "svg" ? only : middleOf(only)',
      "middleOf(only)",
    ],
  ],
  "ui.mjs": [
    [
      "part of a name before the whole",
      "plain(own) === plain(name)",
      "plain(own).includes(plain(name))",
    ],
    [
      "a disabled group of options",
      ' || option.closest("optgroup[disabled]")',
      "",
    ],
    ["a chooser that stays open", "openOf(window).choosers.delete(input);", ""],
    [
      "the focus in another editor",
      "if (!isFree && !outward(active).includes(body))",
      "if (false)",
    ],
    [
      "a field without the focus",
      "if (!outward(deepActive(window.document)).includes(element))",
      "if (false)",
    ],
    [
      "a field that a press takes away",
      "if (!canUse(element) || element.readOnly)",
      "if (false)",
    ],
    [
      "a prevented beforeinput",
      'if (!tell("InputEvent", "beforeinput", { ...init, cancelable: true })) {',
      'if (!tell("InputEvent", "beforeinput", { ...init, cancelable: true }) && false) {',
    ],
    [
      "maxlength",
      "isFree && maxLength >= 0 ? data.slice(0, maxLength) : data",
      "data",
    ],
    [
      "no change event",
      'if ("value" in element) tell("Event", "change", { composed: false });',
      "",
    ],
    [
      "a file field by its label",
      'isCheckable(element) || element.type === "file"',
      "isCheckable(element)",
    ],
    [
      "a checkbox by its label",
      'isCheckable(element) || element.type === "file"',
      'element.type === "file"',
    ],
    [
      "aria-disabled",
      '|| element.getAttribute("aria-disabled") === "true"',
      "",
    ],
  ],
  "dom.mjs": [
    ["window.event", "    window.event = event;\n", ""],
    ["window.event stays", "      window.event = before;\n", ""],
    [
      "a dialog that keeps nobody away",
      "if (isModal) modals.add(this);",
      "modals.add(this);",
    ],
    [
      "a dialog says at once that it closed",
      "    later(() => {",
      "    [0].forEach(() => {",
    ],
    [
      "a closed dialog closes again",
      "if (!this.open) return;",
      "if (!this.open && value === undefined) return;",
    ],
    [
      "a dialog that cannot open",
      "if (this.open || (isModal && !this.isConnected)) {",
      "if (false) {",
    ],
    [
      "requestClose asks nobody",
      "if (this.open && this.dispatchEvent(cancel)) this.close(value);",
      "this.close(value);",
    ],
    [
      "a label gives no focus",
      "if (isFocusable(control) && look(window).isShown(control)) control.focus();",
      "",
    ],
    [
      "a link in a label",
      "if (pressed.find((each) => each.matches(active)) !== this) return goesOn;",
      "if (pressed.includes(control)) return goesOn;",
    ],
    ["a dialog keeps the focus", "      before.get(this)?.focus();\n", ""],
    [
      "autofocus in a dialog",
      "(first ?? fields[0] ?? this).focus();",
      "(fields[0] ?? this).focus();",
    ],
    [
      "a chooser although the click is prevented",
      "if (!event.defaultPrevented) choosers",
      "choosers",
    ],
  ],
  "gaps.mjs": [
    [
      "brackets in a selector",
      'rest = rest.replace(/\\([^()]*\\)|\\[[^[\\]]*\\]/g, "");',
      "",
    ],
    [
      "brackets in brackets",
      "for (let before; before !== rest; )",
      "for (let before; !before; )",
    ],
    [
      "quotes in a selector",
      `selector.replace(/"[^"]*"|'[^']*'/g, "")`,
      "selector",
    ],
    ["autofocus as a property", 'autofocus: boolean("autofocus"),', ""],
    ["aria properties", "nullable(`aria-${name.toLowerCase()}`)", "[]"],
    ["draggable", 'this.setAttribute("draggable", !!value);', ""],
    ["spellcheck of what it is in", "this.closest(`[${attribute}]`)", "this"],
    [
      ":modal",
      "modals.has(element) && element.open && element.isConnected",
      "false",
    ],
    [":enabled", '!element.matches(":disabled"),\n  focus', "true,\n  focus"],
    [
      ":dir",
      "(element, wanted) => direction(element) === wanted.trim()",
      "() => false",
    ],
    ["a form in a selector", "node[PropertySymbol.proxy] ?? node", "node"],
    [
      "an answer that is remembered",
      "changing.test(selector) ||\n        //",
      "//",
    ],
    ["one that comes in front", 'selector.includes("+") &&', "false &&"],
    [
      "escaped names",
      "parse.call(this, readable(selector))",
      "parse.call(this, selector)",
    ],
    ["hidden in a style", ":where([hidden]), ", ""],
    ["dir in a style", ":where([dir]:dir(rtl)) { direction: rtl; }", ""],
    [
      "a variable from outside",
      "element.parentElement ?? element.parentNode.host",
      "undefined",
    ],
    ["overflow", 'return name === "overflow-x" ? x : y;', 'return "visible";'],
    [
      "a style that others change",
      "if (ask(element, selector, ...rest) === was) continue;",
      "continue;",
    ],
    ["a change by a script", "        changes++;", ""],
    ["a style that forgets too much", "classList?.contains(name)", "false"],
    [":defined in another window", "ownerDocument.defaultView?", "globalThis"],
    [
      "contenteditable without a value",
      '("contenteditable") === ""',
      '("contenteditable") === "none"',
    ],
    ["one kind of data", "type === kindOf(format)", "true"],
    ["the files of a drop", "init?.dataTransfer ?? null", "null"],
    ["the kinds of a drop", '.concat(files ? "Files" : [])', ""],
    ["the way of a selection", '? "forward"', '? "backward"'],
  ],
};
const all = Object.entries(breaks).flatMap(([file, some]) =>
  some.map(([title, before, after, reason]) => ({
    file,
    title,
    before,
    after,
    reason,
  })),
);

const index = process.env.KIT_BREAK;
if (index === "none") {
  // All must pass there.
} else if (index) {
  // In a process whose kit is to be broken.
  const { file, title, before, after } = all[index];
  registerHooks({
    load(url, context, next) {
      const loaded = next(url, context);
      if (!url.endsWith(`/packages/test-kit/${file}`)) return loaded;
      const source = String(loaded.source);
      if (source.split(before).length !== 2) {
        throw new SyntaxError(`"${title}" is not in ${file}, or twice`);
      }
      return { ...loaded, source: source.replace(before, () => after) };
    },
  });
} else {
  const checkout = resolve(process.argv[2] ?? "../affine");
  const wanted = process.argv[3] ?? "";
  const tests = [
    ["kit-ui.mjs", checkout],
    ["kit-browser.mjs", checkout],
  ];
  /** What a run says, or nothing if it passes. */
  const run = ([name, ...args], env) =>
    new Promise((done) =>
      execFile(
        process.execPath,
        [
          // A break can cause a loop that would take all memory.
          "--max-old-space-size=4096",
          "--import",
          import.meta.url,
          join(import.meta.dirname, name),
          ...args,
        ],
        { env: { ...process.env, ...env }, maxBuffer: 1e9, timeout: 600_000 },
        (error, output, errors) => {
          // One that never ends says nothing about the break.
          const isLost = error?.killed || errors.includes("heap out of memory");
          if (isLost) done("NO ANSWER");
          else done(error ? `${output}${errors}` : undefined);
        },
      ),
    );
  for (const test of tests) {
    const said = await run(test, { KIT_BREAK: "none" });
    if (said) throw new Error(`${test[0]} fails without a break:\n${said}`);
  }
  const missed = [];
  const queue = [...all.entries()].filter(([, { file, title }]) =>
    `${file}, ${title}`.includes(wanted),
  );
  console.log(`${queue.length} breaks`);
  async function work() {
    for (let next; (next = queue.shift()); ) {
      const [index, { file, title, reason }] = next;
      const env = { KIT_BREAK: String(index) };
      let by;
      let isLate = false;
      for (const test of tests) {
        const said = await run(test, env);
        // That breaks more than the one place.
        if (said?.includes("SyntaxError")) throw new Error(said);
        // What first says so, to see that it is for this break.
        const [, first] =
          said?.match(/^not ok[^]*? error: (?:\|-\n +)?(.+)/m) ?? [];
        if (said === "NO ANSWER") isLate = true;
        else if (said) by = `${test[0]}, ${first}`;
        if (by) break;
      }
      if (by && reason) by += `, although "${reason}"`;
      console.log(
        `${file}, ${title}: ${by ?? `${isLate ? "NO ANSWER" : "NOT NOTICED"}${reason ? `, ${reason}` : ""}`}`,
      );
      if (!by && !reason) missed.push(`${file}, ${title}`);
    }
  }
  // Each has a Chromium of its own.
  await Promise.all(Array.from({ length: 12 }, work));
  if (missed.length) {
    console.error(`Nobody notices:\n${missed.join("\n")}`);
    process.exitCode = 1;
  }
}
