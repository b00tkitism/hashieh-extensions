# @hashieh-ext/test-kit

Test an AFFiNE plugin in Node 22.18+ against the real extension host. The
package brings that host, the app's note store and the shared modules of
plugins, so you need no AFFiNE checkout. Keep it in `devDependencies`; its
export is Node-only. A new plugin from `create-hashieh-plugin` has a
`renderer.test.ts` that uses it: `npm test` builds the plugin and runs it.

```js
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@hashieh-ext/test-kit";

test("offline changes arrive after reconnect", async (t) => {
  const lab = await createWorkspace({
    paragraphs: { first: "Draft" },
  });
  t.after(() => lab.dispose());
  const a = await lab.editor("A");
  const b = await lab.editor("B");
  /** @type {import("@hashieh-ext/test-kit").TestRelease} */
  const release = {
    manifest: {
      id: "org.example.notes",
      version: "1.0.0",
      sdkVersion: "1.1.0",
      name: "Notes",
      main: "dist/renderer.js",
      tier: "stable",
      platforms: ["web"],
      capabilities: ["workspace.write"],
    },
    create: () => ({}),
  };
  await Promise.all([a.install(release), b.install(release)]);
  a.setOnline(false);
  a.doc.transact(() => a.doc.setText("first", "Review"));
  await lab.sync();
  assert.equal(b.doc.block("first")?.text, "Draft");
  a.setOnline(true);
  await lab.sync();
  assert.equal(b.doc.block("first")?.text, "Review");
});
```

`install` represents explicit approval. Supply `create()` to return a fresh
plugin instance on every load, or leave it out and give the built files. The
fixture server uses unique renderer bytes for each `create` release; the host
checks them, then the kit calls the matching factory. `install(release,
{ corrupt: true })` exercises integrity rejection. The fixture withdraws rejected
downloads. After an approved release fails activation, call `rollback()` to
restore the previous cached revision. `restart()` keeps the profile, notes and
approvals. After `setOnline(false)` it starts from the saved plugins, as the app
does. Reacquire `editor.doc`, `editor.context` and `editor.exports` after
any revision change or restart.

## Built plugins

`releaseFromDirectory(folder)` reads a plugin after `hashieh-plugin build`, or a
packed one, with its settings schema, texts, assets and workers. Its own
`dist/renderer.js` runs, with the same Yjs, Lit, React and Signals as the host:

```js
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

const lab = await createWorkspace();
const editor = await lab.editor("A");
await editor.install(await releaseFromDirectory("."));
```

`lab.modules` is that shared table. Import `yjs` in your tests normally: it is the
same instance. The app repairs Undo in its Yjs with a patch, and the kit gives the
`yjs` that npm installs the Undo of the app. `TestRelease.files` takes files by
path, to add an asset to a `create` release. `lab.host` names the AFFiNE version
and the hashes of the host scripts under test. Developing the host? Pass
`checkout: "../affine"`.

## Several plugins

`install` takes several releases, in any order; required plugins start first.
`plugin(id)` gives each one's `context`, `exports`, `status`, `reason`,
`enable()`, `disable()`, `remove()` and `rollback()`, as Settings does.
`editor.context` and `editor.exports` are those of the first installed plugin.

```js
await editor.install([consumer, provider]);
await editor.plugin("org.example.provider").disable(); // stops the consumer too
await editor.install(optionalProvider, { enable: false }); // listed only
await editor.plugin("org.example.optional").enable(); // appears while running
```

## Notes

Without options there is one note, `doc`, with the `paragraphs` you give. `docs`
adds more, each `"open"` (the default), `"closed"`, `"missing"` or `"partial"`,
also `trashed`, and `readable: false` or `writable: false`:

```js
const lab = await createWorkspace({
  docs: {
    doc: { paragraphs: { first: "Draft" } },
    plan: { title: "Plan", paragraphs: { a: "Friday" }, state: "closed" },
    late: { title: "Late", paragraphs: { b: "Soon" }, state: "missing" },
  },
});
const editor = await lab.editor("A");
editor.docs.deliver("late"); // its content arrives
editor.docs.trash("plan");
editor.docs.setReadable("plan", false);
await editor.navigate("plan"); // the editor shows another note
```

With a page, a `"missing"` or `"partial"` note is shown as loading, as in the
app: there is no editor, selection or canvas until its content arrives.

`docs.scan`, `docs.versions`, `docs.get`, `docs.readBlocks` and change events
work on all of them, over the same scanner and storage as in the app. Creating,
listing and organising notes (`docs.create`, `docs.meta`, `ctx.tags`,
`ctx.properties`, collections, folders, journals) use the app's services, which
need a page: pass `dom: true`. Without it those reject with `unavailable`.

