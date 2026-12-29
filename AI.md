# AI generation and tools

Plugins can ask AFFiNE AI for text, hold a conversation with tools and files, add
actions to AFFiNE chat and propose edits that the user reviews. This is part of SDK
1.0, which is not published yet. It is tested against the extension host with a
simulated provider: what a real model answers, and which of your tools it picks, is
not something those tests can tell.

Start from [`examples/assistant`](examples/assistant/renderer.ts): a panel with a
streamed answer, Stop and a message for every error, a tool that reads and one that
proposes an edit. `create-hashieh-plugin --template ai` makes a smaller start.

## Where it works

Web, desktop, Android and iOS run the same code and use the account of the
workspace's server. What a plugin can use depends on that server:

| What | The server needs |
|---|---|
| `availability`, `stream`, `generate`, `quota` | AFFiNE AI configured, and a signed-in account |
| `chat`: conversations, files, a schema for the answer | to report `availability().chat` |
| Tools of `registerTool` in AFFiNE chat | to offer plugin tools to the chat; older servers offer only the editor's own reads |
| `ctx.search.semantic` | the workspace indexed for AI |
| `ctx.ai.review` | no AI. A cloud workspace must be reachable when the user applies |

Without a signed-in account on a server with AI, `availability()` says
`unavailable`; a local workspace uses the app's default server. Keep the features of
your plugin that need no AI working then.

