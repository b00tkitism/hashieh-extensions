# Durable pending requests and explicit review

## Status

The storage, owner binding, workspace-wide request capture and explicit chat
review/send UI are implemented on both original and upgraded source bases.
Successfully persisted requests no longer depend on composer readiness or
automatic sending. This is not complete admission-failure recovery: a request
that cannot be persisted still depends on the temporary request channel and can
expire. Failed-admission retry/export and uncertain-delivery reconciliation remain
release-blocking work.

No provider request, production change, DNS/SSL change or Cortex operation is
part of this work. The existing paid-test reservation remains unchanged.

## Implemented contract

- `AIPendingStorage` uses a separate IndexedDB database and does not migrate or
  overwrite the existing draft database. Owners include server ID, endpoint,
  account (including signed out), workspace and document.
- Requests retain exact text, quote, Markdown, selection snapshots, HTML,
  document/attachment references and image bytes. Attachment references are not
  a backup of arbitrary attached-file bytes.
- Enqueue uses a stable request ID and original creation timestamp. Existing
  IDs are idempotent; conflicting active payloads fail rather than overwrite.
- Per-owner limits are 16 active requests and 64 MiB total serialized payload;
  each request permits at most 64 images and 32 MiB of image bytes.
- A revision-checked claim atomically marks a request uncertain with a unique
  attempt token. Only that token/revision may acknowledge or release an unsent
  attempt. Reloading does not automatically replay uncertain requests.
- Acknowledgment/discard removes the payload but retains a bounded receipt.
  Receipt compaction advances a durable timestamp floor, rejecting older unknown
  requests instead of permitting delayed replay. Existing older pending work
  remains available. A legitimate newly received request below that floor is
  refused, not silently consumed; the UI still needs to explain this case.
- Change notifications contain no request content. Writers notify other views
  even without local subscribers; notification failures cannot turn a committed
  write into an apparent storage failure. Reentrant unsubscription/disposal stops
  later callbacks; repeated facade teardown is idempotent.
- `AIDraft.pending` is an immutable-owner inbox facade. Account transitions abort
  pending reads/writes and remove watchers. No extra account subscription is
  created for each draft handle. UI operations must additionally bind the active
  host, document, runtime and session before dispatch.
- `AIChatSendOptions.contextMode = 'isolated'` excludes the unrelated composer
  text, files, scope/focus selections and current editor lease. It retains explicit
  source readiness checks and does not clear unrelated composer state on success,
  failure or retry. This is an internal send option, not a new SDK contract.

## Admission and review integration

- Request creation assigns an immutable ID/timestamp, retained through preview
  transfer/adoption. The workspace provider captures each send event even before
  the chat input mounts; the input consumes it only after persistence succeeds.
- Rapid deliveries are stored separately instead of replacing the current typed
  draft or selected composer sources. The composer no longer adopts context from
  external send events. Ordinary open/prefill behavior remains separate.
- A global preparation limit bounds concurrent capture across provider changes.
  Once explicit payload capture succeeds, persistence can finish for its original
  workspace during a provider handoff. Account invalidation still aborts it.
- The chat inbox offers explicit, inert source review, reviewed send, reviewed
  discard and recovery-file export. Images are decoded as images; HTML and
  snapshots remain text. The dialog keeps its action row outside the scrollable
  content, with labeled controls and 44px minimum action targets.
- Send claims the exact reviewed revision, uses isolated context, and acknowledges
  only the message-persistence callback. A never-accepted attempt is released;
  an accepted attempt without acknowledgment stays uncertain and does not retry
  automatically. The normal composer completion handler is not called.

## UI evidence

- `pending-ui-tests-02.log`: 167 tests across request identity, composer lifecycle,
  input lifecycle and the new UI pass. Older auto-send expectations were replaced
  with retained-request/explicit-review assertions, not removed without coverage.
- `pending-provider-handoff-repro-01.log` reproduces captured-request loss during
  a same-account provider change. The fix and shared preparation-limit regression
  pass in `pending-ui-tests-03.log` (13 UI tests).
- `pending-ui-lint-04.log` passes strict changed-file lint; the core and generated
  i18n typechecks pass in the recorded UI typecheck logs.
- `pending-ui-full-01.log` and `upgraded-pending-ui-full-01.log` each pass
  **938 tests / 45 files**. `pending-ui-core-types-05.log` and
  `upgraded-pending-ui-core-types-02.log` pass source typechecks.
  `pending-ui-host-tests-01.log` passes **267 host tests** and
  `pending-ui-harness-tests-02.log` passes **42 harness tests**.
- Browser run 01 reaches actual review, cancellation, approved send and persisted
  removal but fails a strict harness assertion that omitted the protocol's
  `name: undefined` field. The failure is preserved. Its screenshot also exposed
  action-row overlap on narrow screens, subsequently fixed in product layout.