## Testing restricted note access

For a release with `notes.scoped`, use `TestRelease.createScoped()`. Its
`activate` receives the SDK's `ScopedPluginContext`. You can also install the
built package. Read the same context on `editor.scopedContext` or
`editor.plugin(id).scopedContext`. The usual `context` and `editor.doc`
getters throw for these releases, even after approval.

```ts
import { createWorkspace, type TestRelease } from "@hashieh-ext/test-kit";

const lab = await createWorkspace({
  dom: true,
  paragraphs: { first: "Thursday" },
});
try {
  const editor = await lab.editor("A");
  const release: TestRelease = {
    manifest: {
      id: "org.example.scoped",
      name: "Scoped example",
      version: "1.0.0",
      sdkVersion: "1.1.0",
      main: "dist/renderer.js",
      tier: "stable",
      platforms: ["web"],
      requiredFeatures: ["scoped-notes"],
      capabilities: ["notes.scoped", "notes.read"],
      activation: ["onWorkspace"],
      contributes: {
        commands: [{ id: "org.example.scoped.choose", title: "Choose notes" }],
      },
    },
    createScoped: () => ({
      activate(ctx) {
        return ctx.env.supports("scoped-notes");
      },
    }),
  };
  await editor.install(release);
  const pkg = editor.plugin(release.manifest.id);
  const answer = pkg.reviewNotes({
    selection: ["doc"],
    approve: ({ scope, notes }) =>
      scope === "selected" && notes.length === 1 && notes[0]?.id === "doc",
  });
  const granted = await pkg.scopedContext.scopedNotes.request({
    scope: "selected",
    actions: ["read"],
  });
  if (!granted) throw new Error("Missing approval");
  const note = await granted.read("doc");
  if (!note.text.includes("Thursday")) throw new Error("Wrong note");
  editor.permissions.set("notes.scoped", false);
  if (!granted.signal.aborted) throw new Error("Access continued");
  answer.dispose();
} finally {
  lab.dispose();
}
```

With `dom: true`, `TestPlugin.reviewNotes` takes a `TestNoteReview` and
acts as the person reviewing the request. The kit resolves `selection`
against the first 100 pages of choices offered by the host. Pick note IDs,
one folder ID or one collection ID, as appropriate. Omit the selection to
dismiss the picker. Current-note and whole-workspace requests go directly
to `approve`, where `sample` marks a partial list. The callback can pause or
refuse approval. Without an answer the kit dismisses the request.
Disposing the answer stops future approvals and rejects a pending decision.
To end existing access, dispose the approval handle or revoke its permission.
Restarting the renderer clears both.

A headless editor can test the restricted activation shape and permissions.
Opening the note picker needs `dom: true`. Each lab has just one workspace,
so a permitted `requestFromWorkspace()` rejects with `unavailable`. Use a
real client to test cross-workspace selection and the copy preview.

## Two editors, offline and failures

By default, editors with the same name share `storage.user` after `sync()`.
For independent accounts with the same display name, pass different account
IDs. Devices sharing an explicit account ID can have different names.
These synthetic IDs also identify the session and presence. Choose 1–128
ASCII letters, digits, dots, dashes or underscores. The ID `local` is reserved.
An implicit account never receives an explicit account's private storage.

```js
const phone = await lab.editor("نورا", { account: "id-1", platform: "mobile" });
const laptop = await lab.editor("Laptop", { account: "id-1" });
const other = await lab.editor("نورا", { account: "id-2" });
await Promise.all([phone, laptop, other].map((e) => e.install(release)));
phone.context.storage.user.set("draft", "private");
await lab.sync({ copies: 3 });
assert.equal(laptop.context.storage.user.get("draft"), "private");
assert.deepEqual(other.context.storage.user.entries(), {});
```

This example needs a release supporting web and mobile with `storage`.
With `copies` from 1 to 16, sync applies the same Yjs update packet that
many times in both directions. This lets you check for duplicate writes and
notifications, even for a deletion. A new call to `sync()` computes fresh
differences again.

Use `editor.setWritable(false)` to revoke workspace writes,
`editor.setReadable(false)` to deny reads of the open note and
`editor.permissions.set("storage", false)` to revoke an optional grant.
Repeat with `true` to restore access. Test a server refusing a queued edit
with `failDelivery("server", "permission_denied")` separately.