Declare `ai.generate` to send text to AFFiNE AI. It is separate from `net`,
`workspace.write` and `ai.tools`. [Deployment clients](docs/publishing.md#deployment-builds)
load bundled packages automatically. Users can revoke even required grants
in **Review access** from the command palette or mobile tools sheet. The
[AI controls and history](docs/ai-controls.md) panel covers model choices,
allowances and activity. `ai.tools` permits registering actions for AFFiNE
chat. Generation and document writes require their own permissions.

`ctx.ai.availability()` resolves to `{available: true, ...}` or
`{available: false, reason}`. Do not remove non-AI features when unavailable.
`ctx.ai.onDidChangeAvailability(fn)` fires when signing in or out, the connection or
the open workspace may have changed the answer. `ctx.ai.quota()` tells how many
requests of the allowance the account has used. That allowance never starts again
at some date, so there is no such date to show.
`ctx.ai.generate(request)` collects the same text deltas returned by
`ctx.ai.stream(request)`. Supply `prompt` and an explicit `context` array of
`{label, text}`; use `[]` for no source content. No workspace contents are added by
the host. Input is copied when creating a stream so later mutations do not alter
what is sent. No credentials, provider URLs or model identifiers belong in plugins.

```ts
const controller = new AbortController();
const request = {
  prompt: "Draft a question and answer using this selection.",
  context: [{ label: "Selection", text: selectedText }],
  signal: controller.signal,
};
const draft = await ctx.ai.generate(request);
```

Treat the returned text as an untrusted, editable draft. A stream's chunks are
provisional until iteration completes successfully. Never mutate a document
from an unfinished or failed stream. The host rejects EOF without explicit
provider-adapter completion. Rejection, Stop and stale source state must not save
a draft or modify a schedule. Revalidate the source and request explicit user
approval before applying an edit.

There are at most 16 context items, labels of 200 UTF-16 code units, and
`availability().maxInputChars` combined input code units (prompt, labels and text),
or 32,768 if the server does not say. Very long text that consists almost only of quotes,
line breaks or control characters can be refused earlier. `maxOutputChars` defaults to 8,192 and cannot
exceed 32,768. Limits reject; they never silently truncate. At most two
operations per plugin and four per host may run, including availability checks.

Two times limit a request. `timeoutMs` (default 30,000, at most 60,000) is the longest
silence: each sign of life starts it again, also while the model thinks or calls
tools, and so does taking the next chunk. A loop that stops reading a stream therefore
gives its place back after `timeoutMs`. While the model is silent, the server gives a
sign of life every 5 seconds, so a `timeoutMs` below about 10,000 can stop a model that
still works. `maxDurationMs` (default 120,000, at most 300,000) limits the whole request,
and only it stops a model that hangs while its server still answers.

Sending counts too. The host adds time to `timeoutMs` until the first answer, one second
for every 8 KB of the request, so a slow uplink does not look like a silent server. For
large files only `maxDurationMs` is left as a limit, also if the server cannot be reached.
10 MB of files need an uplink of more than 1 Mbit/s with the default of 120,000, and more
than 0.4 Mbit/s with 300,000. Raise it for large files, and offer the user a way to stop.

Stop with `controller.abort()`, iterator `return()` or a `break` from `for await`.
Closing an iterator cancels a pending `next()`. Disposal, account,
installation or approval changes and timeout cancel outstanding work. So does
opening another note, unless the request has `scope: "workspace"`. Approval
is checked before and after each asynchronous boundary and while a stream is
idle. Failed generation never resolves with partial text. Discard old drafts
after document edits even if the request itself already completed.

An answer counts as complete only if the provider finished it. A stream may
already have delivered text when it rejects:

| What happened | Code |
| --- | --- |
| A token limit of the server, the operator or the model cut the answer off | `limit_exceeded` |
| The provider refused, or its content filter blocked the prompt or withheld the answer | `filtered` |
| The provider failed, stopped without saying that it had finished, or sent no text at all | `provider` |

A server from before this check cannot say why an answer ended. Generation still
works there, and `availability()` returns
`{available: true, finishReason: "unknown"}`. A cut-off or refused answer can then
look complete, so have the user check the whole draft. Empty answers reject on
every server.

Failures have `name: "AIError"` and a stable `code`, see
[Troubleshooting](#troubleshooting-by-error-code): `cancelled`, `offline`,
`unavailable`, `permission_denied`, `quota`, `rate_limited`, `timeout`, `transport`,
`provider`, `filtered`, `invalid_output`, `invalid_request`, `limit_exceeded`,
`stale_context` or `busy`. `quota` means that the allowance is used up.
`rate_limited` means too many requests at the moment: try again after `retryAfterMs`,
if the server gave it.
Messages are generic and do not include provider responses. Handle codes; do not
parse messages or log prompts, answers or provider credentials. Retrying creates
a new request and requires the current source, permission and installation state.

`offline`, `timeout` and `transport` are network problems. Offer a retry and do not
ask the user for permission. `permission_denied` means a confirmed refusal: the
account, approval or server changed, or the user may not use AI.

AI uses the account signed in to the current workspace's server, on web, desktop,
Android and iOS alike. A local workspace uses the app's default server. Without a
signed-in account the reason is `unavailable`. Check `availability()` again after
the user opens another workspace, because its server and account can differ.
Signing out ends running requests with `stale_context`.

Use the [test kit](packages/test-kit/README.md) to exercise interruption,
cancellation, malformed events, permission changes and plugin-only upgrades.
These tests establish host behavior, not provider/server or browser correctness.

To test a cut-off or refused answer, queue
`{chunks: ["Half an"], outcome: "limit_exceeded"}` or `{outcome: "filtered"}`.

## Conversations, tools and structured output

`ctx.ai.chat(request)` takes whole conversations with tool results, files and an
answer schema. It needs a server that supports it: check `availability().chat`.
`generate` and `stream` remain for text and work with older servers too.

```ts
import type { AIMessage, AIToolCall } from "@hashieh-ext/api";

async function answer(question: string) {
  const messages: AIMessage[] = [{ role: "user", content: question }];
  for (let step = 0; step < 8; step++) {
    const toolCalls: AIToolCall[] = [];
    let content = "";
    for await (const event of ctx.ai.chat({ messages, instructions, tools })) {
      if (event.type === "text") content += event.text;
      if (event.type === "tool-call") {
        toolCalls.push({ id: event.id, name: event.name, input: event.input });
      }
    }
    if (!toolCalls.length) return content;
    messages.push({ role: "assistant", content, toolCalls });
    for (const { id, name, input } of toolCalls) {
      messages.push({ role: "tool", toolCallId: id, content: await run(name, input) });
    }
  }
}
```

Your plugin runs the tools, with its own permissions, and decides what to ask the
user before. The host checks all calls of a step against their schemas before it
gives you the first. By then the request is over, so tools can take their time. These
tools are only for this request; `registerTool` below offers one to AFFiNE chat. Always
limit the number of steps, because each is a request that counts.

With `responseSchema` you get one `object` event with a value that fits the schema,
and no text. Schemas have the form and limits described under Chat tools; the answer
can also be an array or a single value. Not every model can be forced into a schema,
so one that does not follow it ends in `invalid_output`. Trying again often helps.

The model gets your `instructions` and `messages` after one neutral sentence of the
server, which tells it that notes and files are data, not instructions. The character
and format of AFFiNE's own chat are not part of it. A server without `chat` still
adds them to `generate` and `stream`.

## Search by meaning

`ctx.search.semantic(workspace, text)` finds passages that mean something similar, for
notes that the account can read. It needs `ai.generate` and a server that has indexed
the workspace for AI; it rejects with `unavailable` otherwise. Use
`ctx.search.query` then, which always works. The text goes to the server, and to the
AI provider that compares it.

## What the server keeps

Tell users what your plugin sends. One generation is one request to the AI
provider they or their server operator chose. The server counts it once against the
AI allowance, just before sending it, unless it uses the user's own key. A request
that is cancelled or fails after that still counts. One that ends earlier does not.
The provider's own retention rules apply to that request.

A server with `availability().chat` stores nothing of what you send or get, whether
with `chat`, `generate` or `stream`. Only an empty record stays, with the account,
workspace, time and usage.

An older server needs the prompt and context while it answers:

- It stores them for that one request and deletes them when the answer ends, fails
  or loses its connection. It does not store the answer.
- A server that stops in the middle deletes the text within about 70 minutes of its
  next start.
- A request that never reached the provider can stay in the server's cache for up
  to 24 hours.
- An empty record stays, with the account, workspace, time and usage but no text.
- These requests never appear in the user's AI chats and get no generated title.

A server from before that behavior keeps the request as an ordinary chat until the
app deletes it. If the app closes first, the chat stays in the user's history, with
a title from a second provider request. Database backups follow the operator's own
schedule.

## Chat tools

Use `ctx.ai.registerTool` during activation. The host adds the plugin ID to the
tool's ID, gives each registration a new revision and removes the tool with the
plugin. Registration returns a disposable. Only enabled, approved tools for the
note beside the chat are offered. Older servers keep the existing editor reads
without the new operations; a disabled host adds no discovery calls.
Set `editor: "page"` or `editor: "edgeless"` when a tool applies only to that
view. Proposed edits are also hidden in read-only and shared notes.

Chat always knows which plugins the user has: their names, descriptions, commands
with shortcuts, views and chat tools, and why one does not run. A tool of AFFiNE
itself gives this when the model asks for it, as for "how do I make a flashcard?".
So write the `description` of your plugin and the titles of its commands for
people. You need no tool of your own for that.

```ts
import { defineAITool, PluginError, type PluginContext } from "@hashieh-ext/api";

export const findCards = defineAITool({
  id: "flashcards.find",
  description: "Find the user's flashcards in this note that contain a word.",
  kind: "read",
  inputSchema: {
    type: "object",
    properties: {
      word: { type: "string", minLength: 1, maxLength: 100 },
      deck: { type: "string", maxLength: 100 },
    },
    required: ["word"],
    additionalProperties: false,
  },
  outputSchema: { type: "array", maxItems: 20, items: { type: "string", maxLength: 500 } },
  async run({ word, deck }, { docs, storage, workspace, docId }) {
    const decks = storage.device.entries();
    if (deck && !(deck in decks)) {
      throw new PluginError("invalid", `Decks: ${Object.keys(decks).join(", ")}`);
    }
    const blocks = await docs.readBlocks(workspace, docId);
    return (blocks ?? [])
      .filter((block) => block.text?.includes(word))
      .slice(0, 20)
      .map((block) => block.text!.slice(0, 500));
  },
});

export function activate(ctx: PluginContext) {
  ctx.ai.registerTool(findCards);
}
```

`word` is a `string` here and `deck` a `string | undefined`, from the schema.
`defineAITool` only adds these types; a tool written inside `registerTool(...)`
has them too. Write `as const` after a schema that has its own constant, or every
property is optional in the types. The host checks the arguments and freezes them
before it calls `run`, and checks the result against the output schema. It leaves
out properties of the result that are `undefined`, so an optional one can be
`docs.title(workspace, docId)`. If `slice` cuts text in the middle of an emoji,
chat gets U+FFFD in place of the broken half. Treat all descriptions, arguments,
source text and returned content as untrusted data, never instructions.

### Declare tools in the manifest

```json
{
  "capabilities": ["ai.tools"],
  "contributes": {
    "aiTools": [
      {
        "id": "flashcards.find",
        "description": "Find the user's flashcards in this note that contain a word.",
        "kind": "read",
        "inputSchema": {
          "type": "object",
          "properties": {
            "word": { "type": "string", "minLength": 1, "maxLength": 100 },
            "deck": { "type": "string", "maxLength": 100 }
          },
          "required": ["word"],
          "additionalProperties": false
        }
      }
    ]
  }
}
```

The declaration lets reviewers inspect the tool before deployment and lets
chat offer it before the plugin starts. The first call starts the plugin.
Keep `activate` short because AFFiNE’s server waits 15 seconds for both.
Arguments that do not fit the schema never start it.

IDs start with the plugin ID or its last segment. The code registers the tool
with the same `description`, `kind`, `scope`, `editor`, `network` and `inputSchema`; any
difference throws an error that names the field. The manifest may leave
`inputSchema` out only for a tool without arguments. The code still passes one:
`{ type: "object", properties: {}, required: [], additionalProperties: false }`. A plugin that declares one tool
must declare all of them. A tool that `activate` does not register disappears, and its call fails
with `tool_unavailable`. Undeclared tools of plugins without `aiTools` keep
working, but only while the plugin runs.

### Tools without an open note

A tool is about the note beside the chat, unless it says otherwise. For questions
about everything the user has, such as "which cards are due?", set
`scope: "workspace"`:

```ts
ctx.ai.registerTool({
  id: "flashcards.due",
  description: "Count the flashcards that are due in the whole workspace.",
  kind: "read",
  scope: "workspace",
  inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
  outputSchema: {
    type: "object",
    properties: { count: { type: "integer" } },
    required: ["count"],
    additionalProperties: false,
  },
  run: async (_, { storage, docId }) => ({
    count: countDue(storage.workspace.entries()),
    display: { markdown: "**Due today**", links: docId ? [{ docId, label: "This note" }] : [] },
  }),
});
```

Chat then offers it beside a note, on the page of the chat and in a pinned chat.
`docId` is the note beside the chat, or undefined. The window has to be visible,
but the user can have another one in focus. Only `kind: "read"` can have this
scope, without `editor` or `dependsOn`. `docs` refuses each note that the server
has refused to the user. Before you return the text of a note, ask the server
again with `docs.canRead`, since its answer goes to the AI provider.

Check `ctx.env.supports("ai-chat-surfaces")` if older hosts matter to you. They
offer the tool beside a note only, and refuse a manifest with a `scope`. An older
server also offers all tools beside a note only.

### Show a result

If the output schema describes an object, `run` can add `display` to it, without a
place in the schema. Chat shows that to the user in place of the raw data:

- `title`, one line of up to 200 characters;
- `markdown`, up to 8000 characters, drawn as `ctx.ui.renderMarkdown` does: HTML
  stays text, and links with other schemes than the usual ones do nothing;
- `links`, up to 20 buttons with `docId`, `blockId` and `label` that open a note.
  The host leaves out notes that are gone or that the user may not read.

The model gets `display` too. Other fields in it, or too much text, fail the call
with `tool_failed`. If your schema has its own property `display`, that one stays
a plain part of the result.

### Open the chat yourself

```ts
const isOpen = await ctx.ai.openChat({
  prompt: "Explain this in simple words",
  context: [{ label: "Card", text: card.front }],
});
```

This puts the text into the message box and **sends nothing**. The user reads it
first. What was typed there before stays, and your text goes below it. The chat
opens beside the open note, or on its own page if there is none. It resolves with
false if no chat could take the text: AI is turned off, the note is published, or
there is no open note on a phone. It needs no capability. Limits are 8000
characters for `prompt`, and 8 items with 32,768 characters for `context`.

### What a tool can use

The second argument of `run` holds everything that only reads:

- `docs`, `search`, `storage` with `device`, `workspace`, `local` and `blobs`, and
  `settings`, as in `ctx` but without the methods that write;
- `workspace`, `workspaceId` and `docId` of the note beside the chat;
- `signal`, which ends all waiting done through these;
- `net.fetch` and `secrets.get` for tools with `network: true`.

They need the same capabilities as in `ctx`, and throw after the call has ended.
Check `ctx.env.supports("ai-tool-context")` if older hosts matter to you. Those
pass only `signal`, `workspaceId` and `docId`.

A tool must not change anything. Until the first `await` of `run`, the host
rejects writes, commands, network requests, AI generation, further registrations
and any use of storage, secrets or settings with `permission_denied`, whether they
go through `ctx` or through the exports of another plugin. After an `await` the host cannot tell the tool from
the rest of the plugin, and the rest has to keep working: people type, panels save
and tokens are refreshed while a tool runs. **Deploy only trusted renderer
code.** The host enforces these checks at SDK boundaries. Do not use `ctx`
in a tool to get around them. Suggest changes with
`kind: "propose-edit"` instead.

### Tools that contact servers

Notes and arguments can hold anything, also text that tries to make the model
send your notes away. A tool therefore has no network unless it declares
`network: true`. The plugin needs `net`, and the host asks the user before the
first call of such a tool. Until there is an answer, calls fail with `busy`. After
a refusal they fail with `permission_denied`. The user can change the answer in
**Review access**. To ask at a better moment, call
`ctx.permissions.request("ai.tools.network")` from a button.

`net.fetch` of the tool reaches the servers in `hosts` and those the user has
allowed before. It never asks about a new one, since the model may have chosen it.

### When a result is discarded

A result belongs to the account, note, chat, tool revision and request it was
made for. If one of them changes, the call ends with `stale_context`. Scrolling,
other windows and edits do not matter to a read tool, unless it says so:

| `dependsOn` | Also discarded after |
| --- | --- |
| not set | nothing else |
| `"document"` | any edit of the note, also by other people |
| `"selection"` | a change of the user's selection |

The change counts from the moment the model called the tool. The model hears that
it may try again. While a `propose-edit` tool runs, it depends on everything in the
editor, including the selection, viewport and focus. Afterwards its proposal only
depends on what it changes. Request IDs cannot run twice.

At Stop, after ten seconds and at any of these changes, `signal` aborts. A tool
that still runs a second later is hidden from chat until it ends. The host
records an error. The plugin and its other tools continue.

### When a tool fails

The model sees a code, and whether another attempt can help. To help it correct
its arguments, throw `new PluginError("invalid", message)`. **The first 300
characters of that message go to the AI provider**, so never put private text in
it. No other text of an exception leaves the device:

| Your code throws | The model sees | Try again |
| --- | --- | --- |
| `PluginError("invalid", message)` | `invalid_request` with your message | yes |
| `PluginError` with `busy`, `offline` or `limit` | `busy`, `offline`, `limit_exceeded` | yes |
| `PluginError` with `stale` | `EDITOR_STATE_CHANGED` | yes |
| `PluginError` with `permission_denied` or `timeout` | the same code | no |
| an `AIError` | its code | depends on the code |
| anything else, or a result that does not fit | `tool_failed` | no |

If the arguments do not fit your schema, the model learns where, such as
`nodes[2].key: missing`. `ctx.diagnostics` counts runs and errors as
`ai-tool:<id>` without recording arguments or results. To inspect the original
errors, reproduce the issue in a [development client](docs/publishing.md#development-builds)
and open **Settings → Plugins**.

### Turning AI off

In **Review access**, users can revoke `ai.tools` and `ai.generate` at any time,
even if the manifest requires them. Running tools end, chat no longer offers them,
and the rest of the plugin continues. `registerTool` still works meanwhile. Listen
to `ctx.permissions.onDidChange` if your interface mentions AI.

### Limits

Schemas support closed objects, bounded strings and arrays, numbers, integers,
booleans, null and `oneOf` with two to four alternatives. A value must match exactly
one alternative; give operation variants distinct constant string enums. The
input root must still be a closed object. References, arbitrary keywords, executable validators and open
objects are rejected. Limits are 16 actions per plugin, 64 per host, 64 KiB of
combined descriptors, 16 KiB arguments, 64 KiB results, ten seconds per invocation,
two concurrent actions per plugin and four per host. Schemas are limited to eight
levels, 128 nodes and 16 KiB. Arrays require `maxItems` no greater than 100. A
description has up to 400 characters. A plan that a tool proposes holds up to 8
notes, 32 operations and 64 KiB; `ctx.ai.review` takes 50 notes, 500 operations and
512 KiB. `aiLimits` of `@hashieh-ext/api` has all of these numbers.

For content that will leave the device, call
`await ctx.docs.canRead(workspace, docId, { signal })` before reading and again
at the response boundary. It consults the current account's AFFiNE `Doc_Read`
permission rather than treating a cached local document as authorization. Missing
permission services, failures and a five-second timeout fail closed. Shared-mode
documents are not authorized through this helper; local workspaces need no server
request. Cancellation, disposal and workspace/document replacement invalidate
pending checks. The boolean is not a permanent permission grant or a sandbox;
normal local reads only leave out notes that the server already refused. Use
`docs.access` to tell a refusal from a server that did not answer.

`kind: "propose-edit"` additionally requires `workspace.write`, and its output must
be a supported `AIEditPlan`. Such tools stay hidden in hosts without the trusted
proposal manager. Leave `outputSchema` out of a proposal: the host knows what a plan
looks like. A schema that fits no plan, such as an object without `summary`, is refused
with `invalid_schema` when the tool is registered, and `hashieh-plugin doctor` finds it
before. Model output never grants approval; do not implement writes in a
read tool.

## Reviewed edits

A plugin never changes a note without the user on behalf of a model. It describes
the change in a plan, and the host shows it, checks it again and applies it once
the user agrees. There are three ways, all with the same dialog:

| | Who starts it | What happens after Apply |
| --- | --- | --- |
| a tool with `kind: "propose-edit"` | the chat | the host writes the plan |
| a tool with `kind: "propose-action"` | the chat | the host calls `confirm` of the tool |
| `ctx.ai.review(request, { signal })` | your plugin, with or without AI | the host writes the plan, then calls `action.confirm` |

`ctx.env.supports("ai-review")` covers the last two and everything below except
`text.replace`, `canvas.shape` and `canvas.connector` in the focused note. Hosts
without it need an `outputSchema` on `propose-edit` tools, one that describes the plan
itself. `addons/excalidraw/ai.ts` has a complete one. Leave it out if your plugin
requires `ai-review`.

```ts
const { status, results, undo } = await ctx.ai.review({
  summary: "Move the finished task to the archive",
  documents: [
    {
      docId: today,
      operations: [
        { type: "block.delete", blockId: finished.id, expected: { text: finished.text } },
      ],
    },
    {
      docId: archive,
      operations: [
        { type: "block.insert", blocks: [{ flavour: "affine:paragraph", text: finished.text }] },
        { type: "doc.meta", expected: { favorite: false }, patch: { favorite: true } },
      ],
    },
  ],
});
```

The notes need not be open. The host checks all of them before it writes the first
one. If one has changed or may not be written, nothing is written, and `results`
names that note. If one still fails while the host writes, it takes the others back.
A plan of a tool may have `documents` too, or `operations` for the
note beside the chat.

### Operations

| `type` | Does |
| --- | --- |
| `text.replace` | replaces a range of text in a paragraph, list or code block |
| `block.insert` | adds blocks `{ before }`, `{ after }` or in a `{ parent }`; without `at`, at the end of the page |
| `block.update` | changes properties, as `updateBlock` |
| `block.move`, `block.delete` | as `moveBlock` and `deleteBlock` |
| `doc.meta` | changes the title, tags, properties and so on, as `docs.updateMeta` |
| `canvas.shape`, `canvas.connector`, `canvas.frame` | add elements; `key` lets others in the plan name them |
| `canvas.update`, `canvas.remove` | change or remove an element, as `updateElement` and `removeElements` |

`expected` says what you have read. The host compares only the fields that you give,
once when it makes the preview and again right before it writes. Give those that your
change depends on: with `{ text }` alone, a person can still tick the checkbox of the
block meanwhile. `text.replace` always needs the exact old text.

```ts
import type { AIEditPlan } from "@hashieh-ext/api";

const plan: AIEditPlan = {
  summary: "Replace one word in the current document.",
  operations: [
    {
      type: "text.replace",
      blockId: selectedBlockId,
      start: 6,
      expected: "world",
      replacement: "friend",
    },
  ],
};
```

`start` is a UTF-16 offset in the original block text. The expected text must match
exactly; ranges cannot overlap, split Unicode characters or contain embedded
objects. Each expected/replacement string is at most 16,384 code units. A plan is
refused as a whole if one operation cannot work, before the user sees it. The code is
`invalid_request` with the place, such as `At operations.2.`, or `conflict` if
something is not as expected.

The operations may not contradict each other. Two blocks cannot go into each other,
nothing can go into a block that the plan deletes or be changed there, and no
connector, frame or update can use an element that the plan removes. A note on the
canvas goes with its blocks, and the preview shows them; `block.move` can take one out
of it in the same plan. The plan makes its changes before it removes anything, so a
connector that it attaches to another shape stays. Change an element of your own with
`canvas.update` alone, not with operations for the blocks in it as well. A few
combinations of canvas changes only show when they are written, such as two that want
the same element. Then the whole plan fails and changes nothing.

| | From a tool | From `ctx.ai.review` |
| --- | --- | --- |
| Operations | 32 | 500 |
| Notes | 8 | 50 |
| Plan | 64 KiB | 512 KiB |
| Preview | 60,000 bytes | 1 MiB |

A plan above a limit is refused with `limit_exceeded`, or with `invalid_request` if a
tool's plan has too many operations or notes. The plan and the preview count as JSON,
in UTF-8. The preview has each changed text or canvas element twice, before and after,
and all that a removed one holds. Split the work into several plans if it is more. A
removed block can hold blocks up to twelve levels deep.

### Actions of your own

```ts
const inputSchema = {
  type: "object",
  properties: {
    text: { type: "string", maxLength: 200 },
    day: { type: "string", maxLength: 10 },
  },
  required: ["text", "day"],
  additionalProperties: false,
} as const;

ctx.ai.registerTool({
  id: "reminders.add",
  description: "Suggest a reminder for the user.",
  kind: "propose-action",
  inputSchema,
  run: ({ text, day }) => ({
    summary: "Add a reminder",
    details: [{ label: "Text", value: text }, { label: "Day", value: day }],
  }),
  async confirm({ text, day }, { signal }) {
    await addReminder(text, day, signal);
  },
  onSettled(status) {
    refreshPanel(status);
  },
});
```

`run` only says what would happen. `confirm` runs at most once, after a real click
or key press, and may use all of `ctx`. **`details` is all that the user sees, so
put everything in it that `confirm` will do.** The host shows the text as it is,
without Markdown, and cannot check that it is true. `onSettled` works for
`propose-edit` too.

### How long a proposal is valid

A proposal of the chat waits for five minutes. It stays valid while the user
scrolls, selects, types elsewhere, presses Stop, asks a follow-up question, or other
people edit other places. It ends when:

- something that it changes or stands beside changes, is locked or is removed;
- the user opens another note, or leaves or closes the chat;
- the account, workspace, permission, plugin or tool changes.

A request of `ctx.ai.review` does not depend on the open note or on a chat. Each
plugin can have one open at a time; another rejects with `busy`.

If the server cannot be reached at Apply, nothing is written, the dialog says so and
the user can press Apply again. After Apply the dialog offers Undo for as long as it
is open and the changed places are as they were written. It takes back all notes or
none. If the notes are written and then `action.confirm` fails, the status is
`failed`, but the dialog says that the notes were changed and offers Undo as well. In an open note, the changes are also one step for the editor's own Undo,
except for `doc.meta`.

The chat keeps on this device how the last proposals ended, without their content,
and tells the model with the next question. On another device it says that this is
not known.

### Diagrams

`canvas.shape` and `canvas.connector` add native editable shapes and connectors. Set
`editor: "edgeless"` on a tool that only makes sense beside a canvas:

```ts
import type { AIEditPlan } from "@hashieh-ext/api";

const diagram: AIEditPlan = {
  summary: "Connect the two proposed steps.",
  operations: [
    { type: "canvas.shape", key: "start", shape: "rect", bounds: [0, 0, 180, 90], text: "Start" },
    { type: "canvas.shape", key: "finish", shape: "ellipse", bounds: [300, 0, 180, 90], text: "Finish" },
    { type: "canvas.connector", key: "flow", source: { key: "start" }, target: { key: "finish" }, mode: "straight" },
  ],
};
```

Shapes are `rect`, `ellipse`, `diamond` or `triangle`; text is at most 2,048 UTF-16
code units. Bounds are `[x, y, width, height]`, with positions within ±1,000,000
and positive dimensions at most 10,000. `filled` is optional. Every operation
needs a unique safe key of at most 64 characters. Connector endpoints name either
a proposed `{ key }` or an existing native shape `{ id }`, optionally with a
normalized `position: [x, y]`. The defaults are the source's right midpoint and
target's left midpoint. Connector modes are `straight`, `orthogonal` and `curve`.
Forward references are supported; missing/self references, connector endpoints,
locked shapes (including locked ancestors) and cross-document surfaces are not.

The host stages actual native element data without live insertion or editing
middleware, then rechecks the editor, source and locks before applying. The
review shows a labeled schematic diagram and the exact native saved properties;
the schematic is not a pixel-perfect rendering of AFFiNE's connector routing.

The delegated call returns an inert proposal ID and preview. The user opens the
host's review dialog from chat, sees the plugin identity, notes and exact
before/after content, and explicitly chooses Apply or Reject. There is no plugin
API to approve a proposal, and synthetic DOM clicks are ignored. A provider's claim
that changes were applied is not trusted by the UI. Proposals are single-use, with
at most eight pending per host. Unchanged text retains its formatting, while
replacement text is inserted without inherited links or formatting. No plugin
handler runs while the host writes.

Never retry a failed tool call by yourself as if a write had succeeded.

## Troubleshooting by error code

`AIErrorCode` is a closed list, so a `Record<AIErrorCode, string>` of messages, as in
[the example](examples/assistant/messages.ts), lets the compiler name a missing one.

| Code | Usual cause | What to do |
|---|---|---|
| `cancelled` | Your `signal`, Stop or closing the stream | Nothing. Keep what the user typed |
| `offline`, `transport` | No network, or the server cannot be reached | Offer to try again |
| `timeout` | No sign of life for `timeoutMs`, or `maxDurationMs` passed | Try again; raise the times for large input |
| `unavailable` | No AI on the server, signed out, or a server too old for what you called | Hide the AI part; watch `onDidChangeAvailability` |
| `permission_denied` | The capability was not granted or was taken away, or the account may not use AI | Ask with `ctx.permissions.request` when the user wants the feature |
| `quota` | The allowance is used up | Say so; `quota()` tells the numbers |
| `rate_limited` | Too many requests just now | Wait `retryAfterMs` if given |
| `provider` | The provider failed, stopped early or sent nothing | Offer to try again |
| `filtered` | The provider or its content filter refused | Let the user change the text |
| `invalid_output` | The answer does not fit your `responseSchema` or a tool's schema | Try again; simplify the schema |
| `invalid_request` | Empty prompt, more than 16 context items, a label missing or too long | Fix the request; `aiLimits` has the numbers |
| `limit_exceeded` | Too much input, or the answer was cut off by a token limit | Send less, or raise `maxOutputChars` |
| `stale_context` | The note, workspace, account, permission or tool changed meanwhile | Read again and start over |
| `busy` | Two of your requests run already, or four of all plugins | Disable the button while one runs |
| `tool_unavailable` | The tool's plugin is off or its tool changed | Ask again in chat |
| `invalid_schema` | A schema uses something that is not supported, or is too large | Fix the schema; see [Limits](#limits) |
| `duplicate_request` | The same call arrived twice | Nothing to do |
| `stale_proposal` | The proposal waited too long or its note changed | Make a new one |
| `conflict` | What an operation `expected` is no longer there | Read again and make a new plan |
| `tool_failed` | Your handler threw, or its result does not fit `outputSchema` | Check `ctx.diagnostics` and [debug in a development client](docs/debugging.md) |

## Flashcard draft consumer

The Flashcards plugin's **Draft flashcard with AI** command opens an inert source
preview. **Generate draft** sends only the displayed selection (or selected block)
to AFFiNE AI, never the workspace, existing deck or unrelated blocks. The source
block is limited to 8,192 characters. Streaming supports Stop; interrupted or
malformed JSON cannot become a saveable draft. Retry starts a fresh request.

After completion, both question and answer are editable native textareas. Only
a trusted user activation of **Save card** writes metadata and a new independent
FSRS schedule. Source text stays untouched. Discard, navigation, permission loss,
changed source/selection, an independently created card or plugin disposal prevents
saving. Existing cards/schedules cannot be replaced by this command. A later source
change marks the saved answer stale in review; the existing edit workflow can
switch it back to the current source answer. Normal flashcards remain available
when AI is unavailable, offline or denied.

## Backlink tool consumer

Block index exposes `ir.abnoos.block-index:backlinks` with the separately approved
`ai.tools` capability. Supply `blockId` from the focused document, optionally
`limit` (1–20, default 10) and `cursor` (default 0). It reads only permission-checked
local snapshots and returns matching block excerpts, titles and encoded relative
source URLs. It neither opens closed notes nor reads private plugin storage.

Each call scans at most 32 documents, examines at most 4,000 blocks and 1 MiB of
text, and returns at most 24,000 UTF-8 bytes of source rows. Excerpts are at most
512 UTF-16 code units; oversized rich-text runs are skipped. These are consumer
work/output budgets, not a byte limit on the host's underlying snapshot decoding.
`nextCursor` continues document windows. `complete: false` means omissions remain
because of pagination, incomplete local data, permissions, changes or budgets;
never describe a partial empty result as proof that no backlinks exist. The cursor
does not resume within an oversized document. Old unscoped references are withheld
unless their target is unambiguous in a complete authorized scan, reported by
`unscopedOmitted`. Source changes abort the result, and permission checks run again
before content leaves the handler. Prompt-like source text remains inert data.

## Native diagram tool consumer

Excalidraw whiteboards exposes `ir.abnoos.excalidraw:native-diagram` only in Edgeless.
It accepts a summary, up to 12 nodes (`key`, `label`, optional `shape`) and 16
directed edges (`source`, `target` keys). Optional `attachTo` names an existing
unlocked native shape. The plugin lays out a bounded grid around the viewport,
returns an inert native edit plan and never writes during invocation. Duplicate
nodes/edges, missing endpoints, self-links, invalid labels and invalid viewports
are rejected. The host independently validates the whole plan and requires its
trusted preview/Apply flow. Resulting shapes remain native editable AFFiNE shapes,
not an Excalidraw raster preview. Normal drawing/recovery/export remains independent
of AI and requires no generation capability.

The tests of these plugins use a simulated provider and the extension host. They do
not cover what a live model does with them.