- Run 02 passes Chromium but fails WebKit image decoding because that engine
  routes local blob-image loads through Playwright. A real decode control and
  three routing tests isolate the harness issue. `draft-fixture-routing.mjs`
  permits only same-origin blob-image resources and the exact fixture document;
  unrelated external traffic remains blocked.
- `pending-review-browser-03.log` passes Chromium 145.0.7632.6 and WebKit 26.0,
  with actual IndexedDB, real review/cancel/send controls, exact isolated payload,
  persisted removal, failure retention, unchanged unrelated draft and zero page
  errors. Both runs use synthetic chat transport, not real-server acknowledgments
  or paid provider requests. The fixture bundle SHA-256 is
  `050c38c21b9272f906582a8b6cb90daa11cbf5340bc60c01a548b299bfeb65b5`.

## Foundation evidence (before UI integration)

- `pending-storage-tests-01.log`: 41 storage tests pass. The initial type/style
  checks exposed issues subsequently fixed; their failed logs are preserved.
- `pending-foundation-tests-01.log`: 277 tests across five files pass, including
  storage, owner-bound drafts, input integration scaffolding, hooks and runtime.
- `pending-foundation-core-types-01.log`: full core source typecheck passes.
- `pending-foundation-lint-03.log`: strict changed-file lint passes. Formatting
  uses the repository's existing formatter.
- A further review reproduces three notification/teardown failures in
  `pending-notification-repro-01.log`. The fixes pass all 95 storage/draft tests
  in `pending-notification-tests-02.log`.
- Final `pending-foundation-full-02.log` and
  `upgraded-pending-foundation-full-02.log` each pass **923 tests / 44 files**.
  The original `pending-foundation-core-types-03.log` and upgraded
  `upgraded-pending-foundation-core-types-02.log` pass full core source typechecks.
  These suites cover AI, mobile back coordination and native file helpers, not
  every test in the monorepo. The earlier full-01 runs predate the final fixes.
- `pending-foundation-host-tests-01.log` passes 267 host tests;
  `pending-foundation-sdk-tests-01.log` passes 162 SDK tests; SDK typechecks pass
  in `pending-foundation-sdk-types-01.log`. The 39 existing harness unit tests
  pass in `pending-foundation-harness-tests-01.log`.
- `pending-inbox-browser-02.log`: Chromium 145.0.7632.6 and WebKit 26.0 both pass
  actual same-origin IndexedDB persistence, exact image/text restoration after
  reload, cross-tab notification, single-winner claim, retained uncertainty,
  account isolation, acknowledgment/replay rejection and unchanged typed draft.
  Existing draft-conflict/recovery checks also pass; both engines report zero
  page errors. Browsers are closed by the runner.
- Browser fixture bundle SHA-256:
  `e542cb69aaa737876105b902c287fcbc1d90752dbb6c613902b4c4c92e79c6ac`.

The original-base browser fixture loads actual source classes under a synthetic
routed origin. Those foundation runs do not prove a review UI or chat dispatch.
The newer review fixture uses the actual input/runtime with synthetic transport;
it is not real-server acknowledgment, native-app or live-provider acceptance.

## Required next integration

1. Retain failed admissions for explicit retry/export rather than relying on the
   channel's 30-second lifetime. Cover unavailable storage/provider binding, full
   inbox, compacted-history refusals and interrupted source extraction. Current
   failures are reported without changing the source document, but a notification
   alone is not durable recovery of the original request.
2. Add explicit uncertain-delivery reconciliation and server-side request
   idempotency. The current uncertain UI retains/export data and refuses automatic
   replay, but does not yet safely resolve or retry an unknown server outcome.
3. Finish complete-context recovery, owner transfer/eviction and reviewed source
   availability/permission checks. Attachment references are not backups of file
   bytes, and source review does not itself establish current access.
4. Cover rapid deliveries, busy/unconfigured runtime, reload, cancellation,
   account/document/session change, two tabs, missing sources and review races
   through actual chat UI tests on both source bases and supported clients.
5. Continue the complete handoff: full recovery, all AI consumers/failures,
   SDK/upgrade/CI, final clients, accessibility, performance and release/rollback
   acceptance. This foundation is not a substitute for any of those gates.

## Durable source

`source-20261222T173535Z.tar.gz` contains all 40 unpublished product files over
fork checkpoint `3dd98c05dc1f04969d5330abf16ddc108459f173`, including the preceding
generation-limit/availability fixes. Its SHA-256 is
`ecad24d4375d15b975eaeb05dbd9e54c5026dfbde247e7e0e820ca6868705a62`.
The matching JSON and per-file SHA-256 manifest identify the source exactly.
The later publication request appends commits to the existing candidate branches;
this snapshot identifies the pre-publication product bytes, not documentation or
the later SDK pin. No deployment or rebuilt release client includes this UI yet.