`setOnline(false)` disconnects presence, the catalog and sync. `sync()` exchanges
Yjs updates and releases the current barriers of online editors. A later write
during an outstanding barrier may require another `sync()`.
`failDelivery("local", "quota")` or `failDelivery("server", "permission_denied")`
keeps changes from getting further until you call it without a code.
`failSync("message")` makes the server refuse sync until called without one.
Dispose the workspace at the end of a test.

`editor.storage` is the device of one editor. Notes, files and plugin databases
count against `setQuota(bytes)`, and `used()` tells how many bytes they take.
`fail("write" | "read" | "upload" | "download", code)` lasts until `recover()`,
and `evict()` drops what the device keeps, as a browser may, and starts the
plugins again: notes, files, `storage.local`, `storage.device`, device settings,
and everything that had not reached the server. `sync()` brings the notes back.
The files of `ctx.storage.blobs` travel between editors with `sync()`.

```js
editor.storage.fail("upload");
const key = await blobs.put(new Blob(["draft"]));
await assert.rejects(blobs.retry(key));
editor.storage.recover();
await blobs.retry(key);
```

## Missed schedules, retries and duplicate deliveries

Use `createTimeline` from `@hashieh-ext/test-kit` to supply deterministic
events to a test handler. Each call creates an independent clock. Node's
timers, the host and other tests keep running on their own clocks. Pass
`clock.now` into code that needs the simulated time. All values use
nonnegative, whole milliseconds. Wall time starts at midnight UTC on
1 January 2026 unless you supply `now`.

```js
import { createTimeline } from "@hashieh-ext/test-kit";

const clock = createTimeline({ now: 0 });
t.after(() => clock.dispose());

const handled = new Set();
const apply = ({ key }) => {
  if (handled.has(key)) return;
  handled.add(key);
  throw new Error("Lost acknowledgement after commit");
};
clock.schedule(
  "daily",
  { at: 10, every: 10, missed: "latest", retryDelays: [5] },
  apply,
);
clock.sleep(34);
const [first] = await clock.advance();
assert.equal(first.scheduledAt, 30);
clock.setTime(1);
await clock.duplicate(first, apply);
const [retry] = await clock.advance(5);
assert.equal(retry.attempt, 2);
assert.equal(retry.key, first.key);
assert.deepEqual([...handled], [first.key]);
```

The example keeps receipts in a set. In a real test, route the input to
your handler and assert that your application records one result. A timeline
deliberately delivers duplicates, including to a second callback supplied to
`duplicate`. It never makes your handler idempotent on its own.

To test worker loss after a write, store the delivery key in a unique record
field. Throw after committing, call `editor.restart()`, then advance the
retry and replay the first delivery. Use the new `editor.context` on every
attempt and assert one stored record per key. Revoke `records.write` before
the next occurrence to check that no new record can be created. These inputs
exercise local handlers. Registering a durable schedule through
`ctx.records.jobs` requires an authorized server.

- `advance(ms)` awaits handlers in deadline order. Omit the argument to
  deliver everything due now. Ties follow registration order, then retry order.
  `sleep(ms)` moves both clocks without delivering anything.
- `setTime(ms)` moves wall time only. A backward jump never rewinds the
  schedule. `elapsed` tracks elapsed time since creation, including sleep.
- Set `missed` to `"all"` for every pending occurrence, `"latest"` for the
  most recent or `"skip"` to ignore past deadlines. An event due exactly
  now runs under every policy. A one-time event omits `every`.
- Throw or reject to simulate failure. Each `retryDelays` entry supplies
  one wait on the elapsed clock. An exhausted failure rejects `advance()`
  at that instant. `duplicate(event)` immediately replays one issued attempt
  without affecting automatic retries. A replay failure rejects directly.
- Dispose the registration to abort its signal, queued retries and future
  replays. Dispose the clock at the end of the test. A timeline admits up to
  256 registrations, 32 retry delays per schedule, 4,096 outstanding retries
  and 10,000 attempts per advance.

## Revisions and unsupported clients

Exercise the actual catalog and activation checks with a platform option
of `web`, `mobile`, `desktop`, `android` or `ios`. A web-only release is
incompatible with Android. These settings exercise platform checks and
`ctx.env.platform` without starting native services. To exercise a fallback
branch on an older client, list the features that its
`ctx.env.supports(name)` should report as missing. This changes feature
detection only. The underlying SDK and methods remain installed.

```js
const old = await lab.editor("Old laptop", {
  account: "id-1",
  unsupported: ["shared-text"],
});
await old.install(release);
assert.equal(old.context.env.supports("shared-text"), false);
await old.install({
  ...release,
  manifest: { ...release.manifest, version: "2.0.0" },
});
old.setOnline(false);
await old.rollback();
await old.restart();
assert.equal(old.context.plugin.version, release.manifest.version);
```

