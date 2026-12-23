# AI generation and tools (SDK 1.0 candidate)

This candidate adds generation, a lazy AFFiNE provider adapter, a bounded tool
registry, delegated chat transport and deterministic test support. Real provider
qualification, mobile chat, consumers and native-canvas reviewed writes remain
release gates. Text-edit proposals have a trusted review flow, but the complete
combined integration is not release-qualified.
Availability returns `unavailable` for
servers without the generation protocol or contexts without configured AI.
Do not advertise this candidate as a qualified end-to-end Copilot integration.

Declare `ai.generate` to send text to AFFiNE AI. It is separate from `net`,
`workspace.write` and `ai.tools`. Installation and updates show the permission and
require approval of the exact package revision. `ai.tools` permits registering
actions for AFFiNE chat; it does not grant generation or document writes.

`ctx.ai.availability()` resolves to `{available: true}` or
`{available: false, reason}`. Do not remove non-AI features when unavailable.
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

There are at most 16 context items, labels of 200 UTF-16 code units, and 32,768
combined input code units (prompt, labels and text). `maxOutputChars` defaults to
8,192 and cannot exceed 32,768. `timeoutMs` defaults to 30,000 and must be an integer
from 1 through 60,000. Limits reject; they never silently truncate. At most two
operations per plugin and four per host may run, including availability checks.

Stop with `controller.abort()`, iterator `return()` or a `break` from `for await`.
Closing an iterator cancels a pending `next()`. Disposal, navigation, account,
installation or approval changes and timeout cancel outstanding work. Approval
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

Failures have `name: "AIError"` and a stable `code`: `cancelled`, `offline`,
`unavailable`, `permission_denied`, `quota`, `timeout`, `transport`, `provider`,
`filtered`, `invalid_request`, `limit_exceeded`, `stale_context` or `busy`.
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

## What the server keeps

Tell users what your plugin sends. One generation is one request to the AI
provider they or their server operator chose. The server counts it once against the
AI allowance, just before sending it, unless it uses the user's own key. A request
that is cancelled or fails after that still counts. One that ends earlier does not.
The provider's own retention rules apply to that request.

The AFFiNE server needs the prompt and context while it answers:

- It stores them for that one request and deletes them when the answer ends, fails
  or loses its connection. It does not store the answer.
- A server that stops in the middle deletes the text within about 70 minutes of its
  next start.
- A request that never reached the provider can stay in the server's cache for up
  to 24 hours.
- An empty record stays, with the account, workspace, time and usage but no text.
- These requests never appear in the user's AI chats and get no generated title.

A server from before this behavior keeps the request as an ordinary chat until the
app deletes it. If the app closes first, the chat stays in the user's history, with
a title from a second provider request. Database backups follow the operator's own
schedule.

## Chat tools

Use `ctx.ai.registerTool` during activation. The host namespaces the ID with the
plugin ID, issues a new revision for each registration and disposes it with the
plugin. Registration returns a disposable. Only enabled, approved tools for the
focused document are advertised. Older servers retain existing editor reads
without advertising the new operations; a disabled host adds no discovery calls.
Set `editor: "page"` or `editor: "edgeless"` when an action applies only to that
view. The host checks this at discovery, invocation and asynchronous boundaries.
Proposed edits are also hidden in read-only and shared-document contexts.

```ts
ctx.ai.registerTool({
  id: "selection-summary",
  description: "Return a bounded summary of the current selection.",
  kind: "read",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
  outputSchema: { type: "string", maxLength: 2000 },
  async run(_input, { signal, workspaceId, docId }) {
    return await summarizeSelection({ signal, workspaceId, docId });
  },
});
```

`summarizeSelection` represents the plugin's own bounded read implementation;
this example is not an automatic AI generation call. Inputs are detached, schema
validated and frozen. Check `signal`, read only authorized source content and
return plain JSON matching the output schema. Treat all descriptions, arguments,
source text and returned content as untrusted data, never instructions.

Schemas support closed objects, bounded strings and arrays, numbers, integers,
booleans, null and `oneOf` with two to four alternatives. A value must match exactly
one alternative; give operation variants distinct constant string enums. The
input root must still be a closed object. References, arbitrary keywords, executable validators and open
objects are rejected. Limits are 16 actions per plugin, 64 per host, 64 KiB of
combined descriptors, 16 KiB arguments, 64 KiB results, ten seconds per invocation,
two concurrent actions per plugin and four per host. Schemas are limited to eight
levels, 128 nodes and 16 KiB. Arrays require `maxItems` no greater than 100.

Invocation binds the account, workspace, document, session, editor state, owner
revision and request identity. Updates, revocation, navigation and stale selection
invalidate work. Duplicate request IDs cannot execute twice. Results arriving
after cancellation or context changes are discarded.

While a tool is running, its host API denies document writes, private storage,
settings, command dispatch, dependency service calls, further tool registration
and recursive AI generation. Writes to pinned secrets take effect after the tool;
see [credentials](docs/credentials.md). A handler that ignores cancellation is retired
after a short grace period. These are controls on the AI API, not a sandbox:
installed plugins remain trusted renderer code. Do not retain privileged data or
schedule background work to bypass these controls.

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

`kind: "propose-edit"` additionally requires `workspace.write`. Its output must
match both the tool's declared output schema and a supported `AIEditPlan`. Such
tools stay hidden in hosts without the trusted proposal manager. Model output
never grants approval; do not implement writes in a read tool.

## Reviewed edits

The text operation replaces bounded plain-text ranges in paragraph, list
and code blocks of the focused document:

```ts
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
objects. A plan contains 1–32 operations, each expected/replacement string is at
most 16,384 code units, and the complete untruncated before/after preview must fit
within 60,000 UTF-8 bytes. Multi-document writes are not supported.

In Edgeless, `canvas.shape` and `canvas.connector` add native editable shapes and
connectors. Use `editor: "edgeless"` on diagram tools:

```ts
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
middleware, then rechecks the editor, source and locks before applying. Mixed
text/canvas batches share the same 32-operation and preview-byte limits. The
review shows a labeled schematic diagram and the exact native saved properties;
the schematic is not a pixel-perfect rendering of AFFiNE's connector routing.

The delegated call returns an inert proposal ID and preview. The user opens the
host's review dialog from chat, sees the plugin identity, document and exact
before/after content, and explicitly chooses Apply or Reject. There is no plugin
API to approve a proposal. Synthetic DOM approval clicks are ignored. Closing the
dialog, Stop, failed response delivery, navigation, permission loss, changed input
context or a changed plugin revision prevents application. A provider's claim
that changes were applied is not trusted by the UI.

Proposals expire after five minutes, are single-use, and have a limit of eight
pending per host. Immediately before applying, the host rechecks the account,
session, document, editor/selection, installation, tool revision and live write
permission. All operations are validated before one synchronous transaction;
one Undo reverts the entire batch. Unchanged text retains its formatting, while
replacement text is inserted without inherited links or formatting. No plugin
handler runs during confirmation or mutation. Completed proposals release their
editor/document callbacks and retain only bounded status metadata.

Actual complete AFFiNE-editor/browser qualification, mobile chat, the diagram
consumer and live provider round trips are still required before release. Native
model/browser fixtures do not substitute for those release requirements.

Additional error codes are `tool_unavailable`, `invalid_schema`,
`duplicate_request`, `stale_proposal`, `conflict` and `tool_failed`. Tool failures
must not be retried automatically as if a write had succeeded.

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

The consumer unit/real-host tests and native-model browser fixtures do not certify
live model discovery, server ACL propagation, complete AFFiNE rendering, Android
or plugin-only marketplace updates; those release gates remain required.