After an update, rollback or restart, read `editor.context`, `editor.doc`
and `editor.exports` again. A timeline handler can read them on each attempt
to exercise an upgrade between a lost acknowledgement and its retry.

## The page: selection, menus, dialogs and the canvas

With `dom: true` the host runs on a page from happy-dom, which you add to your
`devDependencies`. A process has one such page, so its scripts load once.
Its globals, such as `document`, are there while a workspace that uses it is.
When the last such workspace is disposed, the page is put back as a new one.
That removes what was added to it, such as listeners, observers, elements,
styles and stubs on `window` and `document`, and resets what was replaced there,
the title, the address and history, the selection, scroll positions, cookies,
stored values, the clipboard and permissions, and the screen, media and
`navigator` settings. What was changed on a prototype stays, and so does what
`Object.defineProperty` puts in place without `configurable: true`, such as a
fake `navigator.clipboard`.
Workspaces that are open at the same time, and the editors of one workspace,
share the page.

Elements can be defined again on the new page, and also after `restart()`,
`storage.evict()` and other changes that start the host anew, if no other editor
runs plugins. A module that a test imports runs only once, so an element it
defined keeps its class until the same name is defined again, although
`customElements.get()` does not return it. Editors that run at the same time
have one element registry, so a plugin that defines an element by a fixed name
installs in only one of them.

As in a browser, what an event handler or a frame callback throws is uncaught
and fails the test, unless an `error` listener on `window` calls
`preventDefault()`. This includes the call of a browser function that happy-dom
does not have. The same holds for what React gives to `reportError`: errors of
its handlers, and render and effect errors without an error boundary. A rejected
`connectedCallback` is an unhandled rejection. A canvas has a 2D context that
takes all calls and draws nothing.

`navigator`, `FormData`, `FileReader` and `ClipboardItem` are the page's.
`Blob`, `File`, `URL` and `DOMException` stay those of Node, also as
`window.File` and so on, and the page takes them: `new FormData(form)` can be
sent with `fetch`, `FileReader` reads any `Blob`, and a `ClipboardItem` gives
`Blob`s of Node. `navigator.onLine` is always `true` there.

`ctx.clipboard` and `navigator.clipboard` are one clipboard, so a test can read
what a plugin copied, or replace `navigator.clipboard` or a method of it. To test
a refusal, set the `state` of
`await navigator.permissions.query({ name: "clipboard-write" })` to `"denied"`.
Without a page `ctx.clipboard` and `ctx.files` are `unavailable`. With one,
`ctx.files.save` answers `"started"` and writes no file.

A test then does what a person does:

```js
const lab = await createWorkspace({ dom: true, paragraphs: { first: "Hello" } });
const editor = await lab.editor("A");
await editor.install(release);
editor.select({ id: "first", offset: 0, length: 5 });
const run = editor.runCommand("org.example.notes.shout", "more");
await editor.ui.waitFor(() => editor.ui.panels().length);
editor.ui.fill("Suffix", "!");
editor.ui.click("OK");
await run;
assert.equal(editor.ui.notices()[0].text, "HELLO!");
```

`runCommand` offers a command only where its `contributes` entry and the
selection allow it, so `"slash"`, `"more"`, `"toolbar"` and `"mobile"` need a
selected block.

Buttons and fields are found by the names that a screen reader would read, also
in the open shadow roots of Lit elements, in the newest dialog or else anywhere
in the editor. `ui.click` and `ui.fill` do what a person can. They throw for a
control that is hidden, disabled, read-only or behind a dialog, for an option
that a list does not have, and for a value that a field does not take, such as
"tomorrow" for a date.

`click` sends all events of a mouse in their order, from `pointerover` to
`click`, and moves the focus in between unless a handler prevents `mousedown` or
`pointerdown`. React and Lit draw after each of them. If the control is gone or
disabled by then, no `click` follows, as in a browser. `fill` presses the field,
then puts in the whole value, with one `input` and one `change` event. It throws
if the press does not give the field the focus. It takes `true` or `false` for a
checkbox, the value or the text of an option, and a `File` or a list of them for
a file field. After it, `ui.press("Enter")` submits the form of that field; on a
button it presses that. `ui.press("Escape")` closes a modal dialog.

`await editor.ui.chooseFiles(new File(["a"], "a.txt"))` answers the file chooser
that `ctx.files.pick` or a press on a button opened. `ui.body` and
`panel.element` are the DOM, for everything else.

`canvas: true` is `dom: true` plus the app's own surface, on a canvas of 1440 by
900. `ctx.canvas` creates real elements, frames and connectors, with locks and
Undo, and the canvas tools of plugins receive strokes:

```js
editor.canvas.pointer({ type: "pen", pressure: 0.7, points: [[0, 0], [40, 20]] });
editor.canvas.lock(elementId);
editor.canvas.select(elementId);
editor.canvas.navigateAway(); // `navigate(docId)` comes back
```

`lab.search` answers `ctx.search`: `respond(items)` for queries,
`references(items)` for links, `setIndexing(true)` while the index is built.
Without an answer those calls fail with `unavailable`. Notes in Trash and
refused notes are left out by the host, as in the app.

## Slots and views

`editor.mount(id, props)` shows a slot or view that a plugin registered, by the
ID of its manifest entry, as the app does when the user opens it. The plugin is
activated as in the app, so a slot without an activation event stays empty, and
the host's rules for `update` and disposal apply.

```js
const panel = await editor.mount("words.panel");
await editor.ui.waitFor(() => panel.element.textContent.includes("words"));
panel.update({ docId: "other" });
panel.dispose();
```

A view gets `params`, `workspaceId`, `view` and, in the sidebar, `docId`.
`panel.title` and `panel.params` follow `view.setTitle` and `view.setParams`,
and `panel.setVisible(false)` hides it. Nothing is laid out, so check sizes,
scrolling and focus order in a browser.

`ctx.ui.views.open` opens no tab or page here, so `editor.mount` stands for one.
Every mount of a main view is a page with parameters of its own. It starts with
those that `views.open` gave, and what it sets ends with it. With `at: "active"`,
the default, `views.open` changes the page that was mounted last. A sidebar view
keeps its parameters until a reload. A second mount of it, while the first is
there, is in another pane of a split view, and `views.open` reaches the first.
Parameters that you give to `mount` or `update` count as those of the page or
pane. A mount stays empty after its plugin stops. The next mount of the view
takes its place, with its parameters, unless you disposed it first.
`editor.restart()`, `install` and `rollback` reload the app: pages of main views
keep their addresses, and sidebar views start without parameters.

## The internals tier

With `dom: true` or `canvas: true` a plugin of the internals tier gets
`ctx.services` and `ctx.framework` over the app's own services, can add services
of its own to `framework.scopes`, and its `editor.registerView` extensions are
part of the editor. The app's views of blocks and its own UI are not there.

## Workers

`createWorkspace({ worker: "threads" })` runs `ctx.createWorker` in
`node:worker_threads`, from the files of the release. Messages, transfers,
errors and `terminate()` behave as in a browser, and the host's limits and
cleanup apply. A worker there has no DOM and no `importScripts`.

## What needs a browser

Nothing is drawn or laid out, `dom: true` and `canvas: true` included. Use
browser tests for rendering, sizes and focus, real storage quotas, module
loading and synchronization with a server.

`@hashieh-ext/test-kit/browser` gives Chromium as a desktop, a phone or a tablet,
with trusted input from a mouse, a finger or a pen, for your own views or a
running AFFiNE. It needs `playwright-core` and Chromium:

```js
import { openBrowser } from "@hashieh-ext/test-kit/browser";

const { page, pointer, close } = await openBrowser({ profile: "tablet" });
await page.setContent(html);
await pointer({ points: [[10, 10], [60, 40]], pressure: 0.3 });
await close();
```

### Where the simulated page differs from a browser

These come from happy-dom, and the kit leaves them as they are. Where happy-dom
gives a wrong answer without an error, the kit corrects what the SDK and its
examples use: properties with an attribute, such as `autofocus` and `ariaLabel`,
selectors such as `:modal` and `:enabled`, dialogs, `dir` and hidden elements in
computed styles, `DragEvent` and `CompositionEvent`.

- **Stubs:** a function on `window` and its bare name are two. Stub both:
  `for (const place of [window, globalThis]) t.mock.method(place, "matchMedia", fake)`.
  `alert`, `confirm` and `prompt` do not exist until you set both, and you delete
  the one on `globalThis` after the test.
- **Comparing elements and events:** write `assert.ok(element === other)`. If
  `assert.equal(element, other)` fails, Node describes the whole page for its
  message, which takes gigabytes of memory, and the test seems to hang.
- **Links and forms:** one that no handler prevents changes `location` and loads
  nothing. Check `event.defaultPrevented`, not the address.
- **Pictures:** an `Image` with a `blob:` address never loads, and a broken one
  fires `load`. Use a `data:` address, or test it in a browser.
- **Not there at all:** these throw, so ask first whether they exist:
  `Option`, `Highlight`, `Worker`, `indexedDB`, `requestIdleCallback`,
  `visualViewport`, `document.fonts`, `document.execCommand`,
  `document.caretRangeFromPoint`, `navigator.storage` and `Notification`.
- **Observers and scrolling:** `ResizeObserver` and `IntersectionObserver` never
  report. A changed `scrollTop` is kept but sends no `scroll`: dispatch one.
- **Chosen files:** `input.files` that a test set itself has no `item()`. Use
  `ui.fill` or `ui.chooseFiles`.
- **Listeners:** `return false` prevents nothing, so call `preventDefault()`. A
  `signal` that is aborted already does not keep a listener away, so check
  `signal.aborted`. A `once` listener that causes its own event runs again.
- **Disabled groups:** `button.click()` works in a `<fieldset disabled>`. Use
  `ui.click`, which refuses it.
- **Promises during a press:** a browser runs them after each listener, the kit
  only when `ui.click` has returned. What React draws because the mouse only moved
  over something also comes then. And a menu whose effect adds a `click` listener
  to `document` closes at once in a browser, with the click that opened it, but not
  here. Test such a menu in a browser.
- **Focus:** `focus()` works on a hidden element, and on a `div` without
  `tabindex`. An element that is removed gets no `blur`, and one that a script
  disables or hides keeps the focus until the next press. A form with a wrong
  field is not sent, but the field does not get the focus.
- **Fields that `ui.fill` refuses:** it types at once after the press. If your
  field takes the focus only in a timeout or an animation frame, wait and call
  `ui.fill` again. A field that is `readonly` until it has the focus is refused
  before the press: give it the focus with `focus()`, then call `ui.fill`.
- **Shadow roots:** a listener outside gets the inner element as `event.target`,
  and a browser gives it the host. Use `event.composedPath()[0]`. Focus events
  between two elements of one shadow root also reach that listener. There is no
  `assignedSlot`, and no `slotchange` is sent.
- **Selectors:** `:hover`, `:active`, `:default`, `:in-range`, `:out-of-range` and
  `:popover-open` fit nothing, and neither does `[data-x="two words" i]`. With
  `li ~ li.a`, `querySelectorAll` can give an element twice.
- **Selection:** `selectionchange` is sent at once for each change, not later for
  all. A selection or range in text that is removed stays in that text, and does
  not move with text that is inserted before it.
- **Styles:** `:host { display: none }` can lose against the styles of AFFiNE. Use
  the `hidden` attribute. Rules in `@layer` and nested ones, such as
  `.menu { &.closed { … } }`, do not apply, so what they hide counts as shown.
  `element.style` drops values with `min()`, `max()`, `clamp()`, `env()` or `dvh`.
  `insertRule`, `deleteRule` and `replaceSync` on a sheet in use do not renew a
  style that was read before. `:host(:first-child)` and `:host(:last-child)` keep
  their first answer, and so does the `direction` of an element with `dir="auto"`
  when the text in it changes.
- **Popovers:** `showPopover()` does not exist, and an element with the `popover`
  attribute always counts as closed.
- **Elements:** what `connectedCallback` and the other callbacks throw reaches the
  caller of `append`, `remove` or `setAttribute`. Do not catch it there.
- **Text:** `innerText` has other line breaks than in a browser, and none for
  `<br>`. Compare `textContent`.
- **Text fields:** a `type="number"` field keeps `1,5`, which a browser refuses,
  and in a field that nobody used yet the caret is at the end, not at the start.
  `setRangeText(text, start, end, "end")` puts the caret at the end of all text.
  Check the caret in a browser. A `<textarea>` keeps `\r\n` in its value, and
  `cloneNode` does not copy what is checked or chosen.
- **Mouse events:** `pageX` and `pageY` are always 0. Use `clientX` and `clientY`.

To run the same view in a real page, give its function to the browser. It must
not use anything from outside itself; bundle it first if it does:

```js
import { openBrowser } from "@hashieh-ext/test-kit/browser";

const mount = (element) => {
  element.innerHTML = "<button>Save</button>"; // your view
};
const { page, close } = await openBrowser();
await page.setContent("<main></main>");
await page.evaluate(`(${mount})(document.querySelector("main"))`);
await page.getByRole("button", { name: "Save" }).click();
await close();
```

For the whole plugin, run `hashieh-plugin dev --serve`, open your AFFiNE with
`page.goto`, and add the plugin there as a user does.

## Services

Pass `http: createHTTP()` to answer `ctx.net.fetch`. Without it every request
fails, so a test never reaches a real service. The host still checks `hosts`.

```js
const http = createHTTP();
const lab = await createWorkspace({ http });
http.enqueue({ status: 429, headers: { "retry-after": "2" } });
http.enqueue({ url: "https://api.example.org/items", body: [{ id: 1 }] });
```

Each response answers one request, the first in line that matches its `url` and
`method`. `wait: promise` holds it back, `cors: false` fails as a service without
CORS does, and a `location` header is followed as in a browser. After
`setOnline(false)` requests fail with `offline`.

`respond(matcher, response)` answers every matching request that has no queued
response: an address, a `RegExp` or a test of the recorded call, and a response
or a function of the request. The newest route wins:

```js
http.respond(/\/items$/, { status: 429, headers: { "retry-after": "30" } });
```

`handle(callback)` answers the rest, for example
`http.handle((request) => fetch(request))` for a server of your own. `calls`
lists every request with its headers, body and signal; keep real
tokens out of tests. The kit runs as the web client, so `net.mode` is `browser`.
`net.connect` uses Node's own WebSocket: start a server on this machine for it.

When a plugin asks for a permission, the answer is no until
`editor.permissions.answer(true)`. A promise instead keeps the question open
until it settles. `asked` lists the questions, and
`set("storage", false)` changes one as the user can in Settings. With several
plugins, name the one that you mean: `set("storage", false, id)`; without an ID
it changes the first that runs. After a no,
`net` never asks again. Each call of `permissions.request` does, as if the user
had just clicked, because Node has no clicks.

## Leaks

`expectNoLeaks` repeats an action and fails if the plugin keeps more each time.
The message names the kinds, such as `event:docs.change +10`. Open and close the
view inside the action:

```js
await expectNoLeaks(editor, async () => {
  const { open } = /** @type {{ open(): { ready: Promise<void>, dispose(): void } }} */ (editor.exports);
  const view = open();
  await view.ready;
  view.dispose();
});
```

Tasks that are still queued, running or stalled count too, as `task:<name>`. The
helper waits while tasks keep ending, and gives up when none has ended for 2
seconds.

It sees what the plugin registered through its context, not DOM listeners or
timers of its own, or a `tasks.exclusive` call that never ends. Register
listeners and timers with `ctx.onDispose(cleanup, "timer")` and dispose the
returned object to include them.

## Deterministic AI

`setReadable(false)` makes the real host refuse the test document, as the server
does after a role change: `ctx.docs.canRead` is false, reads fail with
`permission_denied`, scans report `denied` and handles become read-only. Set it
back to `true` to restore access. This models an explicit read
permission decision, independently of write permission and network connectivity;
it is not a substitute for testing server-side ACL propagation.

### Tool and proposal fixtures

Pass `ai: createAI()` to `createWorkspace` to model a signed-in AI account, even
when testing only tools. A workspace without that fixture retains the signed-out
local profile; the real host correctly refuses AI tool invocation there. Install
a release whose manifest explicitly requests `ai.tools`, plus `workspace.write`
for proposed edits. Its normal `activate` callback registers tools through
`context.ai.registerTool`; no mock registry replaces that code.

```js
const tool = editor.tools.list().find(item => item.kind === "propose-edit");
assert(tool);
const result = await editor.tools.invoke(tool, { replacement: "Updated" });
const { proposalId } = /** @type {{ proposalId: string }} */ (result);
const review = editor.tools.review(proposalId);
assert.equal(review?.state()?.status, "reviewing");
assert.equal((await review?.approve())?.status, "applied");
editor.undo();
editor.redo();
```

This sketch assumes a tool accepting `replacement`; see
`test/integration/kit-tools.mjs` for complete registered test releases.

`list({ withoutNote: true })` and the same option of `invoke` act as the page of
the chat, which has no note beside it. `invoke` calls `onDisplay` with what the
tool wants to show. `ai.drafts` holds what `ctx.ai.openChat` put into the message
box, and `ai.setChat(false)` tests an app without a chat.

`invoke` also accepts `signal` and `requestId` options. Schema validation, namespaces,
duplicate detection, cancellation and ownership use the checked-out host.
`proposal(id)` reads real proposal state. `review(id)` opens a deterministic test
review, whose detached `preview` cannot alter the prepared plan; `approve()` or
`reject()` invokes the real confirmation/rejection flow. Terminal decisions are
single-use. These approval methods exist only on the **test driver**, never on a
plugin's production `PluginContext`.

`reviews()` lists the open reviews, also those that a plugin asked for with
`ctx.ai.review`. `undo()` of an approved review is the Undo button of the dialog.

`tools.cancel()` represents Stop: running calls end, and what they proposed before
can still be reviewed. `tools.invalidate()`
simulates a change of the editor, such as a scroll, which voids a call that is
preparing an edit. Finished proposals stay, as long as what they change is the same.
`invalidate("document")`, `invalidate("selection")` and `invalidate("session")`
also void the read tools whose `dependsOn` names it, or all of them. Actual document edits,
`setWritable(false)`, `setReadable(false)`, peer sync, disposal, installs, rollback
and restarts also invalidate work through their real host boundaries. Setting a
profile offline cancels its tool work and prevents new simulated invocations.
`editor.undo()` / `redo()` are the store's own, with host transaction origins.

The kit does not emulate browser `isTrusted` events, mobile focus, a realtime
transport or provider calls. Use the browser profiles and live-service tests for
those.

In this repository, `npm run test:kit` runs the integrated suite against a
checkout. `npm run test:kit:packed` packs the API and the test kit, with the host
of the checkout bundled in, installs them into an independent author folder and
runs the README example and the tool and HTTP cases without a checkout. A release
packs the kit the same way: `node tools/extensions/bundle-test-host.mjs
<kit>/dist` in the fork, then `npm pack`. `npm run test:kit:breaks` breaks
`editor.ui` in about a hundred places and names those that no test notices.

Create an isolated `createAI()` fixture and pass it as `ai` to `createWorkspace`.
Declare `ai.generate` in the test plugin and install it normally. The real host
performs permission checks, bounds, cancellation and stream collection. Only the
provider is substituted. AI-enabled labs use a synthetic signed-in account.

```js
import { createAI, createWorkspace } from "@hashieh-ext/test-kit";
const ai = createAI();
const lab = await createWorkspace({ ai });
ai.enqueue({ chunks: ["Draft ", "answer"] });
```

Each `enqueue` supplies one stream or one step of `ctx.ai.chat`. For chat, first
call `ai.setAvailability({ available: true, chat: true })`: the default is an older
server without it. `toolCalls`, `object` and `usage` are what the model returned.
The real host checks them, so input that does not fit the schema tests
`invalid_output`:

```js
ai.enqueue({ toolCalls: [{ id: "c1", name: "notes.find", input: { word: "plan" } }] });
ai.enqueue({ chunks: ["It is on Friday."] });
```

`setQuota` and `setSearchHits` supply `ai.quota()` and `search.semantic()`. For
`rate_limited`, `retryAfterMs` sets the waiting time.

Use `outcome: "interrupted"` for unexplained
EOF, an AI error code for classified failure, `events` for malformed protocol
events, or `wait: promise` to hold a request while testing Stop or disposal. The
wait is abortable. A piece can wait on its own, to act in the middle of a stream:
`chunks: ["Draft ", { text: "answer", wait: promise }]`. `setAvailability({available: false, reason: "quota"})` tests
availability failures. `setOnline(false)` makes the host's own session check fail,
so generation, availability and tool calls report `offline`. It also fires
`ai.onDidChangeAvailability`, as `setAvailability` does if AI starts or stops to work. A restart while
offline still starts from the cache, as desktop and Android do; a web client
needs its session to start plugins. `ai.calls`
contains detached input/scope snapshots and request signals for test assertions;
it is test-only and may contain the synthetic source text. No network AI calls
occur. Pending fixtures are not a substitute for real provider/server round trips.
## Testing app change reviews

A test editor can supply `reviewChange` to answer changes that normally require
a trusted click in the app. A synthetic DOM event cannot approve a protected
dialog. The optional callback receives a detached copy of the proposed change,
including its kind, package, workspace and any account identity. Only an explicit
`true` accepts. Reject unknown kinds and check the exact proposal you expect.
The kit still enforces the active account, grants, expiry and target versions.
Omit the callback to use the normal app review behavior.

```ts
import type { TestWorkspace } from "@hashieh-ext/test-kit";

async function reviewPersonalViews(lab: TestWorkspace) {
  return lab.editor("Personal", {
    reviewChange(proposal) {
      return (
        proposal.plugin.id === "org.example.outline" &&
        proposal.kind === "record-view" &&
        typeof proposal.after === "object" &&
        proposal.after !== null &&
        "visibility" in proposal.after &&
        proposal.after.visibility === "private"
      );
    },
  });
}
```

This hook is local to the test editor and survives an editor restart. Scoped
note selection, isolated commands and AI action reviews have their own test
controls.
