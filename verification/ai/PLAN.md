# SDK 1.0 AI integration and release qualification

## Latest state — pending-review UI and append-only publication

The root `HANDOFF.md` Start Here section and `PENDING-INBOX.md` supersede the
historical entries below. Workspace-wide capture, stable IDs, review/send UI and
isolated dispatch are now implemented on both bases. Final suites pass 938 tests
in 45 files on each base; 267 host and 42 harness tests pass. Chromium and WebKit
pass the actual review UI with synthetic transport. The earlier real DeepSeek
chat-to-Blockindex round trip also passed; these are different evidence scopes.

Failed-admission recovery, uncertain-delivery reconciliation, complete context
recovery and every final release gate remain open. No new renderer includes this
UI yet. Current source snapshot: `source-20261222T173535Z.tar.gz` (40 product
files), SHA-256 `ecad24d4375d15b975eaeb05dbd9e54c5026dfbde247e7e0e820ca6868705a62`.
The user requests pushing both existing branches and explicitly waives commit
count. Append commits without rewriting history. The old upgrade helper/workflow
assumes three commits/`HEAD~3`; adapting it is now an explicit outstanding gate.
No Cortex, production, DNS/SSL, signing or paid-provider changes accompany this
publication. More DeepSeek use is permitted if needed, but a new total ceiling
has not been specified and the historical ledger must not be reset.

## Historical state — pending-request foundation

Use the latest sections of `../../HANDOFF.md` and `PENDING-INBOX.md` before the
historical checkpoints below. The community build input and real browser
chat-to-plugin round trip are resolved; positive Flashcards generation remains
unqualified. Pending-request storage, owner binding and isolated runtime sending
now exist on both bases, but the chat input has not been wired to the inbox and
the data-loss issue remains open. Browser persistence checks are not live-model
or pending-review UI acceptance. All original release gates remain required.

## Requested push and handoff checkpoint

**Latest continuation:** the user-supplied community input compiles successfully.
Candidate addon `c2ec8b0d...` validates the community baseline and enables BYOK;
normal HTTP and actual browser settings agree. No grants or signature changes.
See the latest `HANDOFF.md` section, `community-native-*` evidence and
`GENERATION-LIMITS.md`. Generation-limit source changes have 14 passing runtime
tests, clean server source types and repository formatting; native config
projection rebuild `w6yIK4xF` / PID613707 is active on builder149. Browser live04
passes actual UI key entry, DeepSeek chat/tool probes, encrypted save and consented
real-plugin installation after three pre-provider locator failures. Its fixtures
are cleaned up. Ledger: 155 reserved cents / 31 requests. Full AI/plugin E2E and all
remaining release gates are still open. Older missing-input statements below are
historical, not the current blocker.

The user requests publication and handoff, not deployment or release acceptance.
Use existing local candidate branches `ext-sdk-ai-candidate` and `sdk-ai-candidate`,
both verified absent from their remotes before publication. Keep the already
published `ext-sdk-ai` / `sdk-ai` branches unchanged. Publish the SDK first, pin
its exact revision in fork CI, then assemble the fork's existing unpublished branch
into three stages without rewriting any published history. `assemble-checkpoint.py`
is now pinned to the prior AI checkpoint `c876798d...`, not the older native-save
base; do not rerun it after the candidate branch has been published.

All interrupted native checks are terminal. The current native baseline guard
rejects original/upgraded candidate addons with expected exit 1 and accepts the
official addon with exit 0. `build-native.sh` and `native-prompts.mjs` now enforce
the guard; 21 combined guard/input/preflight/session-header tests pass. Missing
community input fails locally before SSH/upload. No rebuild with official input,
live AI/plugin completion or pending-message inbox implementation occurred.

The runtime source remains source-134532 until assembly, with 867 targeted tests
on both bases; checkpoint changes add only the published handoff and updated SDK
pin beyond those tested runtime bytes. Follow the Start Here section of the root
`HANDOFF.md`, not older status claims below. Full release scope remains open.

Resumed 22 December 2026 from `HANDOFF.md`. The previous paused turn left
verified native-save work and intentionally stopped runners; it was progress,
not evidence of an active test process. No test runners were live at resumption.

Source worktrees: `/dev/shm/ba-ai/{affine,extensions}`, branches
`ext-sdk-ai-candidate` and `sdk-ai-candidate`, created after explicit user approval
on 22 December 2026 without changing any source files or published branch heads.
The user previously requested a push on 22 December 2026. Published
checkpoint heads are fork **`c876798d237996cc684e1793fcab291252f21fdc`** and SDK
**`fa1b52f34519468bdba0e503cbda85ff417181f0`**. The fork remains exactly three
linear commits above upstream `168c75c38729bb73abfbfbdeee5a1148ff34b978`.
The original development bases were fork `3d08d8979e757d16efcda5d306ecfa9f23e86032`
and SDK `b2fe3a42bcc8fb194be3d9c26f410364ec57ca88`. Comparison worktrees and
V11 production deployment remain unchanged; the subsequently authorized QA
account is recorded below. See the latest checkpoint before relying on
historical dirty-source archives or earlier client identities.

The current source is archived in `source-20261222T134532Z.tar.gz`, SHA-256
`117bea26b6ce347e478503953f54b777d8c885f58f5ef6ff216dcd1089e555a3`. There are
71 dirty fork files / one SDK declaration. The restored-source send checkpoint
below supersedes earlier current-source claims. Final same-source original/latest
suites each pass **867 tests / 42 files** and core types; those runners are terminal.
All 65 dirty frontend paths pass strict style checks with normal generated-file
exclusions. Mobile **aiwork044** builds and combined browser run 01 passes
Chromium/WebKit with zero page errors. All four current three-stage previews pass.
Production browser run 12 is a terminal failure; origin authentication succeeds
while public connection establishment times out. Candidate web now rebuilds as
aiwork044; Android/Electron remain aiwork029. Production mobile still fails. DeepSeek direct API and
both native BYOK draft-probe matrices pass under the authorized $5 budget. Stored
profiles also survive the observed original-to-upgraded database/process upgrade,
with live native probes after restart. The shared reservation is now $1.45;
signed-in streaming/plugin integration remains unqualified. No commit, push,
deployment or release acceptance.

## Actual BYOK authorization diagnosis — 22 December 2026

Latest follow-up: downloaded the matching official `2026.12.21-canary.906` server
image, pinned digest `716d687546aad0e7da352375ec5267f821e12100d6bcf2bc8b4bd434c9579886`.
Read-only, network-disabled inspection of its normal native exports proves a valid
community baseline with BYOK true, ten seats and 100 GiB. Only the commercial
`AFFINE_PRO_PUBLIC_KEY` is exported; the needed community key is not exposed.
`official-native-public-api-02.log` is terminal success; the earlier package-import
path failure is retained. No protected key extraction, substitution into the fork,
production change or provider call. The user's requested community-key copy and
rebuild are not complete. See the official-artifact section in `BYOK-DIAGNOSIS.md`.

Two standalone build-guard helpers and tests were added before that steering
request: `native-baseline.mjs` checks ordinary runtime baseline validity/rights/
quotas, and `native-build-inputs.mjs` privately stages supplied public build inputs
with bounded/owned-file validation and redacted errors. Fourteen unit tests pass.
They are not integrated into the build/prompt harness yet. Actual-addon qualification
and build wiring remain next; do not claim that existing build scripts now enforce
the new guard. No candidate product-source edits or new native build occurred.

The user explicitly requests actual browser AI/plugin execution and investigation
of configuration versus entitlement versus implementation defects. Do not modify
DNS, SSL, production infrastructure, license verification or trusted keys. Do not
recommend a purchase without establishing its actual requirement. Provider-only
tests are not accepted as end-to-end proof.

`BYOK-DIAGNOSIS.md` records the confirmed root cause: our native artifacts lack the
official community verification build input. The original builder reports
`BUNDLED_COMMUNITY_PRESENT = false`; both actual addons return `invalid_public_key`
for the default baseline, zero quotas and BYOK false. Upstream's unchanged default
community license declares `copilotByok: true`, commercial false, ten seats and
100 GiB. This supersedes earlier paid-license interpretations of the generic gate.

Upstream's build workflow supplies `AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY` from its
`AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY_V2` secret and validates the native baseline
only in the upstream repository. Our native build harness neither supplied that
input nor rejected the invalid baseline before recording success. Five causal
source files match both pinned upstream revisions (`candidate-byok-source-cause-01.log`).
The policy fails closed as written; the generic upgrade message obscures this
build defect. No paid purchase has been established as the remedy.

`candidate-byok-http-05.log` passes normal all-in-one server startup, production/
self-hosted configuration, password sign-in, session identity and authenticated
GraphQL. The owned private workspace has no entitlement or admin grants. The actual
response reports enabled BYOK/OpenAI-compatible endpoints and both entitlement flags
false. It is not a mocked resolver or a direct native preflight. Existing provider
credentials are not read by this diagnostic and no provider calls occur.

Candidate web **aiwork044** builds from the unchanged source in
`build-web-byok-01.log`. `candidate-web-aiwork044.sha256` records all 1022 files,
manifest SHA-256 `fbf1c933c2d5c14f3b274888344ce553d87b9177d5ea6f22eccaaba954734361`.
The browser fixture transparently proxies real HTTP/WebSocket requests to the
isolated candidate backend and serves these actual assets, with loopback-only
listeners and no API/permission overrides. Browser run 06 is terminal successful
negative diagnosis: actual UI login/workspace creation/BYOK panel, then browser
GraphQL profile creation using the existing DeepSeek key. It returns `Forbidden` /
`ACTION_FORBIDDEN`, no profile, before provider use. Real quota is one member with
zero seats/storage. Plugin capability discovery is generation 1, not execution.
Zero page errors, no grants, unchanged budget and owned-resource cleanup pass.
The locked-panel screenshot was inspected. Full live model/plugin E2E remains open.

The first HTTP runs retain fixture assembly failures (missing asset manifests,
then GraphQL absent from the frontend-only role). Browser run 01 fails while
signing in with insufficient diagnostics. Run 02 signs in but the raw database-
seeded workspace remains in its syncing placeholder. Run 03 uses the ordinary
workspace creation UI so the client creates its initial document state normally.
Runs 03/04 encounter recurring zero-seat warnings; 05 loses the workspace menu
during initialization. Run 06 handles the normal Cancel action and a closed-menu
retry without forced clicks or quota changes. These failures are retained.

Next prerequisite: obtain upstream-supported official community verification
material for the native build, preserving the existing signed default license and
verification. Require valid baseline/BYOK/nonzero quotas, then complete ordinary
browser key entry/probe/save, streamed chat and consented model-requested plugin
execution with its actual side effect/result. The missing public build input is
not the user's DeepSeek key or a replacement signing key. No published distribution
route was found in the inspected sources. Do not mark the negative diagnostic or
the earlier isolated native probes as completed end-to-end acceptance.

Production run 12 has finished: public HTTPS stalls before TCP connect while the
same QA session succeeds over the origin's loopback listener inside verified SSH.
`production-unchanged-deployment-03.log` confirms unchanged deployment/configuration,
no restarts and no OOM. The user supplied ArvanCloud → 185.155.8.118/NPM →
172.20.1.120:6806 as the routing topology. Do not change any of those systems for
the current AI investigation. Five production-probe safety tests also pass.

## Restored-source send qualification — 22 December 2026

The parent selection context is now authoritative for selected document/blob
references, snapshots, combined Markdown and HTML. The composer projects chips
from captured parent context rather than copying selected references into manual
runtime selections. Selected/manual occurrences have distinct keys; a matching
manual source is retained independently. Explicit source-bearing events clear
omitted selection metadata before applying the new context. Restore/import does
not automatically synchronize referenced documents, fetch blobs or generate.

`AIChatInput` captures selected IDs and source content before asynchronous work.
`AIChatRuntime` deduplicates selected documents against manual document selectors,
includes blob references in attachments, and runs its normal selected-source
readiness path before message creation. Retries reuse captured references and
recheck readiness, rather than taking mutable later input arrays. Permission and
server policies are unchanged; synthetic readiness tests do not certify actual
backend access filtering or recovered blob availability.

Acknowledgment owns the five metadata fields individually in addition to quote,
Markdown and image occurrences. It removes only the original occurrences and
persists that removal. Explicit equal reselection survives an earlier send's
acknowledgment. A source-chip removal must belong to the exact rendered snapshot
and current parent capture; stale callbacks and owner changes cannot remove a
newer selection. Attachment references still contain IDs/names, not file bytes.

Evidence:
- `restored-source-red-01.log`: six failures reproduced before implementation.
- `restored-source-focused-01.log`: 252 focused tests / four files pass before the
  final owner-transition/retry cases and test-fixture draft-write cleanup.
- `restored-source-full-01.log` and `upstream-restored-source-01.log`: final 867
  tests / 42 files and core typecheck pass on original and materialized latest.
- `restored-source-style-03.log`: strict format/lint and diff checks pass across
  65 dirty frontend paths. Runs 01/02 retain the destructuring/style failures.
- `restored-source-provenance-01.log`: exact source archive; precisely 11 changed
  frontend-core paths since the recovery checkpoint; native/backend/SDK/i18n
  unchanged. Four restored-source-01 stage previews pass without new commits or
  active-index changes. Forward replay reproduces every latest stage tree.
- Latest materialized tree: `5cd83cf70d90c4e87e862726c46a46fea31465f5`.
- `build-mobile-42.log`: aiwork044 succeeds with existing asset-size warnings.
- `restored-source-mobile-01.log`: Chromium 145.0.7632.6 and WebKit 26.0 pass with
  zero page errors. Actual file-choice/review/import projects source chips without
  sending or synchronizing sources. Explicit Send includes captured snapshot,
  Markdown, HTML, document selector and blob attachment on the GraphQL wire.
  Acknowledgment clears the five fields in both parent state and actual IndexedDB.
  Existing stream, ownership, picker, selection-origin and recovery checks pass.
- Both restored-source-chip screenshots were inspected. Client rendering, events,
  request creation and IndexedDB are real. Source readiness is a synthetic callback;
  session/message/stream/search/native-picker responses remain synthetic.
- `restored-source-final-audit-01.log`: source, exact upgraded bytes, terminal
  suites, mobile file membership/hashes, harness hashes, credential absence/private
  modes and unchanged 145-cent / 29-request budget are independently rechecked.

Mobile manifest: `restored-source-mobile-aiwork044.sha256`, SHA-256
`1be80e81d09a02a27b86871818ea0874d2db44ac1ee94971503367b7f381dd74`.
Nine-file harness manifest: `restored-source-harness-01.sha256`, SHA-256
`4a2427f98f14f070137509dfa52cdd9eb3ea243c703d997901489b906a2fe23b`.

### Production timeout diagnosis in progress

`production-session-probe.mjs` adds bounded read-only comparisons of a fresh public
HTTPS connection and origin loopback over verified SSH. It sends only endpoint-
matching regular-QA session cookies through the existing trusted transports, never
command arguments or files. No redirect is followed; no certificate/host-key check
is disabled. Output is status, timing, expected-account equality and bounded error
categories, not headers or response bodies. Five offline cookie/header-safety tests
pass in `production-session-probe-unit-01.log`.

`production-session-baseline-01.log` observes both paths returning HTTP 200 for the
regular QA account (about 600 ms overall each). Direct origin TCP/443 is unavailable
in `production-transport-discovery-01.log`; no TLS policy was weakened. The origin
comparison instead uses its existing loopback HTTP listener inside verified SSH.
`production-browser-12.log` is currently running with both new probes alongside the
existing browser/API-context probes during a mobile failure. Its result and the
post-run deployment identity still need collection. Harness identity is recorded
in `production-session-harness-01.sha256`; do not edit it while the runner is live.

The temporary licensing-bypass request was declined; no authorization code changed.
The broader goal remains actionable. Next implement a separately retained external-
request inbox with explicit review/acknowledgment and no automatic replay across
owner changes or recovery. Existing busy/unavailable sends can still be consumed
without delivery; overwriting the unrelated visible draft is not an acceptable fix.
Full runtime selector/file recovery, response-loss idempotency, actual authorized
AI/plugin integration and all Handoff release requirements remain open.

## Selection-context recovery — 22 December 2026

The preceding turn inspected the custom-AI prerequisite and made no licensing or
product change. There is no licensed QA workspace available; signed authorization
remains unqualified, not bypassed. The full goal has other actionable work. This
turn implements the persistence prerequisite for pending external sends instead
of pretending those sends can safely overwrite an unrelated typed draft.

Draft state/global records now carry the five previously omitted selection fields:
`snapshot`, `combinedElementsMarkdown`, `html`, `docs` and `attachments`. Together
with the existing quote, Markdown and image fields this retains all eight fields
of the parent selection context. This does **not** yet persist every runtime chip,
scope/focus/tag/collection selection or an external-request inbox.

`ai-draft-context.ts` centralizes field names, typed copies and validation. Combined
draft/context text is bounded to 8 Mi characters; each reference list is bounded to
256 entries, identifiers to 4096 characters and attachment names to 1024 characters.
Malformed/null/sparse references fail closed. Strings, including HTML and serialized
snapshots, remain inert data; recovery does not evaluate them or resolve referenced
documents/blobs. Attachment references preserve IDs/names, **not file contents**.

Storage writes version 2 records while reading both versions 1 and 2. Version 3
records are rejected without downgrade or alteration. The IndexedDB database
version remains unchanged: the record discriminator lets older readers fail closed
instead of silently truncating the new metadata. Existing image cache keys/bytes
survive the observed version 1-to-2 metadata write. Every additional field participates
in the existing conflict detection and atomic draft/image transaction.

Inputs are copied before queued asynchronous work; coalesced readers receive their
own arrays and attachment objects. Recovery review snapshots are deeply frozen for
these fields. Export snapshots metadata before image reads. Applying an older
recovery explicitly clears previously selected metadata rather than retaining stale
references from the replaced draft. Existing account/cancellation guards still own
the whole transaction; strengthened tests include the new references during a slow
image preparation and an account change.

The parent content component saves/restores these fields, and current-draft export
captures them before awaiting confirmation. The native review dialog shows snapshots,
combined Markdown, HTML, document IDs and attachment references in labeled, readonly
textareas. English fallback strings and type declarations are included. Import still
requires explicit approval; no model call or automatic send is introduced.

Evidence:
- `complete-context-red-01.log`: 22 storage/portable-format failures reproduced.
- `complete-context-ui-red-01.log`: three additional save/restore/export/review
  failures reproduced. The later tests also cover legacy/future records, bounds,
  sparse arrays, immutable reads, cancellation and explicit empty context.
- `complete-context-storage-01.log`: 84 storage/recovery tests pass after the first
  fix; `complete-context-focused-01.log`: 165 tests across four files pass.
- `complete-context-full-01.log` and `complete-context-full-02.log`: 844 tests /
  42 files pass. `complete-context-types-01.log`: core types pass. These precede the
  final test-only cleanup/strengthening. `complete-context-full-03.log` and
  `upstream-complete-context-01.log` each pass all 844 tests and core types on the
  final source. Both runners are terminal successes.
- `complete-context-style-03.log`: all 63 dirty frontend files pass strict lint,
  format and diff checks. Runs 01/02 retain the test-only array-construction lint
  failures; the final version uses explicit lengths without dropping sparse tests.
- `complete-context-provenance-01.log`: exactly 13 frontend files differ from the
  navigation checkpoint; backend/native/shared picker/SDK are unchanged and the
  credential is absent from the source snapshot.
- `complete-context-final-provenance-01.log`: current archive exactly matches the
  worktrees. Only two spec files differ from the built/browser-tested source.
  All four `recovery-context-02` previews pass; forward replay reproduces every
  latest stage tree and the active index is unchanged. The two localization files
  are explicitly assigned to the core-seams overlay, not a fourth fork stage.
- Materialized latest tree: `ed8ec77489a9c05250fcd924beaa358df8bb662a`; its exact
  13-file delta and resulting bytes are checked before running the upgraded suite.
- `build-mobile-41.log`: aiwork043 succeeds with existing asset-size warnings.
  `complete-context-mobile-01.log`: Chromium 145.0.7632.6 and WebKit 26.0 both pass
  with zero page errors. The actual bundled dialog exposes all five fields as inert
  text; actual IndexedDB reads and exports retain them after reviewed import.
  Existing selection, source-picker, stream, ownership and recovery checks also pass.
- `complete-context-post-browser-01.log`: built source, all 1379 mobile files and
  all nine harness files remain unchanged after the browser runs. Both review
  screenshots were inspected; the mobile dialog scrolls with persistent actions.
- `complete-context-final-audit-01.log`: final source, latest materialization,
  mobile files, harness files, test/type exits, credential absence/private modes
  and unchanged budget are rechecked after all runners finish.

Mobile manifest: `complete-context-mobile-aiwork043.sha256`, SHA-256
`d9f61b87dafc381cfa192ff2c661acbff7955486cd27d35eed0e9906de6ef1f7`.
Harness manifest: `complete-context-harness-01.sha256`, SHA-256
`198cd1fc7ff708060acf90ba9b89f24d252507d5b90d31fbc08a31dd04821dbe`.
Browser session/stream/search/native-picker responses remain synthetic; client
rendering, events, image decoding and IndexedDB are real. This is not live-provider
or signed-in plugin-dispatch qualification.

Next: hydrate reviewed selection metadata into the runtime's chips/source selection
with permission-safe reference handling, and clear only acknowledged context. The
current `_getMatchedContexts` path still derives document/snapshot/HTML payloads
from runtime chips; storing metadata alone does not close that send-path gap.
Retain external sends separately from unrelated typed/context drafts, with explicit
review/acknowledgment and no automatic replay across owner changes or recovery.
Response-loss idempotency, every client build and all release gates remain open.

### Authorization and production evidence carried forward

`native-copilot-authorization-01.log` passes the normal isolated-runtime preflight:
BYOK configuration is enabled, the synthetic workspace belongs to the regular QA
user, both native entitlements are false and entitlement count is zero. No key is
read, no model is called and the budget is unchanged. This is not signed-in HTTP
authorization. Both owned containers are removed.

`production-browser-11.log` is a terminal failure. Dedicated-QA authentication and
discovery succeed first; plugin capabilities still return an HTML SPA fallback and
the chat route has no choices. Mobile later remains blank and session requests abort
after 15 seconds. Both additional ten-second probes fail: API-context request and
ordinary page fetch, with no controlling service worker. This does not isolate a
browser-fetch-only cause. `production-health-01.log` confirms unchanged deployment,
zero restarts/OOM and healthy supporting services. `production-db-health-01.log`
shows zero blocked sessions/deadlocks in a subsequent read-only metadata snapshot;
it does not rule out a transient lock during the failure. No production changes.

The DeepSeek ledger remains **145 reserved cents / 29 requests** of the $5 maximum,
not an invoice. No new model calls, grants, deployment, commit, push or Cortex work.

## Persisted provider upgrade — 22 December 2026

The preceding turn made verified progress through both live native probe matrices
and exact binary/source provenance. At resumption the source archive, budget and
absence of owned test containers/runners were rechecked. This checkpoint does not
change product source or narrow the remaining release objective.

`native-ai-fixture.mjs` centralizes the owned PostgreSQL lifecycle, optional Redis
service, schema migrations, private runtime configuration, addon verification,
provider definition and shared budget reservation. The original draft-probe script
now uses that helper. Container cleanup checks exact project/stage labels and also
covers a launch that fails after creating the container. Temporary datasource and
crypto configuration files are removed. Redis uses the cached immutable image
`sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe`, a random
loopback-only port, bounded resources and an ephemeral data directory.

`native-deepseek-upgrade.mjs` launches separate original and upgraded Node/native
processes around an actual in-place database migration. It uses normal **frontend**
runtime mode with Redis, ready embedding services and no background embedding
worker. The isolated workspace explicitly disables document embedding, so saving
the profiles does not trigger unbudgeted embedding calls. The only model requests
are the eight individually reserved, 1024-output-token native probes.

The original process creates a synthetic regular user, private owned workspace
and two persistent profiles through `createByokProfile`. It calls
`probeByokProfile` for chat in each dialect and saves only public profile metadata,
validation, IDs, credential-generation numbers and ciphertext fingerprints as its
private comparison record. The original process then exits. The parent applies
the one additional upstream migration to the same database and starts the newer
addon in a distinct process with the same test runtime configuration. The newer
process does **not** read or receive the provider key; native profile probes must
recover it from the stored profile through the normal implementation.

Evidence:
- `native-deepseek-upgrade-01.log`: retained startup failure before migrations or
  any model call. The original failure lacked sufficient stage diagnostics; its
  precise cause is not asserted. Redis readiness polling and sanitized diagnostic
  codes were added before retrying.
- `native-deepseek-upgrade-02.log`: original **126 migrations**, normal startup,
  two stored-profile chat probes, original process exit, **one additional upstream
  migration**, distinct upgraded process and six stored-profile probes all pass.
  The process IDs are 1864701 and 1864852. Both Chat Completions and Responses pass
  chat, tool calling and structured output after upgrade.
- Before any upgraded probe modifies validation timestamps, the public profile
  projections compare exactly against the pre-upgrade state. The stored profile
  IDs, generation 1 and credential-byte fingerprints also match. No key is supplied
  again, no key rotation is performed, and no existing production key is changed.
- `native-deepseek-fixture-refactor-original-01.log` and
  `native-deepseek-fixture-refactor-upstream-01.log` pass the refactored setup-only
  path with 126/127 migrations and actual native startup/migrations. These runs
  make **zero model requests** and do not increase the ledger.
- All owned PostgreSQL/Redis containers are removed. The preserved private fixture
  record confirms two profiles, generation 1, and removal of its datasource and
  runtime configuration files. Literal-key scans find no matches in the upgrade
  harness or logs. Provider-key and runtime-key environment variables are absent.

The ledger now contains **145 reserved cents / 29 requests**. It is the same ledger
used by all earlier tests; the amount is a conservative reservation, not the actual
invoice. The key remains mode 0600 outside Git. Do not reset or replace the ledger.

Current scripts:
- `native-ai-fixture.mjs`: SHA-256
  `513350dfb238242de24f0114271065858114ff60c0e48a14e259231bcb7c85e8`.
- `native-deepseek-upgrade.mjs`: SHA-256
  `d6c0572c848e6daf05043d24aa5e35f7c47b03390593878a9df4f3e87b5b05f9`.
- Refactored `native-deepseek.mjs`: SHA-256
  `6199622fdb89e17889b512f906f4ce3790471b3352692580d660ddd555ad1b71`.
- `deepseek-live.py` remains unchanged. The earlier native evidence manifest pins
  the pre-refactor harness; it is historical rather than the current script hash.

This proves only the observed original-to-current-upstream persistent-profile
upgrade. It does not prove signed-in HTTP authorization, entitlement parity,
streaming tool-loop execution, actual frontend plugin invocation, all workspace/
document migrations or future arbitrary upgrades. No entitlement was created or
granted and the development addons still lack approved commercial verification
inputs. Production, product source and all previous client qualification identities
remain unchanged. All runners are terminal; the full goal stays active.

## Native DeepSeek qualification — 22 December 2026

The preceding turn made verified source and live-provider progress, not a
no-progress status cycle. At resumption the current source archive was rechecked
against all 59 dirty fork files / one SDK declaration. No source/browser runners
remained live. No product source changed in this checkpoint.

`native-deepseek.mjs` invokes the actual `BackendRuntime.probeByokDraft` through the
pinned original or upgraded addon. It creates a private owned test directory and
a labeled disposable PostgreSQL container from the already-cached pgvector image
`sha256:e6d8e5e37ceb25639628e11ca011b90ff6f2b7beb9c2698b2575f3b0038a4c30`, bound
only to a random loopback port. It applies the checkout's actual Prisma migrations,
starts the self-hosted native runtime in script mode, applies native migrations and
checks database health and the configured public-only BYOK endpoint policy. Only
this isolated config enables the custom endpoint; production remains untouched.

Both dialects use `https://api.deepseek.com` and `deepseek-flash`, with explicit
text/tool/structured capability declarations. Native checks use their existing
1024-output-token limit and 15-second request timeout. Each individual probe
reserves five cents in the existing locked private ledger before dispatch. The
native adapter rejects redirects and has no request retry loop in this path. No
user documents, operational tools or unbounded model conversations are involved.

Evidence:
- `native-deepseek-01.log`: **126 Prisma migrations**, native startup/migrations,
  and all six live native checks pass: chat, tool calling and structured output in
  Chat Completions and Responses. The original history addon is used.
- `upstream-native-deepseek-01.log`: **127 Prisma migrations** and the same six
  live checks pass using the separate upgraded addon and schema checkout.
- `native-deepseek-provenance-01.log`: the two recorded remote builds are terminal
  successes and have the expected addon hashes. All **445 original / 448 upgraded**
  source entries exactly match their verified build archives and current checkout
  bytes, including build manifests and native dependencies. Neither addon is
  substituted for the other.
- Both harness logs confirm removal of their owned containers. An independent
  Docker label query finds no remaining test containers. Only `ownership.json`
  remains in each private fixture directory; generated database environment and
  crypto/configuration files are removed. A literal-key scan finds no match in
  the harness or either log.

Current harness SHA-256:
`5a282d4815ca40d882147fc45735a253211172fc7511803e68239551c6592bf3`.
The budget helper `deepseek-live.py` remains unchanged, SHA-256
`20899cc28dcbacd33bf4d0f155b7db89e156b0054035a9303cc3751d25a99f09`.
The ledger now records **105 reserved cents / 21 requests**, including all earlier
requests. Preserve it for future tests. This is not a provider invoice or an
account-wide spending limit.

Limits remain explicit: these are native **draft probes**, not stored-profile
recovery, original-to-new database migration with existing state, signed-in API
authorization, entitlement parity, the streaming execution/tool loop, frontend
plugin invocation, or final production qualification. They use development addons
without approved commercial verification inputs; script mode omits background
services and entitlement startup. No production authorization is changed or bypassed.

Next, test persistent BYOK configuration through a normal isolated runtime restart
and in-place database upgrade before the signed-in streaming/plugin flow. That
fixture must use the normal runtime composition: script mode deliberately disables
embedding services, while persistent-profile APIs reconcile workspace embedding
state. Do not treat a script-mode reconciliation failure as a production defect.
All client/provider/upgrade/release/operations gates retain their original scope.
No source edits, commits, pushes, deployment, production data changes or Cortex
operations occurred. All runners in this checkpoint are terminal.

## Picker navigation and live provider checkpoint — 22 December 2026

The user explicitly instructed use of their existing key, confirmed OpenAI API
style, authorized at most **$5**, and prohibited committing the key. It is stored
outside all source repositories at
`/home/null/.local/state/betteraffine/ai-tests/deepseek.key`, mode 0600 inside a
0700 directory. `deepseek-live.py` reads it without logging it, limits input to
16 KiB and output to 256 tokens per request, disables thinking, rejects redirects,
and reserves five cents before each HTTP request in a locked, persistent private
ledger. Failed requests consume their reservation. It refuses to exceed 500 cents.
The bound exceeds the documented peak token rates for these small synthetic text
requests; it is not an invoice or a provider-wide account spending limit.

`deepseek-live-03.log` passes live model discovery, Chat Completions SSE with normal
completion, forced `qa_echo` tool invocation, its result round trip, and Responses.
Both root and `/v1` Chat Completions paths were exercised. The only tool is a local
synthetic marker; no repository/user documents or operational tools are sent.
Runs 01/02 authenticated but failed the underscore-marker content assertion;
run 02 observed a completed 14-character reply with zero reasoning characters.
Its content was not retained, so the exact mismatch cause is not asserted. The
alphanumeric marker passes. Nine HTTP requests currently reserve **$0.45 total**,
including those unsuccessful fixture runs; preserve and share the ledger for all
future live probes. Do not reset the budget or treat the reservation as actual cost.
A literal-key scan found no matches in fork/SDK tracked/untracked non-ignored files,
the mobile bundle, verification scripts/logs or documentation. No production config/grants/deployment
changed. This is direct protocol evidence, not signed-in application/native/plugin
qualification, nor embedding/image-generation qualification.
`deepseek-harness-safety-01.log` separately verifies private-key permissions,
100 persistent five-cent reservations and refusal of the 101st, redirect refusal,
and model/input/output bounds before any reservation/network operation. These use
a temporary synthetic credential and do not change the live $0.45 ledger.

Menu review reproduced 23 failures across both add-context and candidate popups.
Indices selected a different source after reordering and could fall outside a
shrinking list. Rendered clicks acted after removal/owner replacement. Global
keydown handlers intercepted unrelated controls; queued scrolls survived teardown;
sync/async action errors could escape. The fix tracks group-plus-key or document
identity, validates current render/query/owner membership before actions, handles
empty/removed selection without implicit retargeting, scopes events to each popup,
focuses candidates explicitly and cancels pending scroll frames. Explicit arrows
still wrap, IME is ignored, duplicate keys across groups remain distinct, and the
overflow action still works. Diagnostics contain no original error objects.

Evidence:
- `popover-navigation-reproduction-01.log`: 23 failures / 27 passes and one
  unhandled synthetic action rejection before the fix.
- `popover-navigation-focused-01.log`: 50 tests pass after the first fix.
- `popover-navigation-focused-02.log`: expanded 62 tests / two files pass; its
  subsequent core type step found one missing fixture parameter annotation, now
  fixed. Earlier types-01/02 failures are retained and are not qualification passes.
- `popover-navigation-full-01.log` and `upstream-popover-navigation-01.log` each
  pass **813 tests / 42 files** (800 frontend plus 13 shared) and core types against
  the frozen current source. Forty navigation tests were added.
- `popover-navigation-style-01.log`: all 53 dirty frontend files pass format,
  strict lint and diff checks.
- `build-mobile-40.log`: aiwork042 builds with existing asset/entry-size warnings.
  `popover-navigation-mobile-aiwork042.sha256` contains 1379 files, manifest SHA
  `8ba7bb139a89d4d822fdd0d74275cf3da386cdb80de50e8e708b2a2b93d32747`.
- `popover-navigation-mobile-01.log`: Chromium passes with zero page errors.
  WebKit fails reopening the menu after navigation checks, with zero page errors;
  this is not a successful combined browser qualification. The expanded fixture
  uses actual keyboard events in the bundled popup with synthetic search results.
- `popover-navigation-webkit-02.log` and `popover-navigation-webkit-03.log` are
  terminal failures, not passes. Run 02 times out because the Add context button
  becomes disabled. Run 03's pre-cleanup screenshot shows the local-workspace
  restriction tooltip. Its first diagnostic queried the textarea instead of the
  input host, so missing owner fields there are not evidence of missing runtime
  state. The corrected diagnostic targets the host.
- The search configuration is supplied again by React on later renders; replacing
  the Lit property once did not consistently enable this deliberately local-only
  fixture. The harness now wraps the reactive configuration accessor for this
  isolated test, enables only add-context availability and restores the original
  accessor/latest configuration in cleanup. It observes six restricted config
  refreshes in Chromium and seven in WebKit. No product permissions were changed.
- `popover-navigation-mobile-04.log`: Chromium 145.0.7632.6 and WebKit 26.0 both
  pass all combined checks with zero page errors. Real keyboard actions preserve
  selected identity through reorder/removal, empty Enter and stale clicks are
  harmless, outside keys are untouched, and normal uploads/ownership/recovery/
  selection/stream/history checks still pass. Search/API/native picker responses
  remain synthetic; client events, image decoding and IndexedDB are real. The
  WebKit source-picker screenshot was inspected.
- `popover-navigation-post-browser-01.log` verifies source identity, all 1379
  assets and all nine current harness files. The current manifest is
  `popover-navigation-harness-04.sha256`, SHA-256
  `73f8470cd04562b7dfcf290ccd0e1c63f1f1f7a29b7cc77d1751ad9eb8ac6c47`.

`popover-navigation-source-01.log` verifies exact archive membership/content and
unchanged bases/branches. All four `upstream-preview-*-navigation-01.log` reports
pass, with no commits or active-index changes. Forward replay reproduces all three
latest stage trees. `upstream-navigation-materialization-01.log` proves exactly
three changed files and latest-source tree
`cd953d8959738ffac5b07becb2e5e1aa88b52e0c`. Backend/native/shared picker/SDK are
unchanged from the preceding source. `popover-navigation-provenance-01.log` also
compares both source archives and proves that exact three-file delta. All runners
are terminal. Next: bounded live app/native/plugin qualification with DeepSeek,
external-send preservation, complete-context recovery, response-loss idempotency
and production mobile diagnosis. All remaining release and production gates stay open.

## Late destination transition checkpoint — 22 December 2026

The preceding goal work changed source and evidence; the user status/provider
questions did not authorize deployment or provider/key changes. At resumption the
specific original/latest runners were polled to terminal success, not restarted.
`selection-destination-full-03.log` and `upstream-selection-destination-02.log`
each pass 763 tests / 40 files and core types, including the strengthened actual
session-away-and-back assertion and account-listener release. The corrected
`selection-destination-mobile-03.log` passes Chromium 145.0.7632.6 and WebKit 26.0
on aiwork040, with zero page errors. It uses a populated synthetic session through
the real runtime, not an impossible new-session action on an empty session. The
actual selected-context, tab-switch and newer-typing paths pass; screenshots were
inspected. All those jobs are terminal and historical after the change below.

Review then identified an unowned destination transition: a chat mounted or
rebound to the editor after extraction began could receive the older request.
The registry now captures exact matching target membership. Registration/removal
notifies pending captures, input updates refresh changed host identities, and the
predicate checks membership again before publication. New targets are never
captured into an old operation. Unrelated targets do not invalidate it. Abort or
partial/reentrant capture releases all scopes and monitor callbacks immediately;
explicit disposal is idempotent. Ordinary routing after completed publication
remains separate from preparation ownership.

Evidence:
- `selection-target-transition-reproduction-01.log`: **seven failures / 70 passes**,
  covering late mount/rebind, replacement, reentrant capture and cleanup.
- `selection-target-transition-focused-01.log`: **77 tests / two files** pass.
- `selection-target-transition-full-01.log`: **773 tests / 41 files** (760 frontend
  plus 13 shared-picker tests), core types, strict lint/format of all 51 dirty
  frontend files and diff checks pass. Ten tests were added in this checkpoint.
- `upstream-selection-target-transition-01.log`: the same **773 tests / 41 files**
  and core types pass on the materialized newer-upstream tree.
- `build-mobile-39.log`: aiwork041 builds with only the existing asset/entry-size
  warnings. Manifest `selection-target-transition-mobile-aiwork041.sha256` has
  1379 files and SHA-256
  `070f0a7ee7c86f5f53c18826acdc1e02fa4802591abe52cdcbd2aa23df35a88d`.
- `selection-target-transition-mobile-01.log`: Chromium 145.0.7632.6 and WebKit
  26.0 pass with zero page errors, including a positive control opening a previously
  closed chat through the actual editor selection publisher. Late mount/rebind
  negative controls currently use actual Lit inputs/unit fixtures, not a physical
  user drag or live-provider scenario.
- `selection-target-transition-post-browser-01.log`: source membership/content/
  bases/branches and all 1379 mobile assets still match after the browser run.
  The Chromium destination screenshot was inspected. The eight-script harness
  manifest is `selection-target-transition-harness-01.sha256`, SHA-256
  `3207b47d683d985065276b39b56476d7b460acc25cb02f08e45b7a2ee0be0106`.

`selection-target-transition-source-01.log` verifies archive membership, contents,
bases and branches. `selection-target-transition-provenance-01.log` establishes
exactly four frontend AI file changes since source-123148 and unchanged backend,
native, shared picker and SDK source. All four `upstream-preview-*-transition-01`
reports pass; alternate-to-latest replay reproduces all three stage trees without
changing the active index or creating commits. The private latest-source checkout
is exactly `83e67034af0e82c909234221fd4970c38de57574`, with materialization recorded
in `upstream-target-transition-materialization-01.log`.

Production run 09 again passes discovery but fails the mobile Chromium smoke.
Its sanitized timeline records an initial auth-session HTTP 200 in 298 ms, followed
by one approximately two-second abort and repeated fifteen-second request aborts.
The body stays empty and no page errors occur. That is evidence of the symptom,
not proof that authentication, the server, or the renderer is the root cause.
`production-browser.mjs` now optionally compares normal page fetch and context API
requests after a failure, returning only status/account-match booleans. Run 10
times out at initial session discovery, so those additional probes have not run.
No credentials are logged and neither failed job is a successful production sweep.

The user supplied `https://api.deepseek.com`, model `deepseek-flash`, and confirmed
the OpenAI-compatible API style. The official [first-call documentation](https://api-docs.deepseek.com/)
and [tool-call guide](https://api-docs.deepseek.com/guides/tool_calls/) confirm that
format and model, streaming and tool calling. Source validation supports both
OpenAI-compatible dialects and native Anthropic/Gemini provider types; no particular
provider/model has yet been live-qualified. The pasted key was not saved or used;
rotation, a private local replacement-key filepath and a test spending limit were
requested. The local `ai-tests` credential directory exists with mode 0700, but no
credential file was created. No model was invoked.

Next: review menu keyboard/result ownership, preserve external sends when unavailable
or busy, complete selected-context draft recovery, ambiguous-persistence idempotency,
menu keyboard edge cases, production mobile diagnosis and all full client/provider/
upgrade/release/operations gates below. No deployment, provider/key or existing user
document changes, no Cortex operations, and no completion claim.

## Selection destination ownership checkpoint — 22 December 2026

The preceding goal work made progress through source/exporter changes and
both-base/browser proofs. The intervening user status reply rechecked terminal
results but did not change source. No source runners remained live at resumption.
This checkpoint reproduces and fixes the next cancellation/destination gaps; it
does not redefine the full release objective around these tests.

Detached or wrong-workspace request sources are rejected before cancelling a valid
request or another channel. Valid replacements still capture their values before
old cancellation callbacks and revalidate afterwards. `requestSelectedChat`
captures all already-mounted destinations for the exact editor before reserving
the new request. Each input binds connection, runtime request revision, account,
draft, composer lifetime, typing revision and authoritative parent selection.
Changing a session (including away-and-back), Stop, teardown or account invalidates
the wait immediately; late exporter results cannot enter the replacement chat.
Target subscriptions are released on completion, supersession, error and abort.
Requests with no mounted target may still open chat through the existing routing.

Two additional negative controls exposed over-cancellation from stale rendered
context and metadata-only updates. `ChatContextOwnership` now exposes a separate
selection-revision check for preparation. Explicit changes/reselection of any of
the eight selection fields invalidate it, while runtime status and other metadata
do not. The actual parent owns this check in chat, Playground and peek. Existing
send captures still retain their original payload and clean only their own content;
they do not become cancelled merely because the user prepares a follow-up draft.

Evidence:
- `request-preflight-reproduction-01.log`: five failures / 41 passes before the
  invalid-source preflight; `request-preflight-focused-01.log`: all 46 pass.
- `selection-destination-reproduction-01.log`: nine failures / 56 passes before
  mounted-target ownership. `selection-destination-focused-01.log`: 111 pass.
- `selection-destination-render-reproduction-01.log`: two failures / 65 passes
  from stale child rendering and metadata updates, not waived or removed.
- `selection-destination-focused-02.log`: **138 tests / four files** pass after
  authoritative selection ownership, including nine selection-revision tests.
- `selection-destination-full-01.log`: a TypeScript always-defined-function check
  was corrected to an explicit runtime type check for Lit startup.
- `selection-destination-full-02.log`: **763 combined tests / 40 files**, core
  types, strict lint/format for all 50 dirty frontend files and diff checks pass.
  This is 750 frontend tests plus 13 shared-picker tests; 26 frontend tests were
  added since the selection-origin checkpoint.
- `upstream-selection-destination-01.log`: the same **763 tests / 40 files** and
  core types pass on the materialized latest-upstream source. Both runners are
  terminal success, not ongoing jobs.

`selection-destination-source-03.log` verifies exact source membership, contents,
branches and heads. Source-122602 was before the type-check correction and is not
current. `selection-destination-provenance-02.log` verifies exactly 12 changed
frontend AI files since source-121239, with backend/native/shared picker/SDK
unchanged. The sole change after source-122640 is the test file: the ABA case now
returns to the original session explicitly rather than attempting an unavailable
new-session action, and it checks account-listener release. Runtime source is
unchanged. Full-03 (session 41387) is active; refreshed upstream tests are pending.
All four `upstream-preview-*-destination-03` reports pass without
changing the active index or creating commits. Forward replay reproduces all
three latest stage trees. `upstream-destination-materialization-02.log` verifies
the exact private latest-source tree `b35d9e5c14ce23a8b15aca2e3ce5d72f09441c4f`.
`build-mobile-38.log` builds aiwork040 successfully with the existing asset/entry
size warnings. Manifest `selection-destination-mobile-aiwork040.sha256` has 1379
files and SHA-256
`6e3f07de9b1ac24535bd17c79b72bcd2eecdb79b6666b6bad09b82ba7d2c8801`.
Browser runs 01/02 pass stream/context/picker checks, then fail before qualifying
the tab switch. Source review confirms new-session creation requires a session
with messages; both an initial draft and the empty session used in run 02 correctly
disable that action. The corrected harness supplies a synthetic populated session
through the actual runtime. Changed-tab and no-publication assertions remain;
product code was not changed for this fixture. Run 03 has not yet started.

Production run 07 uses only the existing dedicated QA account and read-only
discovery/smoke flows. Authentication, route discovery and desktop Chromium pass;
mobile Chromium again times out at `/` with an empty body and three aborted auth
requests. Zero page errors does not qualify this smoke. A separate WebKit-only run
08 times out during session discovery, before any WebKit profile starts. Both jobs
are terminal failure with sanitized diagnostics; no credentials were printed.
The capability route remains HTML, not a generation contract; available AI route
choices are empty. No real model, deployment/provider/key change or existing
document access/edit occurred. The production mobile initialization and complete
four-profile sweep still need investigation/qualification, not another pass claim.

Remaining priorities include auditing destinations first mounted/rebound after
extraction starts, external-send preservation when busy/unavailable,
complete selected-context recovery, ambiguous-persistence idempotency, empty and
changing-result menu keyboard actions, renderer diagnostics/lifecycle, real
provider/plugin execution, all native/client upgrades and every release/operations
gate below. Current frontend proofs do not qualify old client packages or complete
the full handoff. The explicit no-Cortex instruction remains in force.

## Selection origin and extraction checkpoint — 22 December 2026

The earlier source-121239 archive has SHA-256
`2604f0af33acca9d33ca509d26261b60f6bcd450931a05c8ff48cb54696a40a8` and 55 dirty
fork files / one SDK declaration. It changes 15 frontend AI source/test files
relative to source-115658. Toolbar and edgeless publishers use shared preparation
ownership before extraction and before completion callbacks can change the source.
The channel withholds incomplete context, and reentrant newer publication wins.
All page exporters capture their selection synchronously before awaiting. Edgeless
copies its selected members, image IDs and attachment metadata before reading blobs
or rendering. Source-document revision/destroy listeners, host/store/mode checks
and abort-aware waits reject stale exports. Temporary fragments/listeners are
released even on failure. Native canvas rendering itself has no abort API; its late
result is discarded, not claimed to be physically cancelled.

`selection-origin-reproduction-01.log` has 10 failures / two passes in real-toolbar
tests; `selection-snapshot-reproduction-01.log` has 10 extraction failures.
`selection-origin-full-02.log` and `upstream-selection-origin-01.log` both finish
successfully with **737 combined tests / 40 files** (724 frontend plus 13 shared)
and core types. Original-base lint/format/diff checks pass. The newer-upstream
handle is terminal, not an unfinished runner.

`build-mobile-37.log` builds aiwork039. Manifest
`selection-origin-mobile-aiwork039.sha256` has 1379 files and SHA-256
`11821544f7f2c851c4533769802e264d81945879f16175b5fdbc99992385804c`.
`selection-origin-mobile-02.log` passes Chromium 145.0.7632.6 and WebKit 26.0,
including actual editor/exporters, synchronous selection capture, newer-request
publication, stream/retry, visible final text, persisted draft/decoded images,
picker ownership, history/RTL and recovery, with zero page errors. Run 01 failed
only because the expected quote retained whitespace that the existing plain-text
exporter trims. The corrected expectation preserves strict equality. Selection is
driven through the native selection manager, not physical drag; API responses are
synthetic, not live-provider proof. All selection-01 previews passed and
materialized the historical latest tree `4a4dd8a18d69c56ea421ef2a10c7681bb52bc3b7`.

## Source picker ownership checkpoint — 22 December 2026

The preceding goal turn was progress: authoritative parent ownership fixes and
both-base/browser proofs. This turn fixes a separate asynchronous source producer.
It does not close all extraction, draft recovery, provider or release gates.

`ChatPanelAddPopover` no longer reads replacement callbacks after a file dialog
await or synchronous popup teardown. Each picker has a scoped abort controller
and monotonic operation sequence. Closing/replacing the popup, disconnecting, or
starting a newer picker invalidates it. Reentrant cancellation cannot overwrite
the newer operation. Empty results leave the menu usable; unexpected picker
failures have bounded diagnostics. Document, tag and collection actions copy their
callback and primitive ID before aborting the popup. Deferred focus is cancelled
on disconnect.

Composer lifetime now exposes an abort signal through the actual input and
add-context button. Account/draft/runtime invalidation closes the portal immediately
and aborts its pending picker. The shared `openFilesWith` seam accepts an optional
third-argument `signal`. Standard fallback inputs remove their DOM and listeners
on success, cancellation or error. File System Access API waits and file retrieval
reject cancellation and discard late results; native cancellation is silent and
other failures do not print raw native paths. This does not claim to dismiss a
native OS dialog programmatically. Existing callers without a signal keep their
selection/return contract.

The first full browser run caught an interaction missed by the initial unit tests:
the fallback input's programmatic activation bubbled to the portal click-away
listener. The resulting abort discarded an ordinary selection. A negative-control
unit test reproduces it. Stopping that input click's propagation preserves default
file-chooser activation while keeping owner cancellation intact.

Evidence:
- `source-picker-reproduction-01.log`: 10 failing popup regressions / one pass.
- `source-picker-abort-reproduction-01.log`: four failing abort regressions / five
  existing shared-picker passes.
- `source-picker-focused-01.log`: initial ownership cases pass, three new portal
  fixtures fail because their query omitted the portal shadow root. Corrected
  fixtures pass; focused-02 then reproduces a separate reentrancy failure.
- `source-picker-full-01.log`: core types expose stale generated shared declarations.
  `source-picker-declarations-01.log` regenerates only the owned scratch output;
  full-02 then passes 696 combined tests, types and style before the browser fix.
- `source-picker-mobile-01.log`: actual aiwork037 browser reproduction of the lost
  ordinary upload. `source-picker-click-away-reproduction-01.log`: one failure /
  12 passes independently reproducing the propagation/cancellation interaction.
- `source-picker-full-03.log`: **697 tests / 36 files**, core types, shared declaration
  generation, strict changed-file lint/format and diff checks pass. The suite is
  684 frontend tests plus 13 shared-picker tests, not 697 frontend tests. This turn
  adds 22 frontend tests and eight shared tests; the five older shared tests were
  outside the earlier 662-test frontend count.
- `upstream-source-picker-01.log`: current materialized newer-upstream shared
  declaration generation, core types and **697 tests / 36 files** pass.
- `source-picker-sdk-contract-01.log`: all **322 declarations / 13 shared entry
  points / seven plugins** remain compatible; no generated SDK update is needed.
- `build-mobile-36.log`: **aiwork038**, terminal success with the existing asset and
  entry-size warnings. Manifest `source-picker-mobile-aiwork038.sha256` has 1379
  files; SHA-256
  `422c2295b2f3d7febe6150b0ff6321aa1fdbd9063d4b302fc58551f293d202c5`.
- `source-picker-mobile-02.log`: **Chromium 145.0.7632.6 and WebKit 26.0** pass real
  standard input-chooser upload/persistence, owner teardown of a pending chooser,
  rejection of a detached input's late change, and cancellation before a delayed
  File System Access API response can read files. The latter response is synthetic;
  this is not native Android/iOS picker qualification. The local add-context menu
  is explicitly enabled by the fixture. The same run passes stream completion and
  retry, visible final text, text/image occurrence ownership, actual persisted
  draft data, decoded images, history/RTL and reviewed recovery with zero page errors.
  Screenshots were inspected. No real model/provider was invoked.

`source-picker-source-02.log` verifies the exact current archive. The earlier
source-115355 archive is pre-click-away-fix evidence, not current source.
`source-picker-provenance-01.log` proves exactly eight changed files since source
113947: six frontend AI files and the existing shared file-picker seam/test. The
upgrade preview guard now allows exactly those two additional shared seam paths,
not arbitrary blocksuite dirty files. All four `upstream-preview-*-picker-02`
reports pass; forward replay reproduces all three latest trees without changing
the active index or creating commits. Private latest-source materializes
`20248f2f181f7dbff85c964839b8ed1391b0e7e0` with exactly those eight file changes.
`source-picker-harness-01.sha256` records the seven browser/replay harness inputs;
its SHA-256 is `73aa2cbecfa7b0ac5c1fefe386621b69182f9588c4cbe3941af2c13dc38c46d0`.
The compiled mobile manifest and current source archive were rechecked after the
browser run. All runners from this checkpoint are terminal.

Next source review targets remain `components/ask-ai-toolbar.ts`,
`entries/edgeless/{actions-config,index}.ts`, `widgets/edgeless-copilot/index.ts`,
and `utils/extract.ts`: establish origin ownership before asynchronous extraction
and prevent mixed selections across awaits. Do not equate picker ownership with
those producer/extraction guarantees. Also audit empty-result and changing-result
menu keyboard actions. Complete-context draft recovery, response-loss
idempotency, renderer lifecycle and all provider/native/client/upgrade/release gates
below remain required. Android/web/Electron still predate these changes. No new
production/model/provider/key/document/Cortex operation, commit, push or release
acceptance occurred during this checkpoint.

## Parent context ownership checkpoint — 22 December 2026

The preceding status turn consumed the live regression handle and established
four genuine failures; it provided evidence, not release acceptance. This turn
changes authoritative source and qualifies it on both bases. Cortex stays untouched.

`context-ownership-reproduction-01.log` records four failures / 35 passes before
the fix: restoring the same quote, Markdown or File selection loses the new draft,
and batched parent edits are overwritten before child properties render. Cleanup
now belongs to a shared `ChatContextOwnership` controller held by each parent.
Explicit text selection patches advance ownership even when values match. Images
have insertion identities; append operates on current parent state with the
existing nine-image upload limit, and removal resolves the exact rendered array
occurrence. Old callbacks cannot remove a newer identical File or a later index.
Metadata-only updates preserve ownership; parent resets discard old identities.

`AIChatInput` captures authoritative parent content for the actual request and uses
a single-use owner-checked cleanup after message persistence. Existing textarea
edit guards remain. Chat panel, Playground and chat-block peek all pass the new
capture/image operations through the shared composer; no production render path
uses the old child-array replacement cleanup. Peek context now has the complete
shared selection shape and clears it on owner resets.

Evidence:
- `context-ownership-focused-01.log`: 163 tests / five files pass before the
  separately discovered chat-block peek path was added.
- `context-ownership-full-01.log`: two type errors; full-02: lint failure;
  full-03: formatting failure. These were fixed, not waived or removed.
- `context-ownership-full-04.log`: **662 tests / 34 files**, core types, strict
  changed-file lint/format and diff checks pass. The 38-test delta covers real
  AIDraft persistence, pre-render parent changes, equal reselection, repeated
  removals, same-File appends, upload limits, owner changes, reset and metadata.
- `upstream-context-ownership-01.log`: the same **662 tests / 34 files** and core
  types pass in the actual materialized newer-upstream checkout.
- `build-mobile-34.log`: **aiwork036**, terminal success with the existing asset
  and entry-size warnings. Manifest `context-ownership-mobile-aiwork036.sha256`
  has 1379 files; SHA-256
  `f8f2458acd412a3861860bfd88b981cd920f64099adcb484115be4e01398e311`.
- `context-ownership-mobile-01.log`: Chromium/WebKit actual bundled runtime and
  parent/composer methods, real message serialization, image occurrence cleanup,
  exact persisted draft, stream/retry and reviewed recovery checks pass. Responses
  for sessions, messages and streams are synthetic; no real provider was invoked.
- `rendered-answer-mobile-01.log`: Chromium waits for the full final DOM answer,
  rather than treating a runtime snapshot as rendering proof. It passes. The
  initial screenshot's partial text is transient in this run, not a proven
  permanent loss. This wait is now standard in the stream harness.
- `context-ownership-mobile-02.log`: the added image-count query incorrectly
  used document selectors for a shadow-root component. Run 03 uses the existing
  Playwright shadow-piercing locator and decodes both images, checks their pixels,
  and waits for final answer text. **Run 03 passes Chromium 145.0.7632.6 and
  WebKit 26.0**, including the complete stream/retry, occurrence, history/RTL and
  reviewed-recovery workflow, with zero page errors. The final screenshots were
  inspected; the complete answer and both red image previews are visible.

`context-ownership-source-01.log` verifies exact archive contents and heads.
`context-ownership-provenance-01.log` proves exactly 13 frontend AI source/test
files changed since source-112241; backend/native/SDK are unchanged. All original,
latest, alternate and forward `upstream-preview-*-context-01` reports pass without
changing the active index or creating commits. The forward replay reproduces all
three latest stage trees. `upstream-context-materialization-01.log` verifies the
13-file private materialization to `a974a85bdda2f21a633939475f28bfdc43733f51`.
These are source replay/tests, not final clean CI/native/package qualification.
All source suite, build, preview, browser and production runners from this
checkpoint are terminal; there is no unfinished process to resume.

`production-browser-06.log` uses the real production QA session, with no synthetic
responses. Session lookup, capability discovery and route lookup succeed: the
capability endpoint is still an HTML fallback and route choices remain empty.
The mobile Chromium UI then times out at `/`, with an empty visible body and three
aborted `/api/auth/session` requests. No page errors were seen, but the smoke is
not qualified. No raw authenticated exception, cookie, password, model invocation,
deployment/provider change or existing document edit occurred.

Full remaining scope is unchanged: source-producer ownership, complete selected
context recovery, ambiguous-persistence idempotency, rendering lifecycle review,
real provider/plugin matrix, native/shared-document atomicity and convergence,
signed-in/offline transfer and eviction/recovery, approved native/signing inputs,
current four-client rebuilds and accessibility, clean three-stage upgrade/pins/CI,
the complete release workflow matrix, packed consumers and performance/pressure,
strict validator/scorecards, verified backup/rollback, exactly four immutable final
packages and preserved downloads/inodes/keys, final docs and owned cleanup.

## Release gates

All gates below remain open until evidenced against the combined final revision.
Unit tests of one component do not establish end-to-end availability.

Initial development evidence: `host-04.log` (223 tests), `sdk-04.log` (114 tests),
`kit-04.log` (10 tests), `tools-02.log` (15 registry/schema tests),
`delegated-ui-01.log` (25 client/request/UI tests), `backend-06.log` (18 boundary
tests), `sdk-types-05.log`, `combined-source-types-01.log` and
`backend-source-types-05.log`. Earlier transport coverage is in `requests-02.log`
(21 tests) and `adapter-02.log` (4 tests). These tests use deterministic inputs,
not a real model provider. At that initial checkpoint source was uncommitted. Run
`python3 verification/ai/snapshot.py` from the workspace for a durable archive of
all changed/untracked source; it records base SHAs and branches.
A clean committed checkout is reproduced from its pinned Git revision, not an
empty dirty-file archive. Existing snapshot-specific validators remain historical
until explicitly updated for the new commits and rebuilt clients.

Generation, strict tool schemas/registry, desktop delegated discovery/invocation,
server negotiation, prompt tool names and bounded chat result display are now
implemented. Client tests cover disabled hosts, older servers, duplicate delivery,
revocation, account/document/focus changes, cancellation, deadlines and teardown.
Host tool handlers cannot use private storage/settings, document writes, command
dispatch, dependency services, recursive generation or additional registration.
Results are displayed as escaped text; failures do not expose raw handler errors.
Trusted proposed-edit handling now supports bounded plain-text replacements and
native shape/connector batches. Flashcard generation has a real plugin consumer.
Backlink and diagram tool consumers are now implemented and covered below.
Mobile shared-chat implementation and full-client unavailable-provider checks now
pass as detailed below. Live consumer qualification and model round trips remain unfinished.
Propose-edit tools stay hidden in hosts without the proposal manager.

## Text proposal checkpoint

The host now prepares inert, single-use, five-minute proposals; validates the
whole batch before a single synchronous Yjs transaction; rechecks live write
permission and source/session/installation state; and presents exact before/after
content in a trusted dialog. No plugin callback runs to apply an approved edit.
Only a trusted browser click/keyboard activation can confirm. Stop, rejected or
failed response delivery, expired identity and stale state invalidate proposals.
Terminal records drop owner/editor/input references and retain bounded metadata.

Review found that the delegated editor previously tracked selected block IDs but
not text ranges within a block. Its identity now includes TextSelection endpoints
and direction, with revalidation even at async boundaries. A regression verifies
that moving a range inside the same block invalidates outstanding results.

Evidence: `host-08.log` passes 246 host tests; `proposals-05.log` passes 21 proposal
tests including confirmation timeout and bounded terminal-state retention. `sdk-05.log` passes
114 SDK tests, `kit-05.log` passes 10 tests, `parity-06.log` reports 90 context
methods, and `sdk-types-06.log` / `proposals-types-05.log` pass. Client coverage is
in `proposals-client-05.log` (76 tests), including the exact text-range regression.
`proposals-lint-04.log` passes strict changed-file lint. These counts overlap with
earlier focused runs; do not sum them.

`proposals-browser-03.log` exercises real Chromium and WebKit DOM/keyboard events:
synthetic approval rejected, trusted Enter approval, inert rejection, stale edit
rejection, Undo/Redo, a Yjs peer, and a 375px RTL viewport, with no page errors.
The screenshots in `proposal-browser/` were inspected after disabling capture-time
animations. Reproduce with:

```bash
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  node verification/ai/proposals-browser.mjs /dev/shm/ba-ai/affine
```

This browser harness uses the actual host, review UI, Yjs and English labels with
a lightweight editor/store fixture. It intercepts a reserved HTTPS test origin
inside Playwright and starts no HTTP service. It is NOT a complete AFFiNE editor,
real provider/chat round trip, Android or screen-reader qualification. Native
shape/connector plans were subsequently implemented as described below; actual
complete-editor integration remains required, not an optional scope reduction.

The initial review test in `proposals-03.log` received SIGKILL. A bounded boolean
DOM assertion then exposed a focus-fixture mismatch; an explicit autofocus
attribute fixes it, and both unit/browser checks pass. Keep failed logs as evidence.

## Native canvas and Flashcards checkpoint

The preceding status-only question was not implementation progress. This resumed
goal turn revalidated the active worktrees and made concrete implementation and
verification progress. There are no production/configuration changes or new commits.

Native proposals stage detached maps through the generic
`SurfaceBlockModel.createElementData` seam without live insertion or editing
middleware. Native constructor/decorator state and temporary models are restored
or disposed on failure. Shape and connector batches support forward references,
native defaults, single-transaction insertion, locked endpoints and stale editor
checks. Mixed text/canvas batches are validated together. The trusted dialog shows
a schematic plus exact native saved properties in an accessible scroll region;
autofocusing Reject no longer skips to the bottom of large previews. Tool schemas
support bounded, unambiguous `oneOf`; semantic schema depth and value depth remain
separate. Optional editor applicability hides page/Edgeless-specific tools outside
their declared view. SurfaceSelection changes now invalidate delegated work too.

`canvas-browser-05.log` passes Chromium and WebKit using the actual host, native
Store/Surface/Shape/Connector models, Yjs peers and restored persistence. It covers
inert preparation, failed staging/constructors, no middleware, one transaction,
forward references, Undo/Redo, peer data and the schematic UI, with no page errors.
The surrounding editor DOM/gfx shell is a fixture, not a fully running AFFiNE
editor or measured peer-rendering qualification. `canvas-types-04.log` checks
std, core and host declarations. `canvas-boundaries-02.log` passes 33 proposal/tool
tests. `canvas-selection-01.log` passes 27 frontend selection/service tests.

The external Flashcards plugin now has **Draft flashcard with AI**. The user sees
the exact bounded source before any request, explicitly starts generation, can
Stop/retry, and edits both fields before a trusted Save. It stores a separate
answer and source snapshot in card metadata rather than rewriting the source.
Existing schedules are untouched; only a new card gets its independent FSRS entry.
Reject, malformed/interrupted responses, stale source/selection/metadata, a new
competing card, navigation, permission loss and disposal prevent saving. Saved
answers become stale after source changes. The old non-AI paths remain intact.

`flashcards-browser-02.log` passes Chromium and WebKit with the actual host and
complete Flashcards renderer, deterministic generation adapter and lightweight
editor/store shell. It verifies source minimization, synthetic-approval refusal,
trusted keyboard Save, Stop, interrupted-stream refusal/retry, missing provider,
stale-source rejection, source/schedule preservation, Yjs peer values and a 375px
RTL layout. Screenshots in `flashcards-browser/` were inspected. Composition-key
events do not save; this is not physical Android/IME or screen-reader qualification.
The first browser run reached peer comparison but failed because the fixture had
not materialized peer top-level Y.Map types; the corrected comparison checks the
actual document and workspace values, not insertion-order JSON strings.

`consumers-build-01.log` builds the five base plugins (the two addon plugins have
separate builds and are not covered by this command). `flashcards-package-01.log`
verifies the Flashcards catalog digests and ZIP contents, including its FSRS notice.
The 19,216-byte development ZIP has SHA-256
`62ef91c533077c9558e21e284b039eff8176d5246d1cedc171b9bd8b471b08b0`.
`flashcards-packed-browser-06.log` repeats the real-host consumer workflows in both
browsers using the packaged manifest and unmodified minified renderer imported
from a Blob URL, rather than bundling the plugin source into the fixture. It also
creates a normal manual card while AI is unavailable, without making an AI call.
Installation/approval is still a fixture envelope, not a live marketplace install.
The earlier packed WebKit runs failed because the harness aborted its intercepted
local Blob requests; the harness now permits only Blob URLs from its reserved
test origin. WebKit exercised three such requests; all external requests remain
blocked. No product loader workaround was added.

Latest combined evidence: `host-11.log` passes 257 host tests; `sdk-07.log` passes
135 SDK tests; `kit-07.log` passes 10 real-host test-kit tests; `parity-07.log`
reports 90 PluginContext methods. `flashcards-types-02.log` and
`flashcards-lint-01.log` pass. `canvas-lint-03.log` passes strict changed-file fork
lint, and `canvas-format-03.log` formats the changed files. Counts overlap focused
runs and must not be added together. `host-10.log` caught an outdated proposal
fixture discovering a tool after entering shared mode; the fixture now captures
its earlier descriptor and verifies that subsequent invocation is unavailable.
`flashcards-02.log` passes 31 focused consumer/editing tests, including whole-block
selection. Latest declaration checks are `canvas-types-05.log` (host) and
`flashcards-types-03.log` (SDK/addon). `git diff --check` passes in both worktrees.
The durable source snapshot is `source-20261222T013440Z.tar.gz`, SHA-256
`f9ea3a2b75254391ff1f36aeee93279ba9fbfe6107203463ea6d30c36fb7addd`.
All test handles from this checkpoint completed; none is a verified active wait.

Reproduce the native/consumer browser fixtures without starting an HTTP service:

```bash
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  node verification/ai/canvas-browser.mjs /dev/shm/ba-ai/affine
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  node verification/ai/flashcards-browser.mjs /dev/shm/ba-ai/affine /dev/shm/ba-ai/extensions
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  node verification/ai/flashcards-browser.mjs /dev/shm/ba-ai/affine /dev/shm/ba-ai/extensions --packed
```

The next checkpoint implements backlink and diagram consumers below. Reusable
tool/proposal test-kit fixtures and plugin-only action-update tests, mobile chat,
rebuilt native prompts and live provider/server/chat round trips remain required.
All combined release gates remain open.

## Backlink and diagram consumer checkpoint

This goal turn is implementation/verification progress, not a verified wait.
The Block index plugin now registers a namespaced read tool; Excalidraw registers
an Edgeless-only native diagram proposal tool. Their manifests request `ai.tools`,
so these bytes require new approval. No plugin logic was moved into core, and
normal indexing/drawing behavior stays independent of generation/provider setup.

Inspection found that local document presence/Trash filtering was not an explicit
read-permission decision. The new generic `ctx.docs.canRead` queries the existing
AFFiNE `Doc_Read` guard, fails closed for missing services/errors/timeouts and
supports cancellation/disposal. This helper does not turn trusted plugins into a
sandbox or change their normal offline local-read contract. Block index checks
permissions before reading each candidate and again for every returned source in
the final response phase. Server ACL propagation is not yet live-qualified.

Backlink queries target the focused document, use rich local snapshots without
opening notes, return only matching bounded excerpts/titles/encoded source URLs,
and dispose listeners on success or rejection. Limits: 32 documents, 4,000 examined
blocks, 1 MiB examined text, 20 results and 24,000 UTF-8 bytes of source rows.
Document cursors cover later windows. Incomplete/denied/oversized data and result
budgets report partial results; ambiguous legacy references are withheld and
reported. Cursor paging does not resume within an oversized document, and these
limits do not bound the host's initial full-snapshot materialization. Keep that
distinction in the pressure/performance qualification; do not claim exhaustive
search from an empty partial response.

The diagram consumer accepts up to 12 labeled nodes and 16 directed edges, maps
keys safely, lays out native shapes around the viewport and optionally attaches an
unlocked native shape. It returns an inert `AIEditPlan`; host confirmation alone
applies it. Its labels/schemas/geometry/references are bounded and checked before
any insertion. Native plans remain native AFFiNE objects, not Excalidraw bitmaps.

Evidence: `consumers-02.log` passes 27 focused consumer tests;
`read-permission-02.log` passes six permission/cancellation/timeout tests;
`consumers-host-02.log` passes two actual Block index/host registry tests;
`backlinks-packed-01.log` repeats them using the packed renderer and manifest.
`consumers-regression-01.log` passes three prior real-host consumers. Full current
runs: `host-12.log` (263), `sdk-08.log` (162), `kit-08.log` (10),
`parity-08.log` (91 PluginContext methods). `consumers-types-02.log` and
`backlinks-host-types-01.log` pass. Counts overlap; do not sum focused and full runs.
The test kit now exposes `setReadable` for deterministic read-permission changes.
Fork CI runs the source and packed AI consumer tests; its SDK pin still needs the
final committed SDK revision before release CI can be qualified.

Final checkpoint checks: `consumers-types-03.log`, `consumers-host-types-02.log`,
`consumers-host-03.log`, `permissions-seams-01.log` (41 focused permission/seam
tests), `consumers-lint-01.log` and `consumers-host-lint-03.log` pass. The initial
fork lint found a test's `Error()` call without `new`; that call is corrected.
`git diff --check` passes in both worktrees. Source is durably archived as
`source-20261222T015010Z.tar.gz`, SHA-256
`c3063da6d61202fac64b9aeb82310ed9b85822379271476dd784da95d1693a04`.
All checkpoint test handles completed; there is no active test wait to resume.

`diagram-browser-04.log` passes Chromium and WebKit using the real external tool
module, host/Canvas API, native shape/connector models and trusted review dialog.
It covers rejection, cancellation, read-only discovery, native locked endpoints,
an endpoint locked after review opens, successful attachment, one-step Undo/Redo,
persistence and peer values with no page errors. Screenshots in `canvas-browser/`
were inspected. The shell is still a fixture, not a complete AFFiNE canvas renderer,
live chat/provider, group-lock interaction, Android or peer-render timing test.
`diagram-browser-02.log` caught the fixture writing a nonexistent `locked` field;
it now calls native `lock()/unlock()`. Run 03 correctly found Apply already disabled
after invalidation; run 04 asserts proactive stale state rather than attempting to
force a disabled button. Neither required a product bypass.

`consumers-build-02.log` builds the five base plugins. `diagram-package-01.log`
builds/validates the separate Excalidraw addon package with its frame assets and
notices: 21 files, 3,103,553 ZIP bytes, SHA-256
`6c4d1c8dc01e69ab8d576c0c4d4677618164bcece799ef3a260d614fbe8c230d`.
It lives in `/dev/shm/ba-ai/consumer-packages`, not a published catalog. These
development packages do not qualify the final four release artifacts.

Reproduce the diagram consumer fixture:

```bash
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  node verification/ai/canvas-browser.mjs /dev/shm/ba-ai/affine /dev/shm/ba-ai/extensions --consumer
cd /dev/shm/ba-ai/extensions
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH npm run test:ai
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH node test/integration/ai.mjs ../affine --packed
```

Next: native backend rebuild, real model/client/server round trips, Android chat,
and full marketplace action-update qualification. Then complete every combined
release, upgrade, failure, performance and operations gate below. Production and
Cortex remain untouched.

## Test-kit and shared mobile chat checkpoint

The preceding status-only turn was not implementation progress. The resumed work
verified stopped local runners, retained their failed logs, fixed mobile issues,
and advanced actual client/backend builds. No commits or production changes.

The external test kit now drives the actual host registry, proposal manager and
text edit adapter through `editor.tools`: discovery/invocation, review, test-only
approval/rejection, cancellation and scope invalidation. The test driver is not
part of the production PluginContext approval surface. Signed-in fixture identity,
Undo/Redo, Yjs peers, stale source/selection/revision, read/write denial, expiry,
offline/disposal and all-batch validation are covered. Cleanup drops callbacks.
`kit-12.log` passes 26 tests; `kit-packed-02.log` installs the packed API/test-kit
into a separate author directory, typechecks their published declarations and
passes 16 tool/proposal tests. `sdk-09.log` passes 162 tests and
`kit-host-regression-01.log` passes three existing consumers. Initial offline npm
installation failed on an uncached dependency; the normal clean install passed.
Plugin-only upgrade/rollback cases here use fixture module factories. They do not
replace the required actual full-client marketplace action-update workflow.

Mobile document chat now lazily mounts the same EditorChatPanel, AIChatRuntime,
request service and DelegatedEditorHost as desktop. Android's separate native AI
Activity launcher is suppressed in favor of this same-WebView chat, preserving
the editor lease. The native Android renderer/emulator still needs qualification;
no Kotlin/DEX changes or iOS release claims. The button follows AI/trash/editor
state; document/editor changes unmount the chat. The mobile layout observes its
actual width, safe-area/keyboard height, and avoids desktop-only auto-resizing.

Browser review exposed a real integration issue: `showModal()` made existing
body-mounted Lit menus inert. The chat is now a native non-modal dialog in the
normal overlay layer. It temporarily makes existing background siblings inert,
restores their state and opening focus on close, and leaves newly opened menu and
confirmation portals usable. A generic mobile-back observer closes nested native
plugin review dialogs before their underlying chat and honors cancel prevention.
The keyboard fixture verifies IME/repeated Escape suppression, trusted native
review dismissal, RTL, simulated keyboard insets and child teardown.
`mobile-browser-07.log` reproduces the blocked-menu problem;
`mobile-browser-08.log` passes Chromium and WebKit using real container CSS, host
review and Lit portal code. Earlier fixture failures also caught asynchronous
native close/passive React cleanup timing; assertions now await those effects.

Shared chat menus now close immediately on disconnection. Pending history loads
retain their own AbortController, so dismissing the menu cannot dereference a
cleared controller or reopen a late portal. Full-client testing also found that
failed initial history requests left the UI permanently loading. Initialization
now resolves into a retryable draft error, ignores late scope/disposal failures,
and invalidates stale history work before additional requests/publication. The
empty-history UI shows a localized, keyboard-accessible retry without raw provider
details. Existing normal generation/non-AI workflows remain in place.

Evidence: `mobile-lifecycle-02.log` (67 tests), `mobile-lifecycle-03.log` (49 tests)
and `mobile-runtime-regression-01.log` (108 tests across 11 files); these overlap.
`host-13.log` passes all 263 host tests. `mobile-types-06.log`,
`mobile-lint-05.log`, changed-file formatting and both worktree whitespace checks
pass. `mobile-i18n-01.log` regenerates and builds the localization declarations.

The **actual production-mode mobile bundle**, not only a component fixture, builds
as development identity `aiwork002` in `build-mobile-02.log` (existing asset-size
warnings remain). `mobile-app-04.log` passes Chromium/Pixel and WebKit/iPhone:
shared chat mount, unavailable-history retry, live preference/history menus,
teardown, RTL, disabling AI and unchanged local document content, zero page errors.
Screenshots in `mobile-app-browser/` were inspected. The browser intercepts a
reserved HTTPS origin; all backend calls deliberately return unavailable results.
No live provider, signed-in tool call, native Android or screen-reader result is
claimed. Earlier `mobile-app-01/02.log` failures were fixture navigation/selectors
for the real full-screen preference menu, not product workarounds.

Reproduce the full mobile smoke after the corresponding development build:

```bash
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH BA_AI_BUILD=aiwork002 \
  node verification/ai/mobile-app-browser.mjs /dev/shm/ba-ai/affine
```

Source checkpoint: `source-20261222T022855Z.tar.gz`, SHA-256
`43dbc333c6db3f456cfe5acd52f19efe0c0211384b0d7b8ea4f3a92d6a9f4474`.
Development build names are explicitly not Git commits or final release identities.
All four development renderers now build: `build-mobile-02.log`,
`build-android-01.log`, `build-web-01.log`, `build-electron-01.log` (stable desktop).
Each HTML entry identifies `aiwork002`; artifact inventory checks are recorded in
`renderer-identities-01.log`. These are not signed APK/Linux packages or final
commit-pinned release builds. The existing owned Android emulator is still live
at the handoff's directory/port, but its app and data have not been replaced.

Accessibility work beyond the tested retry/review surfaces advanced in the next
checkpoint below. History rows/tabs, popup focus and failure presentation,
menu/back behavior, real virtual keyboards and broader Orca workflows remain
open. The global native-dialog observer also needs pressure/performance
qualification. Do not equate browser smoke or screenshots with those gates.

## Native/backend build checkpoint

`build-native.sh` stages only the current Rust workspace source into a newly owned
build directory, hashes the archive/prompt, installs the exact pinned Rust 1.97.1
toolchain without changing the default, and runs a six-job, locked release build.
Completed job: `root@192.168.186.149`, directory
`/dev/shm/ba-ai-native.eIYFBv0J`, launcher PID `2506834`.
Record: `native-build-20261222T022158Z.txt`; source archive SHA-256
`015f6b63488edfe43ae1451b2188ce0ad1a497a633797b329d71c26c16e45168`;
prompt SHA-256 `2e324097fb0eb9e1f178d3364f2b523aab1d7a4ac98786ba4cf3ef477160ab08`.
The build completed with exit 0 after 21m 41s. Completion and full compiler logs
are in `native-complete-01.log` and `native-build-01.log`; do not restart it as if
the old PID were still running. No running application service has been replaced.
The copied development addon is `/tmp/opencode/ba-ai-runtime-v1/server-native-ai.node`,
SHA-256 `09452470f4ef9d1840ccf68449de1b75cfb50f42015d0bb81f1d954a22bb9fdb`.

`native-prompts.mjs` verifies compiled exported prompt configs against source,
including both plugin tools and fresh/existing-conversation rendering. The first
negative-control attempt missed the native catalog's intentional removal of
`reasoningEffort`; the corrected `native-prompts-old-02.log` rejects the old addon
specifically because the plugin tools are absent. Run it on the rebuilt addon
before using any subsequently rebuilt artifact for server/tool qualification.
`native-prompts-02.log` passes against this development addon: all 64 exported
configs match source, both plugin tools are present, new prompts render, and a
three-turn existing conversation retains its history/follow-up. The first
positive test incorrectly treated a lone user turn as an existing conversation;
native rendering intentionally wraps that first request in the user template.
The corrected fixture checks actual multi-turn behavior rather than removing
the history-preservation assertion. No native implementation workaround was made.
The 88 exported names match the previous addon. The active scratch checkout's
generated `server-native.x64.node` symlink now uses this new addon; the old addon
and baseline checkouts remain untouched. `backend-native-01.log` passes all 18
backend boundary tests with the new binding. These are not live-provider tests.

The standard backend bundle in `build-server-01.log` fails because the local
checkout lacks ARM64/ARMv7 native artifacts expected by the multi-architecture
upstream packaging path. No fake architecture binaries or stubs were installed.
The supported bundler `forceExternal` option produces an integration-only server
bundle in `packages/backend/server/dist-ai` (`build-server-integration-01.log`).
It requires the separately verified candidate `@affine/server-native` package at
runtime. This does not qualify the standard release backend build or image.

Read-only inspection of the owned disposable test server found zero Copilot app
configuration rows, zero workspace BYOK rows, no provider environment variable
names and no config mounts (`test-provider-inventory-01.log`). A test account/
provider configuration reference was requested asynchronously; no secrets were
printed and no provider/account settings were changed. Other release work remains
available; the goal is not blocked or complete.

The build process also has neither official public-key build input configured
(`native-progress-02.log`). Source inspection confirms that the native build
omits bundled community/commercial verification material when those inputs are
absent. Thus this build can test prompt exports but cannot establish production
entitlement/license parity. Approved `AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY` and
`AFFINE_PRO_PUBLIC_KEY` input references were requested separately. Do not bypass
license validation, invent keys, extract protected material, or deploy this
development addon as a replacement for the licensed production artifact.

## Keyboard and screen-reader checkpoint

Primary chat toolbar actions now use native buttons with localized accessible
names, pin state and actual disabled state. The composer labels its message,
send, Stop and quote-removal controls; the textarea and history failure text use
automatic text direction. Quote removal is no longer hover-only. Context and
preference buttons are named, retry/error actions use native buttons, and the
mobile primary actions have at least 44×44 CSS-pixel targets. A Stop regression
also exposed reporting through a disposed/uninitialized global request service;
optional action reporting now checks service availability without interrupting
the runtime's actual cancellation.

`accessibility-tests-02.log` passes 19 focused tests; the broader
`accessibility-runtime-01.log` passes 110 tests across 11 files (overlapping
counts). `accessibility-types-01.log`, `accessibility-lint-01.log`, formatting,
localization generation/declarations and both whitespace checks pass. The first
focused run retained in `accessibility-tests-01.log` reproduces the Stop reporting
exception rather than concealing it behind a test-only request-service stub.

`build-mobile-03.log` builds development identity `aiwork003`.
`accessibility-browser-01.log` passes the full actual mobile app in Chromium and
WebKit: named controls, Enter activation, disabled pin, automatic input direction,
44-pixel targets, menus/teardown, unavailable-history retry and unchanged document
content with AI disabled. The other three renderer builds are still `aiwork002`
and must be rebuilt for this source before final release qualification.

`run-orca.sh` runs real Orca and headed Chromium in isolated DBus/Xvfb/xfwm4,
using private settings/runtime directories and a dummy Speech Dispatcher output
with ALSA's null device. `orca-05.log` completes with exit 0 and checks ordered,
actual `SPEECH OUTPUT:` announcements for AFFiNE AI, Retry button, Message to AI
entry, Send message button, AI preferences button and Chat history button.
The headed binary is the installed Chrome for Testing **161.0.8219.4**, distinct
from Playwright's headless Chromium. Screenshots in `orca-05/browser/` were
inspected. This verifies screen-reader announcement text, not audible synthesis,
live-provider Stop, populated history navigation or all plugin/accessibility flows.

The harness retains its failures: 01 lacked a headed browser in the isolated
cache and needed bounded process cleanup; 02 lacked a usable speech audio sink;
03 tried reading Orca's buffered debug file before shutdown; 04 had an overly
broad history matcher and failed to remove a live document-portal FUSE mount.
The final verifier checks role-bearing phrases after Orca closes its log, waits
for history initialization before focusing that control, unmounts only its owned
portal mount and cleans all owned processes. Do not count the earlier runs as
passes. No user desktop settings were changed; production and Cortex were not accessed.

Historical command for that checkpoint; the current harness uses `aiwork008`
and the expanded checks in the next section:

```bash
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH BA_AI_BUILD=aiwork003 \
  BA_CHROMIUM_PATH=/home/null/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome \
  bash verification/ai/run-orca.sh /dev/shm/ba-ai/affine NEW-UNIQUE-LABEL
```

Source checkpoint: `source-20261222T024916Z.tar.gz`, SHA-256
`7662c7c8c5bf19f00f7b2b0391f9304c1a0f326a8de8e718f6b58b57b31c56d1`.
Root verification scripts/logs persist separately. All local runners and the
native build were terminal. Findings at that checkpoint included click-only
history rows/session tabs, keyboard focus inside popup history, and the popup's
failure state appearing as empty history despite a failed request. Those are
addressed in the next checkpoint without narrowing the release gates. Approved live
provider/account and licensing public-key references remain requested; other
meaningful release work is available, so the goal stays active, not blocked.

## History, scope and disconnected-editor checkpoint

The preceding answer about AI calling plugins was status-only, not goal progress.
This continuation rechecked the active worktrees and made implementation and
verification progress. It does not complete the combined release.

The history popup opens before its request completes, subscribes to runtime
updates and distinguishes loading, empty success and sanitized failure with
Retry. Current/recent requests receive an AbortSignal all the way through the
request service and GraphQL client. Closing, disconnecting, replacing/resetting
the runtime or disposing it cancels pending work and prevents late publication
or follow-up requests. Superseded refreshes are cancelled as well. A transport's
own timeout must throw; only a caller-aborted request may return an ignored empty
list. Otherwise timeout previously masqueraded as successful empty history.

History rows, document links, deletion and session-tab selection now use separate
native buttons with localized labels, current state, RTL-friendly text and mobile
touch targets. The named popup moves focus inside, handles Escape without closing
its parent chat, restores trigger focus and retains focus across Retry. Closing
an active session tab restores focus to its replacement. Its visual back layer
uses the existing ModalConfigContext/MobileBackCoordinator bridge, not a second
mobile navigation implementation. Real coordinator unit coverage verifies that
system Back closes history before chat; this is not native Android qualification.

Runtime scope guards invalidate pending confirmations and late session creation,
pin and deletion results after account reinitialization or disposal. Successful
deletion removes history rows and invalidates any refresh that could restore
them. A failed unpin no longer proceeds with switching. The toolbar tooltip is
removed while history is open; otherwise its portal could intercept the mobile
Close button in RTL layout.

Populated-session browser checks also exposed an unhandled RxJS error when the
delegated editor's realtime subscription is unauthenticated. The host now handles
terminal subscription errors, cancels tools/proposals, tears down listeners and
stops lease renewal, and rejects synchronization with a generic connection error.
The request service discards failed editor instances so the next activation can
create a fresh one. Background connection diagnostics omit raw errors.

Current evidence:

- `history-runtime-05.log`: 122 frontend regression tests across 11 files pass.
  This is the selected AI runtime/chat/mobile-back suite, not all core tests.
- `history-types-06.log`, `history-lint-08.log` and
  `history-format-check-02.log`: core types, strict 16-file lint and formatting pass.
  Both worktree whitespace checks and verification-script syntax checks pass.
- `host-14.log`: 263 host tests; the SDK rerun in `sdk-08.log`: 162 tests;
  `backend-native-02.log`: 18 backend boundary tests pass with the development
  native addon. The SDK rerun refreshed that earlier successful log; `sdk-09.log`
  remains the earlier SDK checkpoint. Counts overlap previous runs.
- `build-mobile-08.log`: development identity `aiwork008`. The other three
  renderers remain `aiwork002` and need rebuilding; none is a final pinned package.
- `history-browser-04.log` and `history-browser-05.log`: the actual mobile app
  passes Chromium 145.0.7632.6 and WebKit 26.0. Checks include failure/retry,
  automatic popup focus, Escape/restoration, populated native keyboard navigation,
  tab-close focus, 44-pixel targets, RTL bounds, an observed transport abort while
  closing chat, teardown and unchanged document data with AI disabled. History
  responses are synthetic GraphQL data; the model/backend/account round trip is
  still unverified. Both runs report zero page errors. Screenshots were inspected;
  `history-paint-01.log` also captures live and animation-disabled Chromium frames.
- `orca-history-03.log`: ten ordered actual Orca speech outputs pass against
  headed Chromium 161.0.8219.4. They cover primary controls, the collapsed history
  trigger, popup name/loading context, Close, Retry and a populated history button.
  Orca does not literally speak "dialog" for this popup; DOM role/focus checks
  separately verify that semantic. The dummy audio sink proves announcement text,
  not audible synthesis or all plugin workflows.

Failures remain available: `history-tests-01.log` and `history-types-01.log`
identified outdated/incomplete fixtures; `history-lint-01.log` used ESLint instead
of this checkout's Oxlint configuration. `history-runtime-02.log` used Happy DOM's
incorrect shadow-root `:focus` match; checking the actual ShadowRoot.activeElement
and real-browser focus passes. `history-browser-01.log` exposed button-specific
CSS overriding touch widths, 02 exposed the blocking tooltip, and 03 exposed
unauthenticated realtime errors. `orca-history-01.log` expected the old button
wording and a literal dialog role; actual speech included "collapsed button" and
the popup name/status. Run 02 passed speech assertions but its direct-redirection
log lost the trailing marker to late child output. Run 03 pipes output through
`tee`, waits for EOF, then appends the exit marker; it ends with `exit 0`.

Reproduce the latest browser checks with Node 22:

```bash
export PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH
BA_AI_BUILD=aiwork008 BA_AI_OUTPUT_DIR=/path/to/new/evidence \
  node verification/ai/mobile-app-browser.mjs /dev/shm/ba-ai/affine
BA_AI_BUILD=aiwork008 \
  BA_CHROMIUM_PATH=/home/null/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome \
  bash verification/ai/run-orca.sh /dev/shm/ba-ai/affine NEW-UNIQUE-LABEL
```

Source checkpoint: `source-20261222T031658Z.tar.gz`, SHA-256
`e5a9e1158728885edbc6156b359572639baf0f74d4f88b78523da153a4a379b4`.
`source-current-history-01.log` verifies all 129 archived source files against
the current worktrees, including changed-file membership and base commits.
Root harnesses/logs persist separately. All checkpoint runners are terminal;
owned Orca processes, scratch directories and portal mounts were cleaned up.
No production changes, publication, model/account configuration changes, commits
or Cortex access occurred.

Continue the full handoff: native Android shared-chat/IME and plugin workflows,
remaining chat action/initialization cancellation review, real provider/tool
round trips, full native-canvas/marketplace-update validation, clean final builds,
upgrade/CI replay, performance, rollback and deployment/download gates. In
particular, initial history loading uses a separate session-strategy path from
popup refresh and needs its own transport-cancellation audit; popup coverage does
not establish that path. Approved provider/account and native public-key build
inputs are still requested. There is meaningful work available without them;
the complete goal remains active, not blocked or achieved.

## Native Android inset checkpoint — in progress

The preceding history/accessibility goal turn was progress. This turn moved to
native Android rather than treating mobile-browser checks as device evidence.
The original `.149` emulator `emulator-5586`, ADB 5169, app and stored fixtures
were left intact. A separate owned emulator was created on that authorized host:

- Stage `/dev/shm/ba-ai-android.UpjqcLKx`, UID 54872, emulator PID `2688988`.
- Serial `emulator-5588`, isolated ADB server 5171. Temporary local forwarding
  uses loopback 15171 and is closed by `android-check.sh` after each run.
- Android 16, WebView 133.0.6943.137, two CPU cores, 2048 MiB RAM, 4 KiB pages,
  ARM64 translation via `libndk_translation.so`, airplane mode enabled.
- Ownership record `android-stage-20261222T032316Z.txt`; inventory, setup, boot,
  upload and install logs have the `android-` prefix in this directory.

`build-android-02.log` and `android-cap-copy-01.log` built/copied `aiwork008`.
`android-package-01.log` / `.json` verify 1082 assets and 31 unchanged debug
DEX/native files against the original debug shell. Its temporary signed APK is
`/dev/shm/ba-ai-apk.l8giGayU/aiwork008-debug.apk`, SHA-256
`584141eb115b743c635262bb19ea5cdb6be3934b44f57d217b6c6c947f1a9780`.
The uploaded copy is in the new emulator's `home/` directory. This is debug
versionCode 1 with disposable signing and 4 KiB ZIP alignment, not a release
artifact or signed in-place upgrade test. Permanent signing material was not used.

The actual app opens the shared chat with native document storage offline
(`android-chat-01.log` / `android-chat-02.log`). A real ADB touch, rather than a
CDP mouse click, opens the visible Gboard keyboard. It exposes a product defect:
the native IME starts at screen pixel 1002 while the composer ends at 1392; the
WebView incorrectly remains 800 CSS pixels high. The status/gesture bars also
overlap the fixed chat surface. `android-chat-negative-02.log` fails explicitly
on this coverage check and saves the screenshot and native inset values. The
earlier negative-01 failed to locate the accessibility WebView because its
resource-id disappears when Chromium exposes the DOM; the harness now matches
its actual native class/package instead. Neither negative run is a pass.

Root cause: `MainActivity.onCreate` installs a decor-view inset listener after
Capacitor SystemBars installs its own. That replaces the listener responsible for
native IME padding and CSS safe-area publication. MainActivity now reads current
navigation-bar insets on demand instead of replacing that listener; the theme
plugin dispatches that view access onto the main thread. The new
`SystemBarInsetsTest` instrumentation regression dispatches shown/hidden IME
insets through the real activity. The chat CSS also follows the existing native
`--safe-area-inset-*` variables with browser `env()` fallbacks. Do not paper over
this native defect by subtracting keyboard height twice in JavaScript.

`android-insets-runtime-01.log` passes 122 frontend tests; core types and CSS
lint/format checks pass in `android-insets-types-01.log` and
`android-insets-style-01.log`. These do not validate the Kotlin fix.
`build-android-03.log` / `android-cap-copy-02.log` build renderer `aiwork009`.
The old debug-shell repacker now correctly rejects this modified native source;
a new native APK is required before positive IME or Back-order claims.

Native rebuild staging is preserved on `root@192.168.186.59` at
`/dev/shm/ba-ai-android-build.Jm5z1eW2` (ownership project
`betteraffine-ai-android-build`). The local uploader (tool session 59593, shell
PID 1177756) completed successfully; see `android-native-stage-01.log` and
`android-native-build-20261222T033534Z.txt`. Initial launcher **928891** is
terminal/missing. SDK/NDK installation completed;
`android-native-progress-01.log` and `android-native-progress-02.log` record live
process checks from that earlier run. `android-native-first-result.log` records
the actual Gradle failure: excluding `cargoBuild` entirely leaves AGP's generated
source-directory provider referring to an unexecuted task. The first launcher
also could not write its exit marker because its stage parent was root-owned.
The missing PID and explicit failure log establish that run as stopped; a
missing exit file alone would not have done so. The stage and helper permissions
are now corrected (`android-native-stage-permissions-01.log`).

Second launcher **930466** (UID 54872) is terminal with `stage/exit-code-02=1`.
Gradle removed the prepopulated generated JNI output before its task ran. The
development init script now verifies unchanged JNI from an immutable input in
`home/prebuilt`, then copies it into the generated output during that task.
It also verifies the generated bindings and explicitly logs that no Rust
compilation is performed. All failed logs remain preserved.
Third launcher **930910** is terminal with `stage/exit-code-03=0`:
`android-native-completion-03.log` records 210 Gradle tasks and eight passing
native JVM tests, with no failures, errors or skips. Kotlin/Java app and
instrumentation compilation passed. The full log is retained as
`android-native-build-03.log`, with staged source identities in
`android-native-source-files-03.sha256`. Do not restart these completed jobs.
The main-thread theme-plugin adjustment was copied into the same owned stage
only after the first run was verified terminal. The second run includes it;
its staged source hash is recorded in the restart log. No source was changed
underneath a running Gradle job.

The development build recompiles Android Kotlin/Java and tests, reusing only
the verified unchanged ARM64 Rust JNI plus matching generated bindings. The
helper refuses that reuse if mobile Rust/native source or Cargo.lock differs
from the V11 reference. It requests official SDK 36/build-tools 36.0.0/NDK
27.0.12077973 through sdkmanager, with fresh stage-local settings and debug keys.
This remains separate from final clean reproducibility/release qualification.

The rebuilt debug APK is SHA-256
`3ff1497e2cbb40f1aba5db88b10ab22c32001c3523caf99fd2b3293e8dbeae31`;
its instrumentation APK is
`24ebcfe3ca5537aa7ecb4e7a0d6252590a83e486850ddd038a4b1c00f816ec93`.
`android-native-artifacts-01.log` verifies versionCode 6, ARM64, valid matching
temporary debug signatures, unchanged native libraries, 16 KiB ELF/ZIP alignment
and zero bundled plugin manifests. `android-native-asset-parity-01.log` verifies
all 1081 assets against staged source (only `.gitignore` is excluded).
Both uploads are verified in `android-native-upload-01.log`.
`android-native-install-02.log` confirms successful installation and launch on
the new disposable emulator only. Replacing its earlier temporary signer
required uninstalling that disposable app; this is not signed-upgrade evidence.
The original comparison emulator/app remains untouched.

The extended `android-chat.mjs` contains native Gboard typing, long-press
selection, keyboard → history → chat Back ordering and draft-preservation checks.
Those later steps subsequently pass on `aiwork010`, as detailed below. The
baseline correctly stopped at the overlap assertion. Complete native plugin
workflows, 24-PNG export, private-store
eviction/recovery and the final signed upgrade/alignment checks. Installing the
new signer may require replacing only this new disposable test app; never
uninstall or reset the original emulator's app or the production installation.

Earlier source checkpoint `source-20261222T034456Z.tar.gz`, SHA-256
`d59047564fee8ad67abf85dc0279d441e79d5a16372bd8871ee3662046882414`, preserves
the native fix/test, main-thread callback and CSS change. Earlier snapshot
`source-20261222T033536Z.tar.gz` (SHA-256
`d440a1e004dcefaf14e572b108b49f2f6927b2bd95b4add0af7b9b0d66424ffb`) predates
the thread adjustment. Root harnesses persist separately. Mobile
remains `aiwork008`; web/Electron remain `aiwork002`. No production, catalog,
download, account/provider configuration, permanent signing or Cortex changes
occurred. Full provider/backend, upgrade, release and operations gates remain
open; the goal is active and not blocked or complete.

### Native composition follow-up

`android-insets-device-02.log` passes `SystemBarInsetsTest` on the real rebuilt
activity. The earlier device-01 log is incomplete, not a pass: an ADB shell
command consumed the runner's script stdin. Subsequent runner scripts redirect
individual ADB commands from `/dev/null` and verify explicit test counts.

`android-chat-03.log` verifies native storage/offline operation and the fixed
geometry: the WebView shrinks to 477 CSS pixels with visible Gboard starting at
physical pixel 1002, and the textarea stays above it. Real Gboard taps type
`Hello `, but the test fails its required trusted-composition assertion.
`android-chat-inspect-01.log` captures only trusted `insertText` events, with no
composition events. This prompted the input-wrapper audit below, but is not
by itself proof of a product composition failure or a passing composition test.

`AffineInputConnection` applied its rich-text composition-to-commit workaround
to all WebView inputs, including the AI textarea. The fix gates the workaround
on the existing rich-text focus signal, preserves native composition/selection/
deletion for ordinary inputs and clears replay state when focus changes.
`AffineInputConnectionTest` adds native instrumentation for transparent
forwarding (including Unicode and cursor arguments) and editor → textarea →
editor transitions. Existing rich-text behavior remains enabled while focused.
Native build 04 (PID 932153) completed successfully, including eight JVM tests.
Its debug APK is `9c562acf0613482f9c775748eb57dfa94a3d142468e72a848770f86e75887985`;
its test APK is `65a13f368c91dba445750f25107f5ae36af0f6ac29160c2374e255bd0803fb11`.
`android-native-artifacts-03.log` verifies 1081 renderer assets; artifact-02
verified signatures/ZIP alignment but then failed an overly broad source-path
check for Capacitor's separately merged `native-bridge.js`. It is not a full pass.
`android-native-install-03.log` records in-place update of the disposable debug
app with its original first-install time preserved. `android-instrumentation-01.log`
passes all 17 native tests: two input-wrapper, two Back dispatcher, one JNI
interop, one inset and eleven synthetic-endpoint auth lifecycle cases.

`android-chat-04.log` still fails the Gboard composition-event expectation.
Explicitly disabling the rich-text focus signal in diagnostic-only
`android-chat-inspect-02.log` does not change Gboard's direct `insertText`
behavior. Therefore the Gboard failure alone does not establish that the wrapper
caused those particular events. The wrapper's unconditional composition rewrite
is independently reproduced by its native method regression and remains fixed.
The keyboard test now asserts trusted real typing and reports the observed
composition count without claiming composition occurred. A separate
`NativeTextCompositionTest` drives the actual WebView's native InputConnection
with composing/replacement/commit operations and requires trusted DOM composition
events and exact Unicode text. It uses a temporary plain textarea, not a mock
InputConnection or synthetic DOM composition. The corrected test subsequently
passes as detailed below.
[Android's InputConnection contract](https://developer.android.com/reference/android/view/inputmethod/InputConnection)
distinguishes committed text from composing text; ordinary English key taps
must not be treated as proof that the keyboard requested composition.

Native build 05 (PID 933086) completed successfully and added that test only.
Its test APK SHA is `330983ad522aae4662190af582816da17b8870c64df2901b5414acbe1719adb9`.
Snapshot `source-20261222T040109Z.tar.gz`, SHA-256
`12f65058d68d1ff5c7db9feb917772a4425c50032e11b767126c70e4fd531b53`, preserves
the input-wrapper fix and its first regressions, but predates the new actual
WebView composition test. Root harnesses/logs persist separately.

### Native draft and input validation

`android-chat-05.log` passes native Gboard typing, long-press selection and Back
ordering, then exposes a real draft bug: reopening drops trailing whitespace.
The shared composer trimmed text before persisting it. It now stores the exact
input while retaining trimmed emptiness checks. Three regressions cover trailing
spaces, indented/multiline text and whitespace-only drafts. Evidence:
`android-draft-tests-01.log` (26 tests), `android-draft-runtime-01.log` (116 tests,
nine files), `android-back-runtime-01.log` (28 tests, three files, overlapping
native-dialog coverage), plus successful core types and strict lint/format logs.

`build-android-04.log` / `android-cap-copy-03.log` build renderer **aiwork010**.
Native build 06 (PID 933705) is terminal zero. Current debug APK SHA-256 is
`1469a7ce698bc547c3d5ed3a01dba6e29f74256efdebe263a5acd02ca0080c2e`;
its then-current test APK is
`721ac867bf214cb0b32607a8d8e8360ec261a473cfc105d00a7b690a70da77ef`.
Asset parity, temporary signatures/ZIP alignment, transfer and in-place disposable
debug update pass in `android-native-artifacts-04.log`,
`android-native-signatures-01.log`, `android-native-upload-04.log` and
`android-native-install-04.log`. The original debug first-install time is unchanged.

**`android-chat-06.log` passes the complete chat device fixture on aiwork010**:
native storage offline, unobscured input, real Gboard typing, native long-press
word selection, keyboard → history → chat native Back order, unchanged original
document, restored interactivity and exact draft preservation, with zero page
errors. Its explicit `trustedCompositionEvents: 0` is not a composition pass.
No live provider was used. `android-editor-02.log` passes real Gboard text entry,
deletion, native selection and selection deletion in an actual BlockSuite
paragraph on aiwork009; it removes only its appended synthetic paragraph and
verifies restoration of the original document. Editor-01 was a fixture-startup
failure, not a pass. **`android-editor-03.log` repeats and passes the same complete
editor fixture on aiwork010**, including original-document restoration.

`android-native-composition-01.log` / `-02.log` fail only the requirement that
the ending composition event have `isTrusted=true`: native input preserves
`ni` → `你好`, and start/update/composing-input events are trusted, but WebView
133.0.6943.137 emits the native end event as untrusted. The raw event sequence
is retained in composition-02. `android-webview-composition-source-01.log`
confirms the matching Chromium source uses a scoped event queue for
[composition end](https://chromium.googlesource.com/chromium/src/+/133.0.6943.137/third_party/blink/renderer/core/editing/ime/input_method_controller.cc),
unlike the normal dispatch path that marks events trusted. This is not a reason
to relax approval-event validation. The native composition test now requires
the exact end payload and a subsequent trusted non-composing space insertion,
alongside trusted start/composing-input events and exact Unicode preservation.
Native build 07 (PID 934437) is terminal zero; `android-native-completion-07.log`
and the full `android-native-build-07.log` record that test-only rebuild.
Its test APK SHA is `753968908cc65367ad293c9a290532de1fd0c0856641ed6b4e644b8bf6d7dc51`;
the app remains byte-identical to build 06. Upload-05 verifies the transfer.
**`android-instrumentation-02.log` passes all 18 native tests on that installed
pair**, including the corrected actual-WebView composition check. The test drives
native InputConnection calls on the connection's handler thread; it does not
claim a Chinese-keyboard layout, actual AI generation or a physical-device test.

Snapshot `source-20261222T041115Z.tar.gz`, SHA-256
`b255f4ac630843c5a2739f111c0d4be9828ef708ab2bc3d4f1fc76e3e6f42c36`, preserves
the draft fix and native changes through build 06, but predates the final
composition assertion adjustment. Final release/provider/upgrade/deployment
gates remain open; no production, permanent-signing, publication or Cortex access.

Latest source checkpoint **`source-20261222T041458Z.tar.gz`**, SHA-256
`7cde3ede28ec106206e25073d77d3ad1e15fbddd87f5743e2e32b7d5e2223b5a`, includes
all current changes. `source-current-android-01.log` verifies exact archived
membership/content for all 136 source files (103 fork, 33 SDK), plus both base
commits and branches. `android-harness-check-01.log` passes harness syntax and
fork whitespace checks. `android-original-preserved-02.log` rechecks the original
comparison emulator: unchanged versionCode 1, install/update time, app PID 8653
and emulator PID 1981062. No original app/data was reset.

All checkpoint test/build/transfer runners are terminal. Preserve the owned AI
emulator and build stage for subsequent work rather than recreating them.
Android is now aiwork010; mobile remains aiwork008 and web/Electron aiwork002.
Next work still includes native plugin installs/updates, 24-PNG export/cancel/
reopen, private-store eviction/recovery, signed release upgrade, the initial
history transport-cancellation audit, real provider/tool and marketplace-update
round trips, full canvas/peer validation, clean final builds, upstream/CI replay,
performance, rollback and deployment/download gates. Scope and completion
requirements are unchanged; the goal remains active, not blocked or achieved.

## Initial-history cancellation checkpoint

The preceding native Android goal turn was concrete progress. This turn audits
the previously separate initial-session path rather than assuming popup-history
cancellation covers it. `AIRequestService.getSession` and all initial-session
strategies now propagate an AbortSignal through pinned/recent lists and complete
history. Cancellation stops follow-up requests and prevents listed-session
fallbacks from leaking through after abort. Runtime-owned initialization aborts
on disposal, replacement, scope changes and Stop; a synchronous initializing
subscriber can dispose it without leaving an unowned request.

Review also found that direct reinitialization (including account changes) did
not cancel the active stream/editor work or clear pending session creation.
It now does. Pending-session cleanup is identity-guarded so an old completion
cannot clear a newer scope's pending creation. Send/retry recheck their request
identity after asynchronous editor activation, and message-ID/binding callbacks
cannot publish to or reopen a reset/new conversation.

Chat-block peek initialization no longer creates/disposes a temporary runtime
that could cancel another editor's work, nor issues duplicate history requests.
One scoped read supplies metadata and attachments. Detach, reconnection, provider
replacement and account changes abort that read and release subscriptions;
late responses are guarded by block/session/workspace/document identity.
Initial failures are logged without raw server detail. Other peek-view action
and already-loaded scope-transition paths still need the wider lifecycle review.

Evidence so far: `initial-history-tests-01.log` (56 runtime/service tests),
`initial-strategy-tests-01.log` (26 strategy tests), `initial-peek-tests-01.log`
(seven peek tests), `initial-peek-tests-02.log` (91 combined tests) and
`initial-history-tests-02.log` (94 combined tests) pass at their checkpoints.
The first style run failed import order and the promise rule; style-02 passes.
Types-01/02 pass. Added finalization regressions in tests-03 exposed a fixture's
ten-microtask polling limit, not a proven product failure, and types-03 exposed
a missing required retry message ID. Both fixture issues are corrected; the
expanded tests-04 run now passes all 99 tests. Preserve all failed logs.

`build-mobile-06.log` builds aiwork011, but predates the final reset/provider
guards and is not the final checkpoint renderer. The mobile browser fixture now
requires an actual cancelled initial GraphQL request and no follow-up query on
chat dismissal in both Chromium and WebKit. It has not yet been run against the
new source at that earlier checkpoint. Snapshot `source-20261222T042734Z.tar.gz` preserves
the implementation through the first finalization tests; it predates the small
test-fixture correction. No production/provider configuration, publication,
permanent signing or Cortex access occurred. The complete goal remains active.

Current validation advances this checkpoint:

- `initial-history-regressions-01.log`: 188 frontend tests across 13 files pass,
  including all chat/runtime/request tests, peek metadata, composer and mobile
  Back/immersive behavior. `host-15.log` passes 263 host tests and `sdk-10.log`
  passes 162 SDK/plugin tests. These are development tests, not release acceptance.
- Core types-04 and style-03 pass after all source/test fixes.
- `build-mobile-07.log` builds **aiwork012**. `initial-history-browser-01.log`
  passes both Chromium 145.0.7632.6 and WebKit 26.0 with observed initial-history
  transport abort, no follow-up query after dismissal, unchanged documents,
  existing popup/history/keyboard/RTL checks and zero page errors. The model and
  populated history remain synthetic fixtures, not a live-provider round trip.
- `build-android-05.log` / cap-copy-04 build/copy the same aiwork012 revision.
  Native build 08 (PID 935414) is terminal zero. Current debug APK SHA-256 is
  `99be828646155c7baa1cf4a3179e7af6f684cd7cfe75410fae7e7ce94bd46a67`; the native
  test APK remains `753968908cc65367ad293c9a290532de1fd0c0856641ed6b4e644b8bf6d7dc51`.
  Asset parity, temporary signatures/ZIP alignment and upload pass in native
  artifacts-05, signatures-02 and upload-06. Native install-05 passes with the
  disposable debug app's first-install time preserved. `android-chat-07.log`
  passes on aiwork012 with actual initial-request abort, no follow-up query,
  native storage offline, Gboard typing, long-press selection, Back ordering,
  exact draft preservation, unchanged document and zero page errors. Native
  editor/instrumentation reruns also pass: `android-editor-04.log` validates
  real rich-text input/selection/deletion with exact original-document
  restoration, and `android-instrumentation-03.log` passes all 18 native tests
  on the installed aiwork012 APK. The original comparison
  emulator and permanent signing identities remain untouched.
- Earlier archive `source-20261222T042944Z.tar.gz`, SHA-256
  `3a5fccdb1a6938180163c16266515c3da58d3e0da24988dbd87340abd6dcaab4`, is verified
  against all 140 current source files (107 fork, 33 SDK), bases and branches in
  `source-current-initial-01.log`. Root harnesses/logs persist separately.

The wider action-lifecycle review is not finished: non-initial session creation,
message-ID refresh and session mutation transports still need cancellation and
diagnostic auditing, even though stale finalization publication is now guarded.
Already-loaded peek scope transitions also remain to be reviewed. Native plugin,
provider, upgrade and complete release/deployment gates are unchanged and open.
Mobile and Android are now aiwork012; web/Electron remain aiwork002.

A final test-only regression additionally verifies that the single peek history
response restores attachments while retaining saved block text, creates the
correct runtime scope, and disposes that runtime on detach. The expanded ten
peek tests pass in `initial-peek-tests-03.log`; types-05 and style-04 also pass.
Product code is unchanged from the verified aiwork012 builds. Latest source
archive **`source-20261222T043652Z.tar.gz`**, SHA-256
`13e2f2aa00681fbf0268fcbdd545bd2b2d58e993ea98077e1ac1ecfbbc797072`, includes
that regression and all 140 current source files. `source-current-initial-02.log`
verifies exact contents/membership and both base commits/branches.
`android-original-preserved-03.log` confirms the comparison emulator's original
versionCode, install/update time, app PID and emulator process remain unchanged.
All checkpoint test/build/transfer runners are terminal; the owned AI emulator
and native-build stage are deliberately retained for the remaining work.

Continue the full handoff, not only chat polish. Priority open work includes
non-initial transport/error lifecycle auditing (including direct session-object
replacement and finalization ownership), native plugin/update/export/recovery
workflows, actual provider/tool round trips and approved native-server build
inputs, full canvas/peer validation, clean release builds, upstream/CI replay,
performance and complete rollback/deployment/download qualification. No
acceptance marker, commit, publication, production change or Cortex access has
occurred. This turn is progress; the full goal remains active and unfinished.

## Seven-plugin native catalog checkpoint

The immediately preceding conversational answer about AI calling plugins was
status-only, not goal progress. The owned emulator is revalidated live, and native
drawing/export qualification is now running. No Cortex access or production
change is involved.

Current seven-plugin marketplace builds pass twice in `native-market-build-01.log`
and `native-market-build-02.log`. Their indexes and all package/file digests match
byte-for-byte. `native-market-index-01.json` has SHA-256
`a6d6fed5112eebc541b976407b77e50bb9e418762c70331b65a11788339f668e`.
All seven manifests declare SDK 1.0.0, using the same web feed for Android.

`android-plugins-install-01.log` passes on actual Android renderer **aiwork012**:
one explicit server approval, one rejected Flashcards approval with no code
request, seven explicit package approvals with exact revision tokens and AI
permission descriptions, and one explicit Graph reapproval. Dependency-gated
installation, Linked's configuration reload, 16 Excalidraw asset parts, all seven
active packages, offline reload and Graph disable/re-enable pass with zero page
errors. No default/bundled plugins or direct approval injection are used.

The actual marketplace handler runs locally; CDP routes the reserved HTTPS fixture
address to it while the emulator remains in airplane mode. This proves native
client/handler behavior, not public DNS/TLS or production marketplace delivery.
`android-plugins-cold-01.log` verifies actual process force-stop/start
(PID 13079 → 13732), unchanged aiwork012 APK and retained airplane mode.
`android-plugins-offline-01.log` verifies all seven packages restored in that new
process, followed by another reload with an unavailable catalog and no plugin
asset download; zero page errors. The isolated native profile now retains these
seven approved packages at `https://native-plugins-fixture.invalid/web/plugins/`.
Do not rerun the pristine-profile install phase or reset its database.

These are development qualification results, not a live AI provider/tool call,
plugin-only AI update, signed upgrade or release acceptance. Product source is
unchanged from `source-20261222T043652Z.tar.gz`; the new root harnesses and evidence
are durable separately. Native export/drawing/recovery and all wider gates remain
open until their own current-revision evidence passes.

## Native whiteboard and system export checkpoint

`android-whiteboards-04.log` completes the new actual-device harness on aiwork012,
offline on owned serial 5588. It verifies untouched Leave creates nothing,
explicit blank Save/reopen, real ADB touch strokes with trusted touch events,
automatic first-drawing placement, native preview tap, a second shape and live
Leave/reopen in the same native image block with an updated preview source.
The original document paragraphs remain byte-for-byte identical. The platform's
existing experimental Edgeless editing flag was explicitly enabled through its
native settings UI; no default feature flag was silently changed in source.

A synthetic import supplies 24 distinct high-entropy PNG files. Its unpublished
journal survives a renderer reload, the native navigation warning is explicitly
accepted, and the normal Recover draft action restores every image before Save.
This is renderer-reload recovery, not a process crash or native import-picker
test. The normal saved board subsequently opens live with unchanged image IDs,
file IDs, byte hashes and geometry.

Export uses the installed native saver unchanged, wrapped only to observe its
input digest, size and result. Actual Android DocumentsUI cancellation produces
no file, empties the staging directory and leaves the scene editable. A second
native Save writes **4,077,671 bytes**, SHA-256
`12016fc9931398b71e0444606751f905cc843969b886114f5c283a7b1a3d1d8b`, exactly matching
the saver input and all 24 original PNG signatures. DocumentsUI appends `.json`
to `.excalidraw`; the existing importer accepts it. Unsupported Web Share gives
visible, unclipped Export guidance. Zero page errors. Full reports and actual
screenshots are in `android-whiteboards-04/`.

`android-whiteboards-recovery-02.log` separately recovers and exports the earlier
unpublished fixture, also with exact 24-image signatures and zero page errors.
All initial failures remain preserved: workflows-01 assumed the switch wrapper
owned `aria-checked` instead of its native checkbox; workflows-02 waited for a
responsive-hidden success label to be visible; recovery-01 encountered Android's
native navigation confirmation; workflows-03 queried the editor mode before
the editor mounted, leaving the already-selected mode menu open. These harness
errors are corrected, not counted as passed runs or product fixes.

`android-whiteboards.mjs` supports workflows, recovery from a recorded draft,
reopen from a completed report, and scoped private-store eviction. The eviction
mode refuses a database containing any unpublished private records and checks
that only the named Excalidraw database disappears. Native pointer coordinates
include the actual WebView frame, not just CSS pixels times display density.
`android-cold-restart.sh` verifies the exact APK, owned emulator, current process,
empty native-save staging and airplane mode around an actual force-stop/start.
`android-whiteboards-cold-01.log` now passes actual force-stop/start with PID
13732 → 22715 and the aiwork012 APK SHA unchanged.
`android-whiteboards-reopen-01.log` passes three consecutive offline live openings
of the 24-image board, then the native two-shape drawing and independent blank
board. Their native block IDs, preview sources, full shape data and saved export
digest remain identical; zero page errors.

`android-whiteboards-eviction-01.log` now also passes. It deletes only
`affine-plugin-local:["local","ir.abnoos.excalidraw"]`, after verifying the only
remaining key is a collection schema and no unpublished private records remain.
The plugin installation cache and every other IndexedDB database remain present.
After reload, three more live openings of the 24-PNG board, the native drawing
and blank board retain exact image/shape data, native IDs, preview sources and
export digest; zero page errors. This proves saved-board independence from the
private journal, not recovery of unpublished data after its sole copy is deleted.
`native-workflow-audit-01.log` cross-checks the four successful reports, terminal
log markers, 24 distinct image hashes, two shapes, unchanged exported bytes,
database membership and current harness digests.

Reproduce from the workspace root with a unique output directory/log:

```bash
export BA_ANDROID_STAGE=/dev/shm/ba-ai-android.UpjqcLKx
export BA_AI_BUILD=aiwork012
export BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-output-name>"
bash verification/ai/android-check.sh /dev/shm/ba-ai/affine android-whiteboards.mjs
```

The workflows phase requires the approved seven-plugin test profile and enabled
Edgeless editing. It creates uniquely named synthetic boards; it does not reset
the app or installation database. For reopen or eviction, set `BA_BOARD_PHASE`
accordingly and `BA_BOARD_REPORT` to a completed workflow's `report.json`.
For a cold restart first, set `BA_ANDROID_APK_SHA` to the exact installed aiwork012
APK digest recorded above and run `bash verification/ai/android-cold-restart.sh`.
All checkpoint runners and temporary ADB forwarding are now terminal/closed;
the owned emulator remains live with app PID **22715** for further qualification.
These results do not certify signed upgrades, native import-picker behavior,
screen readers, other plugin consumer workflows or the complete native suite.

`source-current-native-workflows-01.log` verifies the latest durable archive
`source-20261222T043652Z.tar.gz` still exactly matches all 140 current product
source files, both base commits and branches. No product source changed in this
checkpoint. `native-workflow-harness-style-03.log` passes current syntax,
formatting and shell checking. `android-original-preserved-04.log` again verifies
the original comparison
app/emulator PID, version and install/update times remain unchanged.

The next lifecycle review still needs real regression coverage and fixes: direct
external `openSessionObject` dispatch does not cancel/invalidate previous work;
public `createSession` checks scope identity but not intervening same-scope
session replacement; `openSession` aborts its stream but does not propagate an
abort signal to its history read. Review delegated-editor/proposal cancellation
on these transitions as well as late metadata publication and raw error logging.
These are source-inspection findings, not claims that a new regression suite has
passed. The full handoff remains active, with live-provider and all combined
release/upgrade/deployment gates still open. No Cortex access, production change,
publication, permanent-signing change or acceptance marker occurred.

## Session-owned cancellation and lifecycle checkpoint

The preceding goal turn made progress through native drawing/export/recovery
qualification. This turn resumes the broader handoff with session ownership and
request cancellation, not a smaller replacement goal.

`session-lifecycle-reproduction-01.log` reproduces four failures: replacement and
active-tab closure leave the previous stream running; public creation can replace
a newer same-scope session; disposed runtimes can restart requests. The runtime
now owns a cancellation controller and sequence per active operation. New
operations, explicit replacement, active closure, Stop and disposal invalidate
old work before publication. Closing a tab whose history is loading cannot reopen
it later; fallback loads cannot resurrect another closed tab. Missing fallback
sessions are removed instead of retaining a nonexistent active session.

The same signal reaches session creation/forking, history reads, message-ID
refresh, session binding/reload, editor activation and selected-source sync.
Scope-bound pin/delete mutations abort on reset/disposal. Actual already-accepted
server mutations cannot be undone by aborting a transport; this is not a claim
of server-side rollback. Selection synchronization now aborts its underlying
document-sync waits and releases its timeout on completion/cancellation. The
three request-service providers pass that signal to native `waitForSynced`.
Message-ID transport timeouts are no longer mistaken for an empty success.
Runtime metadata/activation/callback diagnostics use fixed messages, not raw
exception objects. Other UI diagnostic paths still need the wider audit.

The request service now disposes both active and still-starting delegated hosts,
invalidates queued activations and lets a new connection start without waiting
for an obsolete one. A late old activation cannot overwrite the new connection.
The document chat component only owns the editor factory's host lifecycle;
session changes no longer recreate the factory and race runtime-owned activation.
Disposed runtimes reject ordinary new work/subscriptions. The owning React hook
explicitly reattaches during Strict Mode replay, with actual React regression
coverage and immediate cancellation again on real unmount.

Validation:

- `session-lifecycle-tests-02.log`: 144 focused tests across five files pass.
- `session-lifecycle-regressions-01.log`: 219 tests across 14 relevant frontend
  files pass. `session-lifecycle-additional-01.log`: another 29 tests across
  delegated-editor, tool-card and mindmap suites pass. These two disjoint runs
  total **248** tests; the focused run overlaps them and is not added again.
- `session-lifecycle-host-01.log` and `session-lifecycle-sdk-01.log`: host and SDK
  suites pass. No external SDK/plugin source changed in this checkpoint.
- `session-lifecycle-types-01.log`: complete core source typechecking passes.
  `session-lifecycle-style-02.log`: all 13 changed source/test files pass strict
  lint and formatting. Initial reproduction, signature-expectation and lint
  failures remain preserved, not counted as passes.
- `build-mobile-09.log`: template regeneration and **aiwork013** build pass.
  Existing asset/entry-size warnings remain; this is not performance acceptance.
  An earlier build command stopped at the no-overwrite check for existing
  `build-mobile-08.log`; that historical aiwork008 log was preserved and no
  duplicate job was started.
- `session-lifecycle-browser-01.log`: the actual rebuilt mobile client passes
  Chromium 145.0.7632.6 and WebKit 26.0. Closing a pending session tab produces
  an observed aborted GraphQL history request, no follow-up read and no late
  reopened tab. Initial/history-popup cancellation, keyboard/focus, menus, RTL,
  disabled AI and unchanged document checks also pass with zero page errors.
  History responses remain synthetic; no live provider was used.
- `session-lifecycle-build-android-01.log` and
  `session-lifecycle-cap-copy-01.log`: the aiwork013 Android renderer builds and
  copies successfully. `session-lifecycle-native-inputs-01.log` verifies all
  **117** tracked/untracked native build inputs are unchanged from native build
  08, and all **1,080** renderer files match the copied assets with no bundled
  plugin manifests. Capacitor adds its two bridge files (`cordova.js` and
  `cordova_plugins.js`), giving 1,082 public assets. No APK has yet been rebuilt
  from these new assets or installed.

Durable source: `source-20261222T052917Z.tar.gz`, SHA-256
`700addf3913ce6bf8e6f36a1743c8d94a1224365fce000c9d89918466079a7a5`, contains
143 current source files (110 fork, 33 SDK), with unchanged base commits/branches.
`source-current-session-lifecycle-01.log` verifies exact file membership, content,
base commits and branches after both renderer builds and Cap copy. Root harnesses
and evidence persist separately. Mobile is now aiwork013; Android's new renderer
is aiwork013, but its installed APK remains aiwork012, and web/Electron remain
aiwork002. Native aiwork012 whiteboard evidence above is not relabeled as
aiwork013 evidence.

Native build stage `/dev/shm/ba-ai-android-build.Jm5z1eW2` on `.59` is revalidated:
build 08 is terminal zero, all recorded jobs are terminal and no Gradle job is
running. Label 09 has not been started, and no new assets have been transferred
there. The 117-file identity check permits an assets-only incremental development
refresh, using the existing ownership checks, JNI checksum guard and builder UID.
Then verify the exact APK/assets/signature/alignment before updating only owned
serial 5588. Re-run native chat/instrumentation, seven-plugin offline restore and
whiteboard reopening against the recorded native-workflow report. Do not run
the pristine install phase or replace/reset the original comparison emulator.
The owned AI emulator remains live with app PID 22715, airplane mode on,
versionCode 6 and first install `2026-12-22 03:55:03`; no native installation was
changed during this turn. All local test/type/build/browser runners are terminal.

Remaining review includes loaded peek scope transitions, workspace-chat account
reset/confirmation ownership, scope-selection status on every canceled transition,
reentrant cancellation/subscriber behavior, other raw UI error handlers and live
delegated-host/provider interaction. Continue native
updates/consumers/import-picker and signed-upgrade checks, actual provider/tool
round trips, official native-server build inputs and every full release,
upgrade/CI, performance, rollback and deployment gate. No production change,
publication, permanent-signing change, acceptance marker or Cortex access has
occurred. The full goal remains active and unfinished.

## Native aiwork013 packaging, real import and restart checkpoint

The previous native qualification work made progress. The intervening answer
about AI/plugin capabilities did not itself advance the goal. This continuation
revalidated the authoritative worktrees, completed native evidence and the
pending reopen handle rather than restarting it. Handle 14048 was no longer
registered; its durable log and complete report both establish terminal success.
No goal scope has been removed and no acceptance is claimed.

Native build 09 in owned `.59` stage
`/dev/shm/ba-ai-android-build.Jm5z1eW2` completed with exit zero. The
`android-native-refresh.sh` helper verifies ownership, previous job termination,
unchanged native inputs and unique label/staging paths, then retains old assets
outside the build inputs. Actual build 09 verified 117 native inputs; the helper
now additionally checks both Capacitor bridge JSON inputs, which were separately
verified unchanged for this build. No new Rust/native implementation was compiled;
the existing checksum-verified JNI remains a development build input.

Verified evidence:

- `android-native-build-09.log`: 210 Gradle tasks, five executed, 205 up-to-date.
  `android-native-artifacts-07.log` verifies exact APK runtime membership and bytes:
  1,081 public assets, omitting only source `.gitignore`, plus matching bridge JSON.
  Eight existing native unit reports remain passing; fresh instrumentation is below.
- `android-native-signatures-03.log`, `android-native-identity-13.log` and
  `session-lifecycle-native-elf-01.log`: matching temporary debug certificates,
  verified v2 signatures, all 31 DEX/native-library entries unchanged from aiwork012,
  ZIP alignment and 16 KiB-compatible LOAD segments in all four ARM64 libraries.
- `android-native-upload-07.log` and `android-native-install-06.log`: exact APK
  `8d359dbb4ac4ad6bb5aa84fdf1a38d3246399d4cf597a577bcf2e214e58a01f3` installed
  with `-r -t` only on emulator 5588. VersionCode 6 and first install
  `2026-12-22 03:55:03` are preserved. The unchanged test APK remains
  `753968908cc65367ad293c9a290532de1fd0c0856641ed6b4e644b8bf6d7dc51`.
  Both previous and current debug APKs remain in the owned emulator stage.
- `session-lifecycle-android-instrumentation-01.log`: all 18 native tests pass,
  including actual WebView Unicode InputConnection composition and system insets.
- `session-lifecycle-android-chat-02.log` and
  `session-lifecycle-android-editor-01.log`: real Gboard typing, native selection,
  rich-text deletion, keyboard/history/chat Back ordering, draft preservation,
  initial history transport cancellation and original document preservation pass.
  English key taps remain committed input, not composition evidence. Chat run 01
  could not locate a WebView in one retrieved hierarchy; its exact failed hierarchy
  was not captured, so this is not a proven product diagnosis. The helper now
  retries missing/non-XML hierarchy output and records it. Run 02 needed no retry.
- `session-lifecycle-android-plugins-01.log`: all seven already-approved current
  SDK 1.0 plugins restore from offline cache with no new approvals/code downloads.
- `session-lifecycle-android-import-01.log`: actual Android DocumentsUI cancellation
  leaves no board/input behind. The second real picker produces a trusted change
  event for `NativePNG8fa62d4592.excalidraw.json`, 4,077,671 bytes, SHA-256
  `12016fc9931398b71e0444606751f905cc843969b886114f5c283a7b1a3d1d8b`.
  No fabricated File or DataTransfer is used in this phase. The new board
  `NativePicked6d45f8f757`, block `BvS_SSNhI8`, retains all 24 original PNG hashes,
  element IDs and geometry after Save/reopen. All original boards remain unchanged.
- `session-lifecycle-android-cold-01.log` records actual force-stop/start from PID
  26823 to 30704, unchanged APK digest and retained airplane mode.
  `session-lifecycle-android-reopen-01.log` verifies the native-imported board and
  original 24-PNG board, two native drawn shapes, independent blank board and saved
  export after this restart. All native browser checks report zero page errors.
- `native-observer-reopen-01.log` repeats the original/imported-board checks after
  hardening harness teardown. The observer uses weak ownership, bounds pointer
  samples, restores the remaining warm editor function, removes its listener and
  deletes test globals. The report verifies one connected iframe, zero remaining
  wrappers and zero observer globals. This was a real completed run, not only a
  static cleanup assertion. `native-observer-style-01.log` passes format/syntax.

The aiwork013 APK corresponds to source snapshot `source-20261222T052917Z.tar.gz`
and not subsequent unbundled lifecycle edits. Native refresh/assets/scripts and
reports persist under this evidence directory. `native-harness-before-import-01.tar.gz`
preserves the prior harnesses, SHA-256
`5c1f3fe27966cdf73e8c5134b84f6fd6f82d92ceff601e9efee19aceb9201b93`.
The source APK is still debuggable, ARM64 on x86_64 translation with 4 KiB emulator
pages. Permanent signing, clean native compilation, final signed in-place upgrade,
public marketplace delivery and other native plugin consumers remain unqualified.
Neither the original comparison emulator nor production was reset or replaced.

## Account ownership and reentrant cancellation checkpoint

This continuation makes implementation and verification progress. It does not
mark the full handoff complete or replace it with a narrower lifecycle task.

`reentrancy-reproduction-01.log` records ten failing regression cases: source-sync
status survives tab closure/public creation; an old Stop settles new work started
from an abort listener; reentrant initialization loses its latest scope; send/retry
chunks overwrite replacement status; canceled source-sync callbacks still call
subsequent transports; and the shared React hook does not invalidate on account
change. Previously only the document sidebar supplied its own account listener;
workspace chat lacked that protection. The shared hook now owns this behavior
for both surfaces, and the duplicate document-only effect is removed.

Two further failures were reproduced before their fixes:
`reentrancy-tests-02.log` shows synchronous initial-transport callbacks overwriting
a newer scope; `reentrancy-reset-reproduction-01.log` shows a mutation-abort
listener starting creation against the old document during reset. Initialization
now installs the cleared new snapshot before exposing cancellation callbacks and
checks ownership again before publication. A newer operation sees only the new
scope and cannot inherit the prior account's draft/session state.

Cancellation now releases old delegated editor work before invoking abort
listeners, and owns replacement controllers before canceling their predecessors.
Initial/popup history, source synchronization, send/retry chunks, error publication,
Stop and pending-tab closure revalidate after callbacks that can change ownership.
Source-sync state clears on request replacement, not just Stop. Session deletion
also rechecks scope after history notifications. Workspace deletion confirmations
capture scope before awaiting the dialog and check it again before success toast;
both chat surfaces use sanitized deletion diagnostics.

The React regression tests cover document and workspace account replacement,
sign-out, sign-in, same-account display-name updates, private draft clearing,
transport abort, confirmation-token invalidation and subscription removal on
unmount. Strict Mode reattachment remains covered. These are actual React/runtime
tests with synthetic identities, not signed-in live provider/account validation.

Validation on the final source in this checkpoint:

- `reentrancy-regressions-02.log`: **267 tests across 18 frontend files pass**,
  including the complete AI directory, mobile Back coordinator and model-service
  suites. This includes the focused tests; overlapping runs are not added.
- `reentrancy-host-01.log`: **263 host tests pass**.
  `reentrancy-sdk-01.log`: **162 SDK tests pass**. External SDK/plugin source did
  not change in this checkpoint.
- `reentrancy-types-01.log`: complete core source typechecking passes.
  `reentrancy-format-02.log`, `reentrancy-lint-02.log` and
  `reentrancy-format-check-02.log`: all six changed source/test files pass.
  Both worktrees pass `git diff --check`.
- `build-mobile-10.log`: templates regenerated and **aiwork014** builds. Existing
  asset/entry-size warnings remain, so this is not performance acceptance.
- `reentrancy-browser-01.log`: actual mobile aiwork014 passes Chromium 145.0.7632.6
  and WebKit 26.0. Observed initial/session/history HTTP cancellation, stale-tab
  rejection, loading/error/retry, focus/keyboard, RTL, touch-target/menu teardown,
  disabled AI and unchanged-document checks pass with zero page errors. History
  responses remain synthetic and no live provider was used.
- `reentrancy-source-current-01.log` verifies exact source/archive membership,
  contents, branches and base commits after the build. Its mobile artifact check
  finds 1,379 files, zero bundled plugin manifests and no generated type leaks.

The earlier `reentrancy-tests-01.log` failure was an overstrict test assertion
that assumed all initialization reads specify a document; the existing first
pinned-session query is workspace-wide. The corrected test asserts the exact
`[undefined, latest-doc]` lookup sequence. The first strict lint run rejected an
untracked test promise; the fixture now records, settles and awaits every pending
creation. These failed logs are preserved separately from passing evidence.

Durable current source: `source-20261222T060903Z.tar.gz`, SHA-256
`45598a06311e0cc33716d3ff7ad12b6d32cba817d7aee2a144066a06fda35326`, with
143 files (110 fork, 33 SDK), unchanged branches/bases and no AI commits.
`verify-source.py` is a reusable read-only checkpoint verifier. It checks archive
identity, exact file membership/content, duplicate/non-file entries and current
Git provenance. `source-verifier-check-01.log` verifies rejection of wrong digest,
branch, base commit and membership without modifying either worktree.

```bash
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH
cd /home/null/projects/betteraffine
python3 -B verification/ai/verify-source.py \
  verification/ai/source-20261222T060903Z.tar.gz \
  45598a06311e0cc33716d3ff7ad12b6d32cba817d7aee2a144066a06fda35326
cd /dev/shm/ba-ai/affine
node_modules/.bin/vitest run packages/frontend/core/src/blocksuite/ai \
  packages/frontend/core/src/mobile/modules/back-coordinator \
  packages/frontend/core/src/modules/ai-button --maxWorkers=1 --reporter=dot
```

Mobile is now aiwork014. Android's installed APK and copied renderer remain
aiwork013, and web/Electron remain aiwork002; their prior evidence does not certify
the new source. All test/type/build/browser handles started in this continuation
are terminal. The owned native emulator is retained, not reset. No production,
model/account configuration, signing identity, published download, final commit
or Cortex change occurred.

Next review targets remain substantial: loaded peek and playground runtimes do
not have the shared React hook's account lifecycle; peek metadata subscriptions
end when the initial read completes, and async branch-history writes need their
own lifetime audit. Model-service request disposal/cancellation and raw diagnostic
paths also remain to review. These are inspection leads, not yet reproduced
failure claims. Continue those fixes, remaining native/plugin consumers and
updates, real configured generation/tool round trips, official native-server
build inputs, all client/backend builds, clean SDK/upgrade replay/CI, complete
workflow/performance/accessibility matrices, signed in-place upgrade, strict
acceptance, rollback/backup and deployment/publication gates. The goal stays active.

## Loaded peek, playground and completion ownership checkpoint

The preceding goal turn made progress through account/reentrancy fixes and mobile
qualification. This continuation revalidated that exact source snapshot, then
reproduced and fixed additional lifetime failures. The full handoff remains the
objective; this is not final acceptance or a substitute release target.

`peek-playground-reproduction-01.log` records **15 failing regression cases**:
loaded peek runtimes survive account/provider/block changes; late branch-history
responses update closed, replaced or newly read-only targets; playground startup
does not abort its history lookup on disconnect/account/provider/document changes;
loaded playground chats retain runtime or snapshot state across invalidation.
`peek-input-reproduction-01.log` adds **two reproduced failures**: Stop still calls
successful-chat persistence, and prepared attachments send into a reinitialized
conversation. These are failing behavioral assertions, not compiler/setup errors.

The new internal `AIChatScopeController` owns the current provider/workspace,
account, element identity and abort signal for Lit consumers. Replacing an owner
installs the replacement before abort callbacks run, drops the obsolete owner
after reentrant invalidation and unsubscribes on disconnect. Captured predicates
also recheck identity before use. Tests cover immediate provider/account/workspace
changes, reentrant replacement and 20 reconnect cycles without observer growth.

`AIRequestService.createScopedService()` reuses the existing authenticated client,
selected-source synchronizer and tracking subject, but starts independent editor,
session/retry and bounded action-history state. Closing a peek or playground view
can no longer cancel another view's delegated editor through the global service.
Branch-history reads now forward their abort signal to the actual client's fifth
`getHistories` argument and reject a late result after abort. Client/server/tool
protocols and external SDK/plugin bytes are unchanged.

Peek metadata monitoring now lasts for the connected view, not only its initial
read. Scope changes abort old work, clear server metadata/attachments, preserve
the serialized document text and reload against the new scope. Root model property
changes are observed; detached views release model subscriptions and scroll work.
Branch-history writes recheck scope, target identity, read-only state, locks and
the latest write sequence. Creation additionally rechecks editor mode and parent/
surface presence; duplicate concurrent creation cannot publish a second branch
after the first assigns its target. These checks do not certify every native
branch transaction, restore or clear-history lock scenario.

Playground startup/root creation/forking/add-chat use the owned signal throughout.
Pending add-chat calls coalesce and cannot append a row after invalidation. Existing
roots and newly created roots both retain successful child-session workflows in
tests. Each chat loads its session under the current account/provider before
creating its runtime. Shared-input listeners are pruned when nodes disappear;
dataset markers and deferred paste work are removed on teardown. Local contexts
are no longer shared mutable default objects between chat instances.

Ordinary chat now invokes an awaited `onCompleted` callback only from its current
runtime-success path, rather than treating an accepted UI send as a completed
response. Stop, scope replacement and known failure paths do not call it. Persistence
diagnostics are fixed messages, not raw exceptions. Attachment preparation captures
the request generation before awaiting FileReader/context work and refuses to send
after ownership changes. This guards publication; it is not evidence that every
underlying FileReader operation is immediately aborted or that the live provider's
entire failure/EOF matrix has been qualified.

History clearing captures the runtime scope, document, session, messages and
callbacks before confirmation. It prevents duplicate pending dialogs, rechecks
before deletion and suppresses late UI changes/toasts after invalidation. The
control is a named native button with a 44px target and real disabled state.

Final validation for this checkpoint:

- `peek-playground-regressions-02.log`: **308 tests across 21 frontend files pass**.
  The earlier 168-test focused run and 308-test broad run overlap and are not added.
- `peek-playground-host-01.log` and `peek-playground-sdk-01.log`: **263 host** and
  **162 SDK** checks pass, respectively. Their dot counts and terminal exits were
  inspected. SDK/plugin source did not change.
- `peek-playground-types-03.log`: full core typechecking passes.
  `peek-playground-format-02.log`, `peek-playground-lint-02.log` and
  `peek-playground-format-check-02.log`: all 17 changed source/test files pass.
  Both worktrees pass `git diff --check`.
- `chat-lifetime-browser-01.log`: actual history-clear component, scope controller
  and runtime pass Chromium 145.0.7632.6 and WebKit 26.0. Enter/Space activate the
  native button; RTL target size, same-account display-name continuity, rejected
  stale account/disconnect confirmations, reconnect and zero retained observers
  pass with zero page errors. Transport/deletion handlers are synthetic; this is
  not a signed-in server/provider or full playground-layout qualification.
- `build-mobile-11.log`: templates regenerated and **aiwork015** builds.
  `peek-playground-browser-01.log`: the complete mobile client passes both browser
  engines, including observed initial/session/popup transport cancellation, retry,
  keyboard/focus, menus, RTL, disabled AI and unchanged documents, with zero page
  errors. Responses remain synthetic and no live provider was used.
- `peek-playground-source-current-02.log`: exact source/archive contents,
  membership, branches and bases verified after the build; the mobile artifact
  has 1,379 files, zero bundled plugin manifests and no generated type leaks.

Intermediate failures are retained: the first follow-up found an empty-session
representation mismatch; initial typechecks identified a side-effect-only private
controller reference and incomplete test fixture types. The mock controller host
now implements the full native interface. None of those failed runs is counted as
passing. Development-mode Lit/KaTeX diagnostics and a peek follow-up-update warning
remain in unit logs; asset-size warnings remain in the renderer build. This is not
performance or complete accessibility acceptance.

Durable current source: `source-20261222T062852Z.tar.gz`, SHA-256
`76ff6e34fb3796838f57949e323bb99a30463de485fab66148e85dc4e9285e8e`, contains
151 files (118 fork, 33 SDK), with unchanged branches/bases and no AI commits.
Root harness `chat-lifetime-browser.mjs` and its evidence persist separately.

```bash
cd /home/null/projects/betteraffine
python3 -B verification/ai/verify-source.py \
  verification/ai/source-20261222T062852Z.tar.gz \
  76ff6e34fb3796838f57949e323bb99a30463de485fab66148e85dc4e9285e8e
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-output-name>" \
  node verification/ai/chat-lifetime-browser.mjs /dev/shm/ba-ai/affine
```

Mobile is aiwork015; Android's copied renderer/installed APK remain aiwork013 and
web/Electron remain aiwork002. No remote builder, emulator, provider/account setup,
permanent signer, production service or published download was changed in this
checkpoint. All launched test/type/build/browser handles have completed. No Cortex
access, final acceptance marker, final branch assembly or publication occurred.

Continue the review rather than treating these fixes as the full objective. Next
inspection/reproduction targets include model-service disposal/cancellation and
diagnostics; persisted draft/account ownership and underlying attachment-reader
cancellation; broader playground error/retry/layout/accessibility; same-ID native
branch restore, creation/connector atomicity and clear-history lock/readonly
semantics. These remaining leads are not claimed as already reproduced defects.
The complete live account/provider/tool failure matrix, plugin-only AI updates,
official native-server inputs, final native clients, all upgrade/clean SDK/CI,
workflow/performance/accessibility, signed upgrade, acceptance, rollback/backup,
deployment and four-artifact publication gates still apply without reduction.

## Model metadata, attachment persistence and draft lifetime checkpoint

This checkpoint is implementation and verification progress, not a completion or
blocked claim. The previous goal work left the model/attachment/draft changes in
progress; its test/type handles were rechecked as terminal before any rerun. The
59-test focused run passed; the earlier type run failed. No live job was restarted.
The intervening answer about plugin calls did not implement additional scope.

Reproduction evidence is retained rather than overwritten:

- `model-lifetime-reproduction-01.log`: eight failing lifecycle cases, including
  missing transport cancellation, retained choices during refresh, post-disposal
  work and provider payloads in diagnostics.
- `attachment-abort-reproduction-01.log`: six failures, including pending reader
  cancellation and cleanup; one uncancelled reader timed out as expected.
- `draft-cache-reproduction-01.log`: seven failures, including equal-name/size
  image aliasing, replacement losing new bytes, failed saves losing old data,
  caller/queued-input mutation and late post-disposal publication.
- `draft-lifecycle-reproduction-01.log`: eight failing cases for stale restore,
  stale extraction/persistence, shared mutable defaults and repeated listeners.
- `model-menu-replacement-reproduction-01.log`: replacing the model service kept
  the old service's selected label. The original computed value captured a plain
  Lit property rather than a reactive service identity.

`AIModelService` now has an explicit `ServerService` dependency in `ServerScope`,
owns its request controller and account/subscription observers, clears stale
choices before loading, rejects obsolete responses and stops work after disposal.
Same-account profile updates do not reset it. Sign-out clears choices without an
anonymous metadata query. Failed loads are retryable, and diagnostics contain
fixed messages, not raw provider errors. Reentrant abort/subscriber replacement is
covered. The existing fetch layer supplies its default timeout. Model preference
storage still uses the old workspace/route key; account/server partitioning has
**not** been implemented or certified.

The preference menu uses native dynamic menu rendering for loading, retry and
available choices. Every captured action revalidates its owner. It disposes its
signal effect on close, closes on service/scope replacement and releases it on
detach; the trigger reads the current service directly. Two English strings and
generated i18n outputs were rebuilt (`model-i18n-01.log`). The native `MenuHandler`
does not have a `closed` property; the corrected implementation tracks the close
callback rather than relying on the test fixture's extra property.

`readBlobAsURL` accepts an abort signal and releases handlers on every terminal
path. Preparation owns that signal through Stop, runtime invalidation, host/scope
change and detach. Actual FileReader abort calls and immediate busy-state release
are checked. Matched context is captured before awaiting image reads, and stale
preparation cannot send into a reset conversation or clear a newer preparation.

Draft attachments now receive independent opaque cache IDs rather than keys based
on filename and size. Saves stage bytes first, commit the manifest second, then
remove only unreferenced owned cache entries. Cache or metadata failure preserves
the prior durable and in-memory draft. A notification failure after a successful
metadata commit cannot delete its new bytes. Obsolete-file cleanup failure warns
without falsely reporting that the committed save failed. Legacy file keys remain
readable and are reused on text-only saves. Returned state and queued patches are
copied, and disposal prevents late writes from replacing the manifest. These are
ordering/durability improvements to the current storage format, **not** a claim of
cross-tab transactions, account isolation or recovery after cache eviction.

Composer and content draft reads capture connection generation, runtime request,
host/document/workspace, service/account identity and local edit generation. Late
results cannot replace covered newer edits, detached/replaced views or disposed
requests. Selected-content extraction is similarly guarded before any persistence.
Each chat gets fresh mutable defaults. Scroll listeners bind once per current
message host, release on detach/replacement and cannot attach after disconnect.
The older scroll test invoked a method on a disconnected partial object; it now
mounts the actual component and verifies both real scroll updates and teardown.

Final evidence for this checkpoint:

- `model-draft-regressions-03.log`: **348 tests in 25 frontend files pass**, covering
  the complete AI directory, both model/draft services and mobile Back coordinator.
  The earlier 322-test run only selected modified/new tests. The broader run 02
  found the obsolete disconnected scroll fixture; its failure is retained, and
  the fixture was upgraded rather than weakening the production connection guard.
- `model-draft-host-01.log` and `model-draft-sdk-01.log`: **263 host tests** and
  **162 SDK tests** pass. Terminal exits and exact dot counts are independently
  checked in `model-draft-source-current-02.log`. SDK source is unchanged here.
- `model-draft-types-04.log`: complete core source typechecking passes, including
  the corrected scroll test. `model-draft-final-check-01.log` passes formatting
  and strict lint for all 14 changed core source/test files, both worktree whitespace
  checks, browser harness syntax and exact current source verification.
- `model-menu-browser-02.log`: real menu/component/model-service and earlier
  history-clear/scope fixtures pass Chromium **145.0.7632.6** and WebKit **26.0**.
  Loading-to-error rendering, explicit retry, successful model selection, live
  refresh closure, pending transport abort on sign-out, stale-result refusal and
  account/subscription observer teardown are verified with zero page errors.
  GQL handlers and identities are synthetic; no live provider was used.
- `build-mobile-13.log`: templates regenerated and **aiwork016** builds. Run 12
  stopped before bundling because the shell returned one directory too far after
  template generation; it is retained as a runner-path failure, not a product pass.
  The completed corrected build retains the existing asset-size warnings.
- `model-draft-mobile-browser-01.log`: the complete aiwork016 mobile client passes
  both engines, including history/session/popup transport aborts, keyboard/focus,
  error/retry, menus/RTL/touch targets, disabled AI and unchanged document content,
  with zero page errors. Responses are synthetic; this is not Android or live AI.
- `model-draft-source-current-02.log`: 1,379 mobile files, zero bundled plugin
  manifests and zero generated type leaks; exact source/archive membership,
  contents, branches and base commits match. No final release identity is claimed.

Other failed/intermediate runs remain: the first typecheck exposed the native menu
interface and generic mock mismatch; strict lint identified explicit signal-read,
import-order and assertion issues; an old input test incorrectly treated postcommit
GC failure as a failed save. Corrections and their passing reruns are recorded.
Development Lit/KaTeX and the previously recorded peek follow-up-update diagnostics
remain in unit logs. No performance/accessibility score is awarded from these runs.

Durable current source: `source-20261222T070205Z.tar.gz`, SHA-256
`ca14d03ec3e5412b8fd8888e9f392dfd7c75b2b95d3772866d37e6ae9109bbd0`, contains
161 files (128 fork, 33 SDK), with unchanged branches/bases and no AI commits.
The earlier `source-20261222T065957Z.tar.gz` snapshot precedes the scroll-test
upgrade and is superseded. The expanded root `chat-lifetime-browser.mjs` fixture,
screenshots and logs persist separately from product source archives.

```bash
cd /home/null/projects/betteraffine
python3 -B verification/ai/verify-source.py \
  verification/ai/source-20261222T070205Z.tar.gz \
  ca14d03ec3e5412b8fd8888e9f392dfd7c75b2b95d3772866d37e6ae9109bbd0
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-fixture-output>" \
  node verification/ai/chat-lifetime-browser.mjs /dev/shm/ba-ai/affine
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH BA_AI_BUILD=aiwork016 \
  BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-mobile-output>" \
  node verification/ai/mobile-app-browser.mjs /dev/shm/ba-ai/affine
cd /dev/shm/ba-ai/affine
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH node_modules/.bin/vitest run \
  packages/frontend/core/src/blocksuite/ai \
  packages/frontend/core/src/modules/ai-button/services/models.spec.ts \
  packages/frontend/core/src/modules/ai-button/services/ai-draft.spec.ts \
  packages/frontend/core/src/mobile/modules/back-coordinator \
  --maxWorkers=1 --reporter=dot
```

**Next required root-cause work:** `AIDraftService` is WorkspaceScope-owned but
still stores `AIDrafts` and `AIDraftFile:` in application-global storage. Independent
workspace/account instances can read or overwrite that same record. Legacy data
has no owner metadata: do not automatically assign it to whichever account opens
first, silently erase it, or describe the new I/O guards as isolation. Resolve
server/account/workspace/document ownership from the actual UI context, define
safe unattributed legacy recovery, coordinate concurrent tabs and preserve missing
attachment evidence with explicit recovery/error UX. Model choice persistence
also needs account/server partitioning. WorkspaceScope is not necessarily a child
of the selected ServerScope, especially for local workspaces; blindly injecting
AuthService there is not a valid ownership fix. Late initial reads are guarded,
but complete owner-specific rehydration, all delayed UI operations and missing-file
recovery are not qualified by this checkpoint.

Mobile is aiwork016; the separate owned Android APK remains aiwork013 and
web/Electron remain aiwork002. No remote builder, emulator, provider/account setup,
permanent signer, production service or published download was changed. All test,
type, build and browser handles launched in this checkpoint are terminal. Cortex
was not accessed. There is no acceptance marker or final branch assembly.

The full objective remains intact: owner-aware persistence and branch editing;
real provider/tool and negative-scope matrix; plugin-only AI updates; official
native-server inputs; final clients/native signed upgrade; clean SDK, API parity,
newest/alternate upstream replay and CI; complete workflows/accessibility and
paired performance; strict acceptance, rollback/backup, deployment and four final
artifacts with all historical downloads preserved. None of those gates is reduced
to the passing tests in this checkpoint.

## Owner-keyed transactional drafts and explicit recovery export checkpoint

This goal turn is progress. The previous checkpoint's exact archive and terminal
348-test/build state were revalidated before edits; it was implementation
progress, not a wait or blocker. The full objective remains active and unachieved.
The former application-global draft writer has been replaced, not wrapped with a
mutable "current account" field or automatically migrated to the first opener.

### Ownership and transaction boundaries

- `AIDraftService` is registered in the actual **ServerScope**, alongside the
  existing model service. A root `AIDraftStorage` owns the database connection.
  The service returns immutable handles for endpoint, server ID, account ID,
  workspace ID and optional document ID; workspace-wide chat has a distinct key.
  The React hook obtains the service from the real framework context rather than
  assuming WorkspaceScope is a child of the selected ServerScope.
- Account transitions install a new controller and publish an owner revision
  before aborting old work. Old handles never become valid again after an
  A → signed-out → A cycle. The React hook includes the revision, so batched changes
  ending at the same account ID still replace the handle. Same-account profile
  updates preserve it. StrictMode tests cover both behavior and service observer
  cleanup. Switching documents/workspaces creates a different immutable handle;
  already-issued writes cannot retarget another document.
- Database **`affine-ai-drafts`**, schema version **1**, contains `drafts` and
  `files` stores. Draft keys are JSON tuples of the owner dimensions. File keys
  include that exact owner key, a separator and an opaque UUID. Metadata, new bytes
  and obsolete-byte deletion commit in **one IndexedDB readwrite transaction**.
  Text-only saves do not re-read/rewrite every attachment. There is no dependency
  on Web Locks or a fallback to an unsafe localStorage read/modify/write sequence.
- Each handle serializes its own reads/writes; simultaneous initial reads coalesce
  and return independent state copies. Transactions merge disjoint fields against
  the latest manifest and reject stale edits to the same field. New bytes and old
  bytes roll back together on metadata, file-write or deletion failure. Missing
  files retain their metadata through text edits. Foreign-owner file references
  are rejected without reading or deleting their bytes.
- Account/storage disposal aborts active transactions. A reentrant abort regression
  initially timed out and reported an unhandled transaction rejection. Awaiting
  the operation and transaction completion together fixes both: transaction abort
  now settles the caller even if an individual wrapped request never resolves.
  Pending File.arrayBuffer work is still a native non-abortable read; it is checked
  before any transaction starts. Open/upgrade blocking and broader cancellation
  latency remain qualification targets rather than blanket immediate-abort claims.

### UI and preserved legacy data

The main document/mobile chat and workspace chat receive the bound handle through
`useAIDraft`. Replacing it clears the old view and rehydrates only the new owner.
Late reads and saves remain guarded; detached elements do not start restoration.
A revoked handle cannot send before React finishes replacing the view. Deferred
`requestSendWithChat` work captures the original handle, account, runtime request,
document/workspace, host and connection; it waits for initial draft readiness,
clears timers on detach and consumes rejected events instead of replaying them
into a later owner. Wider multi-view event routing is not certified by these tests.

Draft state exposes readiness and storage/conflict/missing-file issues. Sending is
disabled for incomplete or unresolved drafts. A later successful unrelated field
save does not hide an earlier failed field. Native, named 44px controls offer an
explicitly confirmed reload or removal of missing attachments. Reload uses the
saved copy without rewriting it, and newer typing/account/navigation invalidates
pending confirmation work. These are local draft controls, not model-approved
document mutations. Messages are localized; raw storage/provider errors stay out
of notifications.

The old `AIDrafts` record and `AIDraftFile:` cache entries are **untouched**. Their
contents are not automatically loaded, claimed, sent to AI or copied into a new
owner. A presence notice offers **Export older draft**. Only after explicit user
confirmation does the service read the legacy data and create
`affine-ai-draft-recovery.json` (`format: affine-ai-draft-recovery`, version 1,
`owner: null`). It preserves metadata, base64-encoded available attachments and
explicit missing-file records. It never follows unrelated cache keys. The normal
shared `downloadBlob` path supplies browser downloads/native file saving; this
checkpoint verifies the browser download, not the Android picker path. Original
legacy state and bytes remain available after export. An in-app reviewed import
or automatic transfer between anonymous/authenticated owners is **not** implemented.

Saved model choices use `AIManagedRouteTarget:v2:` owner tuples containing endpoint,
server ID, account, workspace and route. Sign-out cannot read/reset another owner's
selection. Account and server/endpoint isolation tests pass. Old workspace/route
keys remain unchanged and are not silently adopted.

### Evidence

- `draft-owner-regressions-03.log`: **381 tests in 26 frontend files pass**, including
  the complete AI directory, all AI-button services/hooks and mobile Back coordinator.
  Earlier 370/374-test runs and focused runs overlap; do not add their counts.
- Host/SDK `draft-owner-host-02.log` and `draft-owner-sdk-02.log` are the final
  same-source reruns; run 01 already passed **263 host / 162 SDK** tests. The final
  `draft-owner-final-evidence-01.log` verifies exact counts and terminal exits, not just shell
  success. No SDK/plugin source changed in this checkpoint.
- `draft-owner-types-05.log`: complete core source typechecking passes.
  `draft-owner-final-style-01.log`: all 15 changed source/test files pass formatting,
  strict lint and both worktree whitespace checks. Earlier new-hook style failures
  were fixed; the real React framework hook tests pass.
- `draft-owner-browser-06.log`: actual Chromium **145.0.7632.6** and WebKit **26.0**
  pass real IndexedDB checks in two same-origin pages with separate service/DB
  connections. Disjoint edits merge, one concurrent conflicting write is rejected,
  account/anonymous/workspace/document boundaries hold, same-name image bytes stay
  distinct, missing-file cancellation/confirmation works, and native keyboard
  export produces verified JSON/attachment bytes while preserving the original.
  RTL targets are at least 44px and both engines report zero page errors. Accounts
  and UI dependencies are synthetic; no server authentication/model is exercised.
- `build-mobile-16.log`: templates regenerated and **aiwork019** built. Builds
  14/15 produced intermediate aiwork017/018 and are superseded. The usual asset
  size warnings remain; this is not final performance acceptance.
- `draft-owner-mobile-browser-02.log`: the complete aiwork019 mobile client passes
  both engines, including history/session/popup transport cancellation, error/retry,
  keyboard/focus, menus/RTL/touch targets, disabled AI and unchanged documents.
  Responses are synthetic and page errors are zero. No Orca or Android result is
  inferred from these browser checks.
- `draft-owner-source-current-02.log`: exact source/archive contents, membership,
  branches and bases match; aiwork019 has **1,379 files**, zero bundled plugin
  manifests and zero generated type leaks. Intermediate source snapshots are
  retained, not counted as current.

Failures remain in the evidence directory. Initial type/fixture runs caught a
shadowed signal factory, DI factory signature, outdated global-storage assertions,
and a test spying on a different framework-provider instance. The active-transaction
abort timeout was a real robustness defect and is fixed. Browser fixture attempts
01–03 failed during bundling/setup: missing core aliases, native accessor transform
and CJS interop; the final fixture uses the repository's SWC decorator settings.
Rollup's ignored `use client` warnings remain in the fixture log. Standard Lit/KaTeX
and the earlier peek follow-up-update diagnostics remain in unit logs. An input
fixture now awaits its pending save before disposing the store, avoiding a misleading
teardown warning. None of the failed/intermediate runs is treated as a pass.

Durable current source: **`source-20261222T072810Z.tar.gz`**, SHA-256
**`c3af8f0e739a4a667ce44c3973d2984fdda11bacaf5d0d022edf5889755297ca`**,
164 files (131 fork, 33 SDK), with unchanged branches/base SHAs and no AI commits.
The root `draft-owner-browser.mjs`, output JSON, screenshots and logs persist
separately. The 07:24 snapshots precede the final deferred-send changes.

```bash
cd /home/null/projects/betteraffine
python3 -B verification/ai/verify-source.py \
  verification/ai/source-20261222T072810Z.tar.gz \
  c3af8f0e739a4a667ce44c3973d2984fdda11bacaf5d0d022edf5889755297ca
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH \
  BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-owner-output>" \
  node verification/ai/draft-owner-browser.mjs /dev/shm/ba-ai/affine
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH BA_AI_BUILD=aiwork019 \
  BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-mobile-output>" \
  node verification/ai/mobile-app-browser.mjs /dev/shm/ba-ai/affine
cd /dev/shm/ba-ai/affine
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH node_modules/.bin/vitest run \
  packages/frontend/core/src/blocksuite/ai \
  packages/frontend/core/src/modules/ai-button \
  packages/frontend/core/src/mobile/modules/back-coordinator \
  --maxWorkers=1 --reporter=dot
```

**Continue the full review.** Remaining persistence/recovery work includes a reviewed
recovery-file import and explicit owner-transfer UX; preserving/exporting current
unsaved text/images when storage cannot commit; database version-change, app-reset,
whole-store eviction and cold native-process qualification. Local IndexedDB is not
a backup/sync service and cannot reconstruct bytes already missing from the old
cache. Account changes intentionally do not silently transfer drafts between
owners; complete login/offline workflows still need end-to-end verification.
Broader global-event routing (including opening/initializing chat), branch creation,
connector atomicity, same-ID restoration, lock/readonly semantics and broader
playground accessibility remain open.

No native refresh, remote build-host/emulator action, provider/account setup,
permanent signing change, production deployment or download publication occurred.
All verification handles launched in this checkpoint are terminal; no live wait
or deferred restart is being claimed.
The last qualified Android renderer remains aiwork013; web/Electron remain aiwork002.
Cortex was not accessed. There is no acceptance marker or final branch assembly.
All live-provider/tool-negative-matrix, plugin-only AI updates, official native
server inputs, final four-client/backend builds, clean SDK/upgrade/CI, complete
workflows/accessibility/performance, signed upgrade, acceptance, rollback/backup,
deployment and four-artifact publication gates remain unchanged and unfulfilled.

## Reviewed recovery, database reopening and attachment previews checkpoint

The intervening answer about AI calling plugins was status-only, not goal progress.
This resumed goal turn revalidated the active worktrees and terminal test handles,
completed recovery work from the interrupted checkpoint, reproduced additional
failures, fixed them and produced new full-client evidence. The comparison source
trees remain clean. No Cortex access, subagents, AI commits, production changes,
provider/account setup, native refresh or permanent signing changes occurred.

### Recovery contract and ownership

New core helpers `ai-draft-async.ts` and `ai-draft-recovery.ts` implement abortable
waits and portable version-1 JSON recovery. Import requires strict UTF-8, consistent
attachment descriptors, canonical base64 and bounded input: 64 MiB total file,
32 MiB available image data, 64 images and 8 Mi UTF-16 code units across text fields.
The file has no trusted owner; source cache keys never become destination keys.
Duplicate image names and legacy keys retain independently embedded bytes.
Missing attachments stay explicitly marked. Unreadable/wrong-size current File
reads cannot prevent exporting text and other images; errors are not serialized.
Unmodified restored input retains exact CRLF despite native textarea normalization.

Bound draft handles expose export/prepare/apply operations. Export can run while
persistence is blocked or failing. Import prepares an inert frozen summary without
writes. A private WeakMap binds the payload and saved baseline to the handle;
reviews are single-use and expire after five monotonic minutes. Applying allocates
fresh owned attachment keys and commits text, bytes, missing descriptors and
old-file cleanup in one transaction. Exact revision checks reject intervening
A→B→A edits. No account transfer is automatic: users choose a file and target.

The native picker and review dialog clean up on selection, cancellation, Escape,
close, detach, edits and owner/runtime invalidation. Before/after text is inert and
read-only; a different visible unsaved draft is shown separately from the saved
replacement target. Review probes actual current attachment availability instead
of cached missing status. A pending action has an explicit Cancel button; blocked
reload waits settle without publishing late results. No action sends to AI or
mutates documents. DOM cancellation cannot forcibly dismiss an OS file picker;
the detached late result is ignored. Ordinary image edits retain missing metadata
unless explicitly discarded. Cancelled queued recovery releases its callback and
does not start a target read when preceding blocked work completes.

### Reproduced defects and fixes

- `draft-recovery-reproduction-01.log`: image edits lost missing metadata and
  account cancellation did not settle a blocked database-opening read.
- `draft-recovery-browser-01.log`: actual import/export lost CRLF through the
  textarea. The raw/unmodified input cache now preserves the original text.
- `draft-recovery-unreadable-reproduction-01.log`: unreadable and wrong-size
  attachments prevented the entire backup. Both now preserve the remainder.
- `draft-database-reproduction-01.log`: deletion/version change closed the native
  database but left its resolved promise cached. Blocking/termination now clears
  only that connection; subsequent operations reopen. A reset rejects stale writes
  and permits reviewed backup restoration. Newer schemas fail with VersionError
  without downgrade, deletion or preventing local export.
- `draft-preview-reproduction-01.log`: four failures showed filename/size/time
  identity conflated distinct files, URL lifetimes were wrong, reconnect retained
  revoked previews, and removal lacked a native accessible button. The grid now
  keys URLs by File identity, reconciles retained/duplicate references without
  render-time reference-count growth, revokes on detach, and prevents disconnected
  updates allocating URLs. Native images expose filenames and removal buttons are
  labeled, keyboard operable and 44px.

### Final same-source evidence

- `draft-recovery-regressions-03.log`: **444 tests / 29 files**, covering the AI
  frontend, draft/model services/hooks and native-dialog Back coordinator. Earlier
  431/441-test runs overlap; do not sum them.
- `draft-recovery-host-01.log` / `draft-recovery-sdk-01.log`: **263 host / 162 SDK**
  tests. SDK/plugin source did not change in this checkpoint.
- `draft-recovery-types-05.log` / `draft-recovery-style-05.log`: complete core
  source typechecking, formatting and strict lint of all 12 changed TS/test files;
  both worktrees pass whitespace checks. i18n source and local declarations were
  regenerated (`draft-recovery-i18n-05.log`, `draft-recovery-i18n-types-01.log`).
- `draft-recovery-browser-04.log`: actual Chromium 145.0.7632.6 and WebKit 26.0,
  two same-origin pages with real IndexedDB, owner/concurrent-edit isolation,
  confirmed legacy export, picker/review cancellation, exact CRLF/Unicode/image
  export, inert markup, retained missing metadata, invalid-file rejection,
  deleted-database reopening and reviewed backup restoration, newer-schema refusal.
  Both have zero page errors. Accounts and surrounding dependencies are fixtures.
- `build-mobile-19.log`: templates regenerated and **aiwork021** built. Its 1,379
  exact files contain no bundled plugin manifests or generated type leaks.
  Renderer tree SHA-256: **ae9c4b85d500eeab17b18c9e1940726967def073ca4571d6bca8578f644fc4b4**.
- `draft-recovery-mobile-browser-02.log`: the complete mobile client passes both
  engines. Native browser file selection and actual local downloads exercise
  review/import/export. A canvas-generated PNG decodes to the expected red pixel;
  native keyboard removal retains missing metadata. The original draft is restored.
  Prior history/session/popup transport cancellation, menu/error/retry, keyboard,
  RTL/touch checks and unchanged-document assertions also pass. No page errors,
  real provider, server sign-in, Orca session or Android is inferred.
- `draft-recovery-final-evidence-01.log`, from `check-draft-recovery.py`, verifies
  exact source/archive membership, branches/bases, terminal test counts, browser
  reports, downloaded recovery data and complete renderer tree digest. It reports
  **fullReleaseAccepted: false**, not a release acceptance marker.

The first mobile recovery fixture assumed the old background-image preview had an
`img` element and timed out. Source review then found the real identity/lifetime/
accessibility defects above; the final check tests decoded pixels and native
buttons rather than overlooking those defects. Build 17 failed due to a shell
working-directory mistake before renderer compilation; build 18 produced
intermediate aiwork020. A stale local i18n declaration caused types-03 to fail;
rebuilding declarations resolved it. A queued-read test needed to count its
intentional initial read after recovery began using full attachment-aware reads.
All failures are retained, not counted as passes. Usual bundle-size, Lit/KaTeX and
ignored fixture `use client` warnings remain.

Durable current source: **source-20261222T080332Z.tar.gz**, SHA-256
**0073363348cdc971fbd60efe5b7dd11fa5a3987d9d3258a97b30aeb3dae6ddd1**,
171 files (138 fork, 33 SDK), unchanged branches/base SHAs. Root harnesses, verifier,
screenshots and download JSON persist separately. Reproduce:

```bash
cd /home/null/projects/betteraffine
python3 -B verification/ai/check-draft-recovery.py
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH BA_AI_RECOVERY_FIXTURE=1 \
  BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-owner-output>" \
  node verification/ai/draft-owner-browser.mjs /dev/shm/ba-ai/affine
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH BA_AI_BUILD=aiwork021 \
  BA_AI_RECOVERY_FIXTURE=1 \
  BA_AI_OUTPUT_DIR="$PWD/verification/ai/<unused-mobile-output>" \
  node verification/ai/mobile-app-browser.mjs /dev/shm/ba-ai/affine
cd /dev/shm/ba-ai/affine
PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH node_modules/.bin/vitest run \
  packages/frontend/core/src/blocksuite/ai \
  packages/frontend/core/src/modules/ai-button \
  packages/frontend/core/src/mobile/modules/back-coordinator \
  --maxWorkers=1 --reporter=dot
```

All launched verification handles are terminal. The owned Android emulator/build
host was not contacted; revalidate live state before reuse. Android remains
**aiwork013**, web/Electron **aiwork002**. Next native work must build the current
Android renderer, refresh only the owned AI emulator, preserve its app/data and
the original comparison emulator, and qualify recovery picker/export, native Back,
IME, offline/cold-process reopening and plugin restoration. Mobile browser results
do not prove any of those native behaviors.

The full goal remains active. Local database deletion/reviewed backup tests do not
prove whole-profile eviction recovery without an external backup or signed-in,
offline cross-account transfer. Additional global-event/initialization and branch/
connector/history-lock reviews remain. Real provider/tool round trips and the full
negative matrix, plugin-only AI updates, approved native-server public-key inputs,
four final clients/backend, clean SDK and three-stage upgrade/CI, complete consumer/
accessibility/performance matrices, signed upgrade, acceptance, rollback/backup,
deployment and exactly four-artifact publication remain required. No gate was
redefined around this checkpoint.

## Native recovery and responsive placeholder follow-up — in progress

The preceding goal turn made progress. This continuation revalidated its exact
archive and the owned `.59` build / `.149` emulator stages. The original emulator
5586 still has versionCode 1, its original install/update times and PID 8653
(`android-original-preserved-05.log`). No Cortex, production, provider/account or
permanent signing changes occurred.

aiwork021 Android build/copy (`build-android-06.log`, `android-cap-copy-06.log`)
and native build 10 passed. APK SHA-256:
`33b42a58ca9b021f75ed46383cd44298bce6b71775b2fd6459046e2b79856af8`.
It has 1,081 exact runtime assets, unchanged 31 DEX/native entries, verified temporary
debug signatures and 16 KiB ELF/ZIP alignment. Installation preserved versionCode 6
and first install `2026-12-22 03:55:03`. Eight Gradle unit reports were reused.
The first copy comparison wrongly treated Capacitor's two empty Cordova stubs and
the source `.gitignore` as mismatches; the strict corrected comparison checks all
renderer files and exactly those generated empty stubs.

`recovery-android-instrumentation-01.log` exposed a fixture race: JavaScript focus
was ready before WebView supplied its native InputConnection. Native build 11
changes only `NativeTextCompositionTest.kt`, waiting boundedly for native focus
and a non-null connection, preserving all Unicode/composition assertions and
cleaning its fixture global. `recovery-android-instrumentation-02.log` passes all
18 tests. The application APK stayed byte-identical; the test APK is now
`ce16df6de7b3742692567f822f3a20d0ecc28bd7c4da901d6c1a8ff52cb578f5`.
Chat run 01 found no WebView because the failed instrumentation run had closed its
activity; it made no UI changes. After an explicit launch, chat run 02 passes real
Gboard typing, selection, Back ordering, draft preservation and transport abort.

`android-draft-recovery.mjs` exercises actual DocumentsUI, native Save as and
trusted picker change events, never substituting a DOM File. Run 01 preserved the
original backup but could not yet find its adb-staged fixture in the picker.
The fixture now requests media indexing and waits for the selected folder's
entries; taps wait for actionability. `recovery-android-drafts-02.log` passes five
checks: Save as cancellation/cleanup; picker cancellation; native Back closes only
review; exact CRLF/Unicode/image/missing-metadata import/export; and deletion of
only the single-record AI draft DB followed by recovery from the native backup.
`recovery-android-cold-01.log` restarts PID 6573→11371 with APK/airplane mode unchanged.
`recovery-android-drafts-reopen-01.log` exports byte-identical recovery after restart
and explicitly restores the original `Hello ` draft. Observer cleanup and zero
page errors are checked; paragraphs stay unchanged. These are isolated synthetic
anonymous/offline cases, not signed-in account transfer or whole-profile eviction.

`recovery-android-plugins-01.log` restores all seven already-approved packages
offline without new approvals/downloads. `recovery-android-boards-01.log` reopens
the real-picker-imported board and existing 24-PNG board, shapes and blank board,
preserving image hashes/geometry and native observer cleanup. Editor run 01 tried
a page-editing gesture while the previous board check had left Edgeless active.
It removed its synthetic paragraph safely. The harness now explicitly enters page
mode; `recovery-android-editor-02.log` passes native typing, selection and deletion
and restores the original paragraphs.

Visual review then found the history placeholder clipped when recovery warnings,
a legacy notice, image and quote crowd the composer.
`recovery-layout-browser-reproduction-01.log` proves its top is 37px above a 98px container. Native
`recovery-android-layout-reproduction-01.log` reproduces the same negative overflow
and restores the original draft before asserting failure. The root cause is
absolute centering with a negative translate. `ai-chat-messages.ts` now keeps the
placeholder in flex flow with automatic block margins: centered when it fits,
scrollable from the start when it does not. Independent mode remains start-aligned.

Mobile **aiwork022** (`build-mobile-20.log`) passes both engines, including the new
620px-height layout check and every recovery/menu/transport assertion
(`recovery-layout-mobile-browser-01.log`). Current regressions remain 444 frontend,
263 host, 162 SDK tests; core types and strict style pass. Current source archive:
**source-20261222T082847Z.tar.gz**, SHA-256
**0a965c3301cc47f4d06e4dc52055c1b7521941811c8bd30393a10c019d292650**,
171 files (138 fork, 33 SDK). Relative to the prior recovery source, only the native
composition test and placeholder CSS changed. `check-draft-recovery.py` verifies
that exact delta, new source/current mobile tree and terminal evidence, while
explicitly excluding Android and full release acceptance. aiwork022 mobile tree:
`dd83ab96f3a89704063c38aba9c52cab9a4041b5a9d8044bd03d73e78f45724a`.

**Current native continuation:** Android renderer aiwork022 build/copy and native
build 12 are terminal success. Build stage remains
`/dev/shm/ba-ai-android-build.Jm5z1eW2`; build-12 PID 943942 is terminal. Exact APK:
`53a7adec0d077bbd4d2fde3e6b503cc3452d6d73e0aa267e1269996b8fadb76b`.
`android-native-artifacts-09.log`, `android-native-signatures-05.log` and
`android-native-identity-15.log` verify assets, signature/alignment and unchanged
DEX/native entries. Upload and install are terminal (`android-native-upload-09.log`,
`android-native-install-08.log`): aiwork022 is installed with first-install time
unchanged and the build-11 test APK retained. The serialized current-renderer run is
tool handle **42500**, log `recovery-final-android-01.log`, driven by
`qualify-android-recovery.sh`. It checks exact APK identities, native layout against
the aiwork021 backup, all 18 instrumentation tests, chat/editor IME, seven cached
plugins, existing boards, fresh recovery/DB-reset, cold restart and original-draft
restoration. Poll that handle / authoritative process state before doing any other
emulator UI work; never restart just because an observation expires. All other
handles from this continuation are terminal at this checkpoint. Preserve the old
APKs/data and original emulator. Native builds still reuse unchanged Rust JNI;
signed upgrade, final clean native build and physical-device coverage remain open.

Latest verified runner state: local parent PID **1500000** (shell parent 1499999)
is live. `recovery-final-android-01-layout.log` and its report are terminal success:
aiwork022 passes the previously failing native geometry check and restores the
original draft with no page errors or observer globals. The pipeline has advanced
through all 18 instrumentation tests successfully on aiwork022 and is now running
the chat phase; later phases are not yet claimed. Continue polling **42500**.

No goal scope has changed. Live provider/tool checks, full negative matrix,
plugin-only AI updates, official server-native key inputs, four final renderers
and compatible backend, complete SDK/upgrade/CI/workflow/performance/accessibility
matrices, final signing, rollback/backup, deployment and publication are all still
required. No release acceptance marker or final commits were created.

## Context lifecycle hardening and requested push checkpoint

The previous status turn was a verified wait: native runner PID 1500000 was
confirmed live, with recovery/cold restart complete and final reopen pending.
This continuation completes that evidence, changes product source and pushes the
requested development checkpoint. No blocking condition or release acceptance
is claimed.

**Native aiwork022 qualification is terminal and successful.** Session 42500
exited zero. Every phase of `recovery-final-android-01` ends in `exit 0`: identity,
crowded layout, 18 instrumentation tests, Gboard chat, editor, seven cached plugins,
existing/native-imported boards, recovery, cold restart and recovered-draft reopen.
Cold restart changed PID 18379 to 24342 while retaining airplane mode and APK
`53a7adec0d077bbd4d2fde3e6b503cc3452d6d73e0aa267e1269996b8fadb76b`.
Native backup prefix `BADraft091d827a92` records exact CRLF/Unicode text, attachment
bytes and missing metadata. Reopening restores the original `Hello ` draft and
removes the fixture observer. This is the previously packaged aiwork022 source,
not evidence for the subsequently changed composer or for a live AI provider.

**Composer lifecycle changes:** owner-bound controls reject retained picker/menu
callbacks after account ABA, host/document/workspace/server/draft replacement,
runtime scope reset, disposal or detach/reconnect. Invalidations clear chips
synchronously; the child input also checks the captured context lifetime before
and after send preparation. Account replacement cannot adopt selectors from an
old runtime before scope initialization. Canonical runtime state initializes
chips without relying on a global user/session gate or stale parent snapshots.
The five duplicate add-source paths now share conversion and guarded dispatch;
late success/failure cannot overwrite a replacement view or re-added chip.
Removal failure restores canonical chips with a generic notification, rather than
silently leaving a removed context active. Raw provider errors are not displayed.
Selected context uses the event payload immediately without an unowned timer,
replacement does not erase the new payload, explicit clearing works, and removal
also clears HTML. Rendering keys distinguish chip kinds, attachment identities
and distinct File objects with identical names. Runtime owners/observers are
released on detach and recreated for the next connected lifetime.

Evidence:
- `composer-lifecycle-reproduction-01.log`: 20 failing regression cases on the
  prior source; the existing same-account positive case passed.
- `composer-lifecycle-frontend-01.log`: **484 tests, 30 files** pass, including
  40 added lifecycle/input regression cases. Focused intermediate run 02 passes
  71 tests; final full-suite coverage includes the later additional cases.
- `push-host-tests-01.log`: **263** pass. `push-sdk-tests-01.log`: **162** pass.
- `push-core-types-01.log`, `push-sdk-types-01.log`: complete configured source
  typechecks pass. `composer-lifecycle-style-02.log`: all five changed TypeScript
  files pass Oxfmt/Oxlint and `git diff --check`. Initial assertion/type/style
  failures remain in their numbered logs, not counted as passes.

The source-only pre-push archive is `source-20261222T085310Z.tar.gz`, SHA-256
`675fac05a75683aa266e72ad49d681726df2455c0f3751d77504b929ac1cd5a4`, with 139 fork
and 33 SDK files against the original development bases. It precedes only the
workflow's new SDK pin. Generated `packages/backend/server/dist-ai/` is now
explicitly ignored and was not committed or pushed.

**Requested push:** `push-sdk-01.log` proves SDK commit
`fa1b52f34519468bdba0e503cbda85ff417181f0` was pushed first to
`b00tkitism/hashieh-extensions`, branch `sdk-ai`. The fork workflow pins that SHA.
`assemble-checkpoint.py` is a one-shot helper guarded against a previously
published fork branch and unexpected source/base/index state; do not rerun it
unchanged. It preserves the complete working tree and the original stage
boundaries while assembling:

1. Host/workspace: `14449c7149219f08b9db7a0862809511596b1267`.
2. Core seams: `32efe37730c5bb46ffa2b946d6c52a93c76d0842`.
3. Distribution: `c876798d237996cc684e1793fcab291252f21fdc`.

`push-checkpoint-series-01.json` records every stage path and tree. The final tree
is `3390df3d419fd133ac232c1ae4ef603350a55268`.
`push-upgrade-replay-01.log` passes all ten upgrade-helper tests and an actual
isolated replay onto original upstream `168c75c38729bb73abfbfbdeee5a1148ff34b978`,
reproducing that tree exactly. This does not certify latest or alternate upstream.
`push-fork-01.log` proves the fork was pushed only to personal remote `hashieh`,
branch `ext-sdk-ai`, with the exact advertised SHA. Both branches were absent
remotely before the push; no force push or existing published-history rewrite
occurred. Both working trees are clean and track their new remote branches.
All commits use the required author/committer identity. No release tag,
production promotion or package publication was performed.

`push-ci-observation-01.log` queries the public GitHub Actions API for these exact
heads: SDK run **51015701795** (`SDK and plugin catalog`) completed successfully;
fork run **51015924211** (`Extension host`) is confirmed **in progress**. Continue
observing that exact fork run rather than creating duplicate workflows. These
observations do not establish final four-client or live-provider qualification.

**Next work remains the full goal.** Rebuild and qualify these composer changes
in actual clients; mobile/Android are still aiwork022 and web/Electron aiwork002.
Finish the global open/send event routing audit, including initial nested mount,
unrelated background views and legitimate peek-to-main transfer. Review selected
snapshot/HTML/markdown delivery into actual requests rather than assuming a
visible chip proves transmission. Real configured-provider/model-to-plugin chat,
plugin-only AI updates, full negative matrix, branch/canvas guards, final backend
public-key inputs, full clean SDK/CI/upgrade/client/accessibility/performance
matrices, final signing, rollback/backup and deployment/publication remain open.
No new native test sequence or client build is running from this checkpoint.
No Cortex, production, original comparison emulator or V11 baseline changes.

## Owned chat routing, React initialization and SDK declaration checkpoint

The previous implementation turn made progress by reproducing routing defects;
the intervening status answer did not resolve them. This continuation fixes the
observed React regression, extends coverage, diagnoses the local equivalent of
the failing CI composite and validates the changed mobile client. The full goal
remains active, with no blocker or narrowed acceptance criterion.

**Request ownership and routing:** open/send channels capture account identity,
provider identity/workspace, editor/store/document identity and a bounded
30-second monotonic lifetime. Account/provider ABA, superseding open/send,
invalid source identity and expiry invalidate pending delivery. Input alone
consumes a matching event; unrelated content/input instances cannot clear it.
Consumption clears replay without prematurely invalidating parent context work.
Copied context arrays avoid caller mutation; cleanup releases monitors and timers.
Preview-to-main transfer captures selection before closing the preview, preserves
the original deadline/owner, and adopts only the same workspace/document. Readiness
and current-host lookup handle delayed editor mounting and mode replacement.
Desktop and mobile open only the eligible target; background previews no longer
navigate in response to unrelated events. Deferred input delivery is cancelled on
local/runtime/draft changes, respects newer typing and supports explicit empty
prefills. Supplied context no longer requires `fromAnswer` to avoid re-extraction.

**Initial React ownership:** moving initialization to a layout effect exposed a
Strict Mode ordering regression: initialization ran while the runtime was still
disposed because `attach()` lived in the later external-store subscription.
Ownership now attaches in the same layout effect before initialization; merely
subscribing cannot revive a disposed runtime. Tests cover late completion of the
first Strict Mode request, replacement/null runtime, observer release and queued
composer context in both ordinary and Strict Mode mounts.

Current-source evidence:
- `chat-routing-reproduction-01.log`: four original routing/context failures.
- `chat-routing-regressions-01.log`: test-cleanup contamination, retained as a
  failed harness run; subsequent cleanup guards closed subjects.
- `chat-routing-regressions-02.log`: 122 focused cases pass before React review.
- `chat-routing-react-reproduction-01.log`: initial ownership erases selected
  chips; `chat-routing-regressions-03.log` then exposes the Strict Mode regression
  (125 pass, one fails). Neither failure is counted as a pass.
- `chat-routing-regressions-04.log`: all 126 focused cases pass after attachment
  ownership fix. `chat-routing-runtime-05.log`: 43 composer/runtime cases pass,
  including the additional Strict Mode and replacement cases.
- `chat-routing-frontend-01.log`: **533 tests across 32 files pass** against the
  final changed source. Counts overlap; do not sum focused and full runs.
- `chat-routing-types-03.log`: complete core source typecheck passes.
  `chat-routing-style-02.log`: all 15 changed/new TypeScript files pass strict
  Oxlint/Oxfmt; both repositories also pass `git diff --check`.

**Exact-build SDK drift:** fork Actions run **51015924211** is now terminal.
`push-ci-observation-04.log` records success for upstream, both web-regression
shards and desktop contract, with only mobile-and-SDK failing at
`Check plugins against this exact build`. Public job logs returned 403 in the
earlier observation, so the exact remote subcommand is not directly verified.
Local ordered replay passed runtime parity, three real-host consumers, 26 kit
cases, an independently packed author with 16 tool cases and two AI consumers,
then failed read-only `upgrade` on the single missing `createElementData`
declaration in `SurfaceBlockModel`. The pushed fork already contains that seam;
the SDK export was stale. The corrected declaration now matches generated output
exactly rather than weakening the drift check or using `--write` to mask changes.

`push-ci-local-{parity,host,kit,kit-packed,ai}-01.log` records those integrations.
`push-ci-local-upgrade-01.log` preserves the failure;
`push-ci-local-upgrade-02.log` verifies **322 declarations, 13 shared entry points
and seven plugins** without writing source. `push-ci-local-sdk-01.log` passes both
SDK typechecks, **162 SDK tests**, catalog build, two packed AI consumer tests and
**15 marketplace tests**. Local dependencies are linked existing installations,
not a clean `npm ci`; full clean CI after updated publication remains required.
The SDK declaration fix is not yet committed or pinned into a new fork revision.

**Actual rebuilt mobile client:** `build-mobile-21.log` builds **aiwork023** from
the current source, including composer/routing fixes. Existing bundle-size
warnings remain and are not performance acceptance. There are **1,379 files**;
`chat-routing-mobile-aiwork023.sha256` has manifest SHA-256
`671748cf194c04d1d32ba3e86ce2d105357e926edeefd5be0e804b875ba79a9a`.
No plugin manifests are bundled. `chat-routing-mobile-browser-02.log` passes
Chromium 145.0.7632.6 and WebKit 26.0 with no page errors. The test-only workflow
locates the already bundled event module through the bundler runtime, not a
second copy of the channel. It verifies wrong-editor rejection, opening the
mobile dialog from a queued request, exact prompt/quote/selected HTML/markdown
after runtime initialization, single consumption and explicit empty prefill.
Both engines also pass the existing recovery import/export/cancel/image preview,
history cancellation/retry/tab focus, menus, touch targets, RTL and disabled-AI
editor-integrity checks. Both queued-context screenshots were visually reviewed.
Run 01 failed only because the fixture matched event users as well as the event
definition; the corrected matcher is unique and the failure log remains.

These are real bundled-client routing/UI checks with unavailable or synthetic
GraphQL responses, **not real provider/model/tool execution or proof of selected
content reaching the model**. They do not qualify desktop/peek UI, Android,
screen-reader speech or final performance. No Android installation changed.

Source archive **`source-20261222T092126Z.tar.gz`**, SHA-256
**`28f092775997c41f9b6cf7c618ccfa19a2e5b55051cbc8237ecc505c1f03acb7`**, contains
15 fork files and the one SDK declaration, based on c876798d2379/fa1b52f34519.
Its JSON manifest records complete base SHAs and paths. Published branches retain
their earlier heads; no commit/force push/history rewrite occurred. Do not rerun
the one-shot assembly helper on an already published branch. A future publication
must retain the required three-stage fork structure without silently rewriting
published history.

**Next work remains the full handoff:** finish selected-source payload delivery
through runtime, request parameters and backend prompt handling (a visible chip
is insufficient); bind asynchronous source extraction to capture-time ownership;
review send-time context snapshots/retries; validate desktop/peek and final native
clients. Real configured-provider/model-to-plugin checks, clean SDK/CI, alternate
upstream replay, final four-client/backend builds, signing, accessibility,
performance, rollback/backup and release qualification all remain open. No source
or runner is blocked on those while actionable local work remains. Cortex,
production, baseline sources and the original comparison emulator are untouched.

## Explicit selected context and captured sends checkpoint — native build active

The preceding goal turn was progress: routing/React fixes, SDK declaration repair
and actual mobile browser qualification. This continuation adds source changes
and evidence for selected payload delivery, without changing the full objective.

Three new regressions in `selected-context-reproduction-01.log` fail on the prior
source: the composer drops quote/Markdown/canvas/HTML content, the request action
mapper drops selected fields, and a pending send reads replacement sources rather
than those accepted with the original prompt. The input now takes only finished
selected chips plus the explicit quote/Markdown, avoids duplicate strings and
omits removed/candidate selection payloads. Runtime contexts use the existing
typed chat context contract instead of untyped docs/files. The action mapper
forwards `selectedMarkdown`, `selectedSnapshot` and `html` alongside source refs.

The runtime captures context, attachments, source/focus selectors, required doc
IDs, reasoning, route and tools configuration before asynchronous session/editor
work. New composer edits no longer replace the in-flight payload. Success removes
the originally consumed attachment/source entries rather than clearing all newer
ones; a newer text draft is retained. An explicitly empty input no longer falls
back to unrelated previous composer text. This does not yet certify every
same-object/text ABA edit, selection changes during input-side image preparation,
or pre-message retry path; those remain review work, not claimed solved cases.

Evidence:
- `selected-context-regressions-01.log`: **143** input/runtime/request tests pass.
- `selected-context-frontend-01.log`: **537 tests across 32 files** pass, including
  the later empty-input regression. Focused counts overlap with this full run.
- `selected-context-types-01.log` and `selected-context-backend-types-01.log`:
  core and backend source typechecks pass. `selected-context-style-02.log`:
  all 23 changed/new TypeScript/JSON files pass strict style. Both repos pass
  `git diff --check`.
- `build-mobile-22.log`: mobile **aiwork024** builds successfully with the existing
  bundle-size warnings. **1,379 files**, no plugin manifests. Manifest
  `selected-context-mobile-aiwork024.sha256` SHA-256:
  `f872b8e54aea633df6eb494b2ee527a66deef5b38154606ccac47598f5543f31`.
- `selected-context-mobile-browser-02.log`: Chromium 145.0.7632.6 and WebKit 26.0
  pass full-client checks without page errors. A synthetic session is created;
  clicking Send produces the actual multipart GraphQL message with exact selected
  Markdown, canvas JSON, HTML and original prompt. Message creation deliberately
  returns unavailable, so no successful generation/provider call is implied.
  Both `*-selected-message.json` payloads are saved in that run's output directory.
  Routing, single consumption, empty prefill, reviewed recovery/import/export,
  history cancellation/retry/focus, menus, RTL, touch targets and disabled-AI editor
  integrity continue to pass. Run 01 failed because the fixture assumed JSON for
  the actual multipart upload operation; the fixture now parses FormData and
  normalizes the operation name without changing product transport.

**Native/backend prompt boundary:** the chat user template now includes explicit
text/Markdown, canvas snapshots and HTML, each labeled untrusted data rather than
instructions. Existing native rendering already accepts those parameters and
enforces its session byte budget; no renderer implementation, model/provider
configuration, license verification or public-key inputs were changed.
`native-prompts.mjs` now compares all compiled message templates as well as configs,
checks selection rendering in new/existing conversations and rejects oversized
selected input through the existing byte-budget check. A new backend regression
uses the real message/turn adapters, ConversationHost parameter projection,
ChatSession, PromptService and native renderer rather than a prompt mock.

`selected-context-native-old-01.log` rejects the old addon's stale template.
`selected-context-backend-old-01.log` fails the new backend regression with the
old addon because explicit selected values are absent. These are negative controls,
not evidence of a passing updated native/backend candidate.

**Live native build — do not restart:** `selected-context-native-start-01.log` and
`native-build-20261222T092644Z.txt` record `root@192.168.186.149`, owned stage
**`/dev/shm/ba-ai-native.tLiC7ajK`**, launcher **3706030**, source archive SHA-256
`a8147fbb4acbd864e56b542ecf80d92db08e68c5a0e4e1b26965a1b3b4be14f4`, prompt SHA-256
`ce4b0505c086cd3e58c8c00c5ac53bc32c319bb45f92c37ee6f1bb626925df24`, Rust **1.97.1**.
The build helper optionally copies a completed, same-toolchain owned Cargo cache
into a new stage after ownership/exit checks. It does not share mutable cache files
or rewrite the previous source/artifact. Here the copied cache comes from
`/dev/shm/ba-ai-native.eIYFBv0J`; only the new server-native crate recompiles.
At **09:32:30 UTC**, `selected-context-native-progress-01.log` confirms launcher
3706030, cargo 3706105 and rustc **3706156** alive, with 335 seconds of compiler
CPU time. No exit file existed. Resume the same job; an observation timeout is not
failure. After terminal success, preserve the old addon, copy/hash a separately
named new addon, run `native-prompts.mjs` against it, then update only the active
scratch binding and run the complete backend boundary suite. The current binding
still points to `/tmp/opencode/ba-ai-runtime-v1/server-native-ai.node`.

Source archive **`source-20261222T093230Z.tar.gz`**, SHA-256
**`04a0202add47473ebc1fe7ea5a620329ed31e189aae2c06dc3431bc37607f73f`**, records 23 fork
files and the SDK declaration against the unchanged c876798d2379/fa1b52f34519 heads.
No new commit/push, signed/native app installation, service replacement or release
promotion occurred. Android remains aiwork022; web/Electron remain aiwork002.

Further review targets, not acceptance claims: preserve the captured payload when
initial session/message preparation fails and Retry is used; ensure historical
selected metadata remains available to later follow-ups, rather than only the
current user template; capture producer ownership before asynchronous selection
extraction; cover selection changes during image preparation and exact ABA edits.
Current native session history projects previous turn content directly, while
latest params are rendered separately, so prior selected metadata needs explicit
verification. Finish desktop/peek and final native-client qualification, real
provider/tool round trips, clean SDK/CI and updated pins, upstream replay, final
four clients/backend, accessibility/performance, signing, backup/rollback and
release acceptance. No missing provider/key input blocks the remaining local work.
Cortex, baseline checkouts, production and the original emulator remain untouched.

## Captured sends, durable retries and native history checkpoint

The preceding goal turns made progress: reproduced failures were fixed, two native
jobs completed, actual bundled-client checks advanced and the latest Android
renderer was rebuilt. The full objective remains active. Cortex access remains
prohibited; no provider/account changes, production replacement, permanent signing
changes, baseline edits, original emulator replacement, commits or pushes occurred.

### Send and recovery boundaries

- Runtime retries retain the original prompt, explicit selected text/snapshot/HTML,
  attachments, source/focus selectors, model and tool preferences until message
  persistence is acknowledged. Retry ownership binds the actual local user-message
  object, runtime scope and session; local messages can have empty IDs. A failure
  after persistence retries generation without resubmitting the message. Scope,
  session, disposal and superseding-message changes release the retained request.
- `onAccepted` still means local acceptance. The new local-only `onPersisted`
  callback clears composer/draft state only after message creation succeeds.
  Connection, draft, runtime and composer ownership are revalidated. Request action
  history/events omit the acknowledgement callback instead of retaining UI closures.
  Programmatically queued prefills are written to the draft, not only the textarea.
- General network/timeout failures now expose the native Retry action rather than
  raw diagnostics or only Contact support. Retry targets are at least 44px tall;
  keyboard retry preserves the next draft and does not add another local user bubble.
- `AIChatRuntime.prepareSend` captures all send state synchronously before image
  preparation. The returned submission is single-use and bound to the request
  generation, so Stop, disposal, session changes and a competing send invalidate it.
  Later source selections/model choices cannot replace the original request, and
  completion preserves newer composer content. Attachment previews are copied.
- `CopilotClient.createMessage` validates the actual GraphQL acknowledgement as a
  nonblank string. Missing/malformed acknowledgements raise a sanitized error before
  any text/image/plugin generation transport or persistence callback starts. Plugin
  generation still cleans up its isolated session and classifies this as transport
  failure; no invalid identity is treated as saved content.
- Channel termination retains ownership through cleanup and terminal notifications.
  Reentrant complete/error/unsubscribe calls cannot replace the original terminal
  event or recursively emit null notifications. Timers/account subscriptions are
  released, and ordinary later unsubscription remains possible.

### Native history and backend

The current-selection build in `/dev/shm/ba-ai-native.tLiC7ajK` completed. Its
immutable local addon is `server-native-ai-selected.node`, SHA-256
`97c044adf840c532960b068a24fc8c9c0dcd5b7af18d89f78cb9ee6775b82798`.
It passes all 64 prompt/template comparisons and current selected-context checks,
but `native-history-reproduction-01.log` proves prior selected context was lost.

`session.rs` now projects selected context on historical user turns using that
turn's own parameters and existing prompt template. It preserves roles, attachments
and literal template-looking input, leaves ordinary/assistant turns unchanged and
counts the rendered historical selection against the existing byte budget before
choosing a contiguous history suffix. Projection is lazy rather than cloning the
entire conversation.

Both owned `.149` jobs completed from source archive SHA-256
`648fcf5d6c66b06de0d2a31dd9db0725cad2f3ff163ee8cba3f0587276eb3104`:

- Release stage `/dev/shm/ba-ai-native.j3WSNEYy`, exit 0, 13m54s. The immutable
  `/tmp/opencode/ba-ai-runtime-v1/server-native-ai-history.node` has SHA-256
  `f67132cac7ddd3258c685e3c87ab4ac5a158ec5d0caeb106dbbe42fedf951fd6`.
- Actual Cargo test stage `/dev/shm/ba-ai-native.pu7YIt4I`, exit 0, seven passing
  prompt/session tests. This was a real filtered library test build, not a copied
  cached `.so`. `native-history-tests-complete-01.log` records terminal evidence.
- `native-history-prompts-01.log`: 64 compiled configs/templates match source;
  both plugin tools, fresh/current/historical selections, role separation and byte
  budgeting pass against the actual addon.
- `native-history-binding-01.log`: only the active scratch checkout's native symlink
  changed. Original and current-selection addons remain unchanged. The subsequent
  `native-history-backend-01.log` passes 19 backend boundary tests with this binding.

The approved commercial verification public-key inputs are still unavailable;
probes report no commercial key and no valid bundled self-host entitlement. This is
development verification, not production licensing parity. No license bypass,
provider configuration, live model call or running backend replacement occurred.

### Reproductions and current evidence

Keep the failed runs; overlapping focused suites must not be added together.

| Evidence | Actual scope/result |
|---|---|
| `chat-retry-reproduction-01.log` | Original retry payload/acknowledgement failures. |
| `chat-retry-ui-reproduction-01.log` | Missing generic Retry and exposed diagnostics. |
| `unpersisted-draft-mobile-reproduction-01.log` | aiwork026 loses stored queued input after a rejected send and chat close. |
| `chat-retry-touch-reproduction-02.log` | aiwork027 Retry is only 30px high. Run 01 had a harness pending-wait masking failure. |
| `persisted-draft-frontend-02.log` | 553 tests before the three latest hardening fixes. |
| `message-ack-reproduction-03.log` | Real CopilotClient accepts malformed GraphQL message identities in streamed/collected/image paths. Run 02 lacked a mocked GraphQL export; it is fixture failure, not product evidence. |
| `message-ack-mobile-reproduction-01.log` | aiwork028 never reaches the required error state for a synthetic empty acknowledgement. It times out; do not infer an unrecorded runtime state. |
| `channel-terminal-reproduction-01.log` | Reentrant terminal callbacks replace the owning terminal event. |
| `prepared-send-reproduction-01.log` | Image preparation substitutes later attachments/sources/focus/model/tool/reasoning state. |
| `prepared-send-regressions-01.log` | 210 focused tests across five files pass. |
| `prepared-send-frontend-01.log` | 568 pass; one outdated fixture still expects send dispatch rather than prepared submission. |
| `prepared-send-frontend-02.log` | All 569 tests / 32 files pass after updating that fixture and strengthening cancellation checks to observe actual request execution. |
| `prepared-send-host-sdk-01.log` | 263 host, 162 SDK tests, runtime/API parity, both SDK types, 322 declarations, 13 shared entry points and seven plugin compatibility checks pass. |
| `prepared-send-types-01.log`, `prepared-send-style-01.log` | Core types and strict changed-file style pass; final test-only fixture checks are recorded separately. |
| `build-mobile-27.log` | aiwork029 mobile build passes. |
| `prepared-send-mobile-{retry,reopen,ack-retry,ack-reopen}-01.log` | All four scenarios pass Chromium and WebKit on the actual aiwork029 bundle, including recovery/history/layout/RTL checks; malformed acknowledgements start no generation transport. |

Browser session responses are synthetic. Message creation is either deliberately
404 or returns a synthetic malformed acknowledgement. These runs prove wire payload,
client routing, retry and draft behavior, NOT real provider/model execution, signed-in
server operation, desktop/Android equivalence or final release acceptance.

### Source, renderer and native continuation

Current dirty-source archive `source-20261222T101120Z.tar.gz`, SHA-256
`f79cbde3ffdd96e679a35c256f8dbfc71c914a7d1402d243fd89f4781d117b4d`, contains
30 fork files and one SDK declaration against the published heads at the top.
`prepared-send-source-provenance-01.log` verifies every archived file against the
working trees. Its only changes from the aiwork029 build-time source archive
`source-20261222T100831Z.tar.gz` are two test fixtures; production source is identical.
The archive is a dirty-file overlay, not a full checkout export.

`prepared-send-mobile-aiwork029.sha256` records all 1,379 renderer files; manifest
SHA-256 is `ef75bba076b98e765e01e83e8075f93315b42107eceb30b77eea161bc156243d`.
The prior verified aiwork028 manifest is `persisted-draft-mobile-aiwork028.sha256`,
SHA-256 `0826e9cd8f18a07694fb48e05f14c6f3fc875adac5ef8c5d2462487bd7c1b2c6`.

Android aiwork029 builds in `build-android-08.log`. `android-cap-copy-08.log` verifies
1,080 exact renderer source files and the two generated empty Cordova stubs. The
owned `.59` stage `/dev/shm/ba-ai-android-build.Jm5z1eW2` had terminal build 12 and
53GiB free; build 13 is being staged by tool handle **34847**, logged in
`android-native-refresh-13.log`. Revalidate that handle/stage rather than restarting
on an observation timeout. The helper requires unchanged native/bridge inputs,
unique paths and terminal prior jobs. It retains prior assets, and uses the existing
verified JNI input; this is not clean Rust/release-signer qualification.

The owned `.149` emulator `/dev/shm/ba-ai-android.UpjqcLKx`, serial 5588 / ADB 5171,
is live (emulator PID 2688988, ADB 2688959 at observation). No new APK is installed
yet. Its current app remains aiwork022, SHA-256
`53a7adec0d077bbd4d2fde3e6b503cc3452d6d73e0aa267e1269996b8fadb76b`; the test APK
remains `ce16df6de7b3742692567f822f3a20d0ecc28bd7c4da901d6c1a8ff52cb578f5`.
`android-original-preserved-06.log` confirms original emulator 5586 is live with
versionCode 1 and unchanged first-install/update time `2026-12-21 23:40:50`.
Its old app PID is no longer live; no app restart or change was performed there.

### Native installation and newer-upstream continuation

Build 13 is terminal success (`android-native-build-13.log`): 210 Gradle tasks,
five executed and 205 up-to-date. `android-native-artifacts-10.log` checks exact
APK asset membership/bytes (1,081 runtime assets), bridge JSON and the eight existing
unit reports. The reports are reused, not eight newly executed tests.
`android-native-identity-16.log` verifies all 31 DEX/native-library entries remain
identical to aiwork022. `android-native-signatures-06.log` verifies the temporary
debug signature/certificate and 16KiB ZIP alignment. Existing ELF qualification
applies only to those identical reused native bytes, not a clean Rust release build.

Upload 10 and install 09 are terminal success. Only owned emulator 5588 was updated
with `-r -t`; versionCode 6, first-install time `2026-12-22 03:55:03`, app data and
the existing test APK are preserved. Installed aiwork029 APK SHA-256:
`90bec70b1196c8100ee934c55690b01c96d841fc84c95c37aef4c215d0ccb21d`.
Older immutable debug APKs remain in the owned stage. No plugin install phase was
rerun; qualification must use the existing seven-plugin offline cache.

Native qualification run 01 stopped in the layout fixture: the older recovery
file was below the first Downloads page, while the harness only reread that page.
The recorded file still exists with its exact expected digest; the original draft
and document were unchanged. Native DocumentsUI filename search was added. Run 02
then exposed a fixture selector mistake: Android uses `AutoCompleteTextView` for
the search field, not `EditText`. The helper now selects the actual stable
`search_src_text` resource. Recorded screenshots/XML retain both failures. The
picker was cancelled using a foreground-package guard; no data was cleared.
The first reset probe used an unsupported dumpsys subcommand and performed no action;
reset probes 02/03 succeeded. These are harness failures, not missing backup bytes.

Run 03 exposed another fixture issue: matching only the filename selected the search
query field instead of the actual file result. Its screenshot/XML show both nodes.
Selection now also requires the file title resource. Failure cleanup cancels only
foreground DocumentsUI before trying to restore WebView instrumentation; background
WebView evaluation had stalled cleanup after the already-recorded failure. A guarded
manual picker cancellation released run 03, which remains a terminal failure. The
first reset-04 final-focus probe observed a transient null focus; the next read
confirmed the unchanged owned app in the foreground. No app data was reset.
New partial reports reset inherited success flags instead of carrying prior-run
`originalDocumentIntact`/`observerRemoved` assertions into a failed run.

The serialized fresh run **prepared-send-android-04** is terminal success; tool
handle **43914** was consumed with exit 0. All ten steps pass: identity, layout,
all **18 instrumentation tests**, real Gboard chat/editor behavior, seven cached
plugins offline, boards, actual native backup/import and isolated draft-database
deletion/recovery, cold restart and exact recovered-draft reopening followed by
original-draft restoration. The owned app process changed from 1974 to 8794;
APK bytes, app data and airplane mode were preserved. No UI runner remains from
this workflow. Original comparison emulator preservation is separately recorded
in `android-original-preserved-06.log`.
English key taps are not composition proof; Unicode InputConnection composition
is covered by the separate native instrumentation test.

Visual review of the layout screenshot showed an existing scroll offset, even
though content is no longer positioned above its own container. The harness now
also checks that real native touch scrolling reaches the beginning of crowded
history. This assertion was added after run 04's layout step and was then verified
separately by **`prepared-send-android-scroll-01.log`**, terminal exit 0. Real native
swiping changes scrollTop from 115 to 0; placeholder and viewport tops both become
121.5 CSS pixels. The saved start screenshot was visually inspected. Actual
DocumentsUI recovery restores the original draft, document bytes remain intact,
the observer is removed and there are zero page errors. This is aiwork029 proof,
not qualification of the subsequent stream-protocol source changes.

`upstream-observation-01.log` records a genuinely newer canary:
`75496a57da74114dd7f56b5d783bfd2df2f10b8c`, 91 changed files relative to the
candidate's base, predominantly backend/native embedding/storage/read paths.
The only non-backend change is `.github/workflows/build-test.yml`. It was fetched
into private stage `/dev/shm/ba-ai-upgrade.VGeBCx70`, not the baseline object store.
The private repository reads baseline objects through an alternate; all new indexes,
objects and working files live in the owned stage. No new commits, branch creation,
published-history rewrite or active-source rebase occurred.

`preview-upgrade.py` constructs the host/core/distribution stages using independent
indexes and cached three-way application. It incorporates all current dirty core
files, including untracked files, checks source digests and verifies the active
checkout's index is unchanged. Current-tree and direct/forward preview evidence:

| Preview | Resulting distribution tree |
|---|---|
| `upstream-preview-original-01.log` | `baff49722eb139895e415d640854211f05787bc8`, exactly the current candidate plus its dirty overlay |
| `upstream-preview-latest-01.log` | `31ffdc239a79d94ac15ba32ed0ff780f3cefd790` on canary `75496a57…` |
| `upstream-preview-alternate-01.log` | `5a00b63ebb6a1c99a5bf54c115258ced5ee99df3` on `c1e42b63ff4b61862f2a036d3533143fbb12e271` |
| `upstream-preview-forward-01.log` | Alternate-to-latest replay reproduces **all three** direct-upgrade stage trees |

These are source-tree proofs, not committed release series or completed CI. Reports
explicitly keep `buildAndRuntimeQualified: false`. The latest tree is materialized
at `/dev/shm/ba-ai-upgrade.VGeBCx70/latest-source`, with detached HEAD at the new
upstream commit and the candidate staged in its own repository. Its working files
match the staged preview. Local workspace dependency identities and 5,923 existing
declarations/data files were prepared without overwriting baseline outputs.

`upstream-latest-contract-01.log` passes 263 host tests, runtime/API parity and all
322 declarations / 13 shared entry points / seven plugins, then fails core types
because generated template JSON was not prepared in the new checkout. Generating
the templates resolves this environment issue: `upstream-latest-types-02.log`
passes both core and backend source types, with no tracked working-file changes.
`upstream-latest-frontend-01.log` now passes all **569 frontend tests / 32 files**
on the actual materialized latest-upstream candidate.

The latest upstream changes native implementation/ABI, so the existing candidate
addon is NOT reused to claim upgraded-backend qualification. The separate development
native rebuild on `.149`, stage `/dev/shm/ba-ai-native.7ElyaEVw`, completed successfully
in 13m14s. Source archive SHA-256
`b0ced16532c3376fb8cde59f0df58d3b1ec80c230155a097b402917412654c3f`, toolchain
1.97.1, prompt SHA-256 `ce4b0505c086cd3e58c8c00c5ac53bc32c319bb45f92c37ee6f1bb626925df24`.
The independent cache copy comes from completed `j3WSNEYy`. See
`native-build-20261222T102108Z.txt`, `upstream-native-complete-01.log` and
`upstream-native-build-01.log`. Approved licensing keys are still absent.

A separate actual Cargo prompt-test build from the **same source archive hash**
also completed on `.149`: stage `/dev/shm/ba-ai-native.HgEEzD7b`, seven tests pass
after a 12m52s release-profile compile. Record:
`native-build-20261222T102926Z.txt` / `upstream-native-tests-start-01.log`.
`upstream-native-tests-complete-01.log` verifies ownership, matching source digest,
all seven test names/results and the recorded remote exit 0. Both native jobs are
terminal; do not restart them based on the historical progress log.

The immutable local `server-native-ai-upstream.node` SHA-256 is
`717ad8d5665862675e4b438ce90b677a6d376378df1499392082299c264327fb`.
`upstream-native-prompts-01.log` verifies 124 BackendRuntime and 29 StorageRuntime
methods against this upstream's declarations, all 64 prompt configurations, tools,
current/historical selections, roles and budgets. The ABI checker invokes no runtime
methods. Its intentional old-addon negative (`native-runtime-api-latest-old-addon-01.log`)
fails at the new `BackendRuntime.embeddingEnabled` method; old-addon reuse is not
an upgraded-backend proof. Only the isolated upgraded checkout binds this new addon.
`upstream-native-backend-01.log` passes 19 boundary tests using that actual binding
and its own prelude/loader. Original-base source still binds the separate history
addon. Both are development builds without approved commercial key inputs.

Web and Electron renderer rebuilds now pass as **aiwork029** in `build-web-02.log`
and `build-electron-02.log` (canary web, stable desktop). These are renderer builds,
not Linux packages, release artifacts or runtime qualification. Old aiwork002
renderer manifests were retained first. `current-renderer-identities-01.log`
checks all four distributions' HTML identities and absence of bundled plugin
manifests, explicitly without claiming runtime qualification. Current manifests:

- `current-web-aiwork029.sha256`: 1,022 files, manifest SHA-256
  `4098b126aaa68f190c0104a59bc31d9bb9549209ac1ceb03ffee26d73a8b8e48`.
- `current-electron-renderer-aiwork029.sha256`: 1,214 files, manifest SHA-256
  `eeca9506310a233cd0f7dd647879a3793b1d0f89c1fb6bc964c6b37ffc3fb763`.

The user answered the branch-creation question **"yes create"**.
`candidate-branches-01.log` is terminal success: active branches are now
`ext-sdk-ai-candidate` and `sdk-ai-candidate`, at unchanged c876798d / fa1b52f heads.
The command verifies byte-identical porcelain status and unchanged original branch
heads. All source edits were preserved; no commits or pushes occurred. Authorization
is for new candidate branches, not rewriting/force-pushing published history or
production release/deployment.

### Explicit chat-stream completion checkpoint

`chat-stream-reproduction-01.log` contains five failing regressions against the old
ordinary chat reader: buffered final events disappear, empty/partial/already-closed
connections falsely succeed and cancellation stalls without another network event.
`chat-stream-backend-reproduction-01.log` shows all four ordinary SSE endpoints
lacked an explicit completion event. These are retained negative controls.

The ordinary reader now accepts only version-1 completion, drains queued text and
attachments, rejects bare EOF and malformed completion, remembers errors while a
consumer is paused and guards terminal reentrancy. Abort wakes pending iteration
immediately; consumer exit removes listeners and timeout handles. Pending buffers
are capped at 4,096 events and 4Mi UTF-16 code units. The backend adds completion
after the actual source ends, only if not aborted and no error was projected.
The shared ping helper also terminates safely for synchronous source/error results.
Existing plugin completion remains covered. No provider or production server used.

This changes the client/backend protocol: deploy the matching backend before these
clients. Older clients ignore its additional completion event; the new client fails
closed against a legacy backend that ends with bare EOF. Do not silently restore
the ambiguous legacy success path as a compatibility workaround. Mixed-version
deployment and rollback verification remain open.

- `chat-stream-frontend-01.log`: 39 focused tests pass after replacing the old
  already-closed service fixture with a real completion event.
- `chat-stream-frontend-02.log`: **601 tests / 33 files** pass, including the expanded
  completion/error/cancellation/buffer matrix and streamed/collected/image paths.
- `chat-stream-backend-02.log`: **24 boundary tests** pass with the original-base
  history addon, including success/empty/failure/cancel and projected action errors.
- `chat-stream-types-01.log`: core and backend source types pass.
- `chat-stream-style-01.log`: configured formatting, strict lint and diff check pass.
- `chat-stream-source-01.log`: archive `source-20261222T104551Z.tar.gz`, SHA-256
  `73001a540ba5ad2dbb4bc141e2a2f91a595d309216188d6e61ff44ba8bf9b23e`, exactly verifies
  33 fork files / one SDK declaration, unchanged heads and the new candidate branches.
- `build-mobile-28.log`: **aiwork030** builds, with the existing asset-size warnings.
  The new real-browser SSE workflow is running in `chat-stream-mobile-01.log`; it
  uses synthetic session/message/SSE responses, not a live model.

Android/web/Electron remain aiwork029, predating this fix. The stream overlay's
latest/alternate/forward previews and materialized upgraded-source checks must be
refreshed; earlier successful upgrade reports are not proof for these new files.

### Structured retry continuation — 22 December, 10:55 UTC

The stream workflow now uses the actual browser EventSource and real application
controls, with synthetic session/message/SSE responses only. Retained failures:

- `chat-stream-mobile-01.log`: aiwork030 used CDN URLs; the reserved-domain fixture
  refused those requests before application start. Build 29 explicitly supplies
  `PUBLIC_PATH=/`, producing aiwork031. The old output manifest remains recorded.
- `chat-stream-mobile-02.log`: the fixture tried clicking a New chat button while
  the initial draft only has a labeled group. It now reuses the visible draft and
  clicks the real new-session control only when available.
- `chat-stream-mobile-03.log`: genuine Chromium product failure. After a disconnected
  answer, Retry produced `First lastFirst last` instead of `First last`.
  `resetLastAssistantMessage` cleared plain text but retained structured output.
- `chat-stream-retry-reproduction-02.log`: three corrected regressions fail on the
  old implementation, including retained output for persisted and unpersisted sends.
  Reproduction 01 used the wrong composer action name and is not newer-draft proof.
- `chat-stream-retry-checks-01.log`: all 110 runtime tests pass after the fix; source
  types then reject incomplete GraphQL fixture fields. Those fields are corrected
  with the real nullable shapes rather than a suppressing cast.

The retry reset now creates a fresh assistant placeholder rather than spreading old
response data. Old tool results, attachment references and message IDs cannot survive
into a new answer; history identity refresh can populate the new ID. Prior messages
and a newer composer draft remain unchanged. Current source still has 33 fork files
and one SDK declaration. `chat-stream-source-02.log` verifies the archive above;
`chat-stream-retry-provenance-01.log` proves only runtime.ts and runtime.spec.ts
changed since the qualified backend/native/SDK source. Those inputs are identical.

`build-mobile-30.log` builds **aiwork032**. `chat-stream-mobile-identity-02.log`
records 1,379 files, no bundled plugin manifests, manifest SHA-256
`3994225e4fe934d949c4da7ee2cb9cdf3782d76a11fa59c9c7cd6225843e1d33`.
Android/web/Electron remain aiwork029. Browser run **chat-stream-mobile-04** is active
under handle **16199**: Chromium completion and disconnected-stream retry have passed
so far; remaining scenarios/engine/full recovery checks are not yet claimed.

Before this two-file fix, `chat-stream-host-sdk-style-01.log` passed all 32 changed
TS/JSON formatting/lint checks, 263 host / 162 SDK tests, API parity, both SDK types,
322 declarations / 13 shared entries / seven plugins against actual newer upstream.
`upstream-stream-frontend-01.log` passed 601 tests and
`upstream-stream-types-backend-01.log` passed core/backend types and 24 boundary tests
with the matching new addon. These logs remain valid for their recorded source.

All four **upstream-preview-{original,latest,alternate,forward}-stream-03** previews
pass with the retry fix. Original candidate tree:
`eff0651c0c8d57ffa8833a329eaca68bc79bf19b`. Latest distribution tree:
`77e4873c1817d4a12585b39805d6d709034a7742`; its host/core trees are
`f2fb65578257927a42058060a2188ddca0520506` /
`de5c8ba0bf573c2147b4e50c3fd8f4181b2ff286`. Alternate-to-latest replay reproduces
all three stages. These are tree proofs, not new commits or clean CI.
The private latest-source checkout is updated only by the two retry files.
Full reruns remain active: **89560**, `chat-stream-retry-checks-02.log`, original
frontend/core types; **68380**, `upstream-stream-retry-checks-01.log`, actual upgraded
frontend/core types. Native jobs are all terminal success, not still running.

### Session/draft continuation — 22 December, 11:02 UTC

Both prior full checks are terminal success: `chat-stream-retry-checks-02.log` and
`upstream-stream-retry-checks-01.log` each pass **604 frontend tests / 33 files** and
core types on their respective original/latest sources. Those handles are consumed.

`chat-stream-mobile-04.log` confirms Chromium completion and disconnected-stream
retry now preserve exactly `First last`, without duplicated output or lost newer
draft. It then finds a real UI-policy failure: New chat remains absent because the
initial empty session tab's cached `hasMessages` stays false after an interrupted
send and successful retry. `chat-stream-new-session-reproduction-01.log` reproduces
both cases. Policy now includes visible messages for an active session while still
disabling creation during generation and on an empty draft. Its 112 runtime tests,
types/style pass; `chat-stream-new-session-full-01.log` passes 606 frontend tests
before the next fix. Build 31 produces aiwork033.

`chat-stream-mobile-05.log` then exposes duplicate draft tabs after revisiting a
known session. The fixture intentionally reuses a synthetic session ID, and the
same failure also occurs when reopening ordinary session history while a draft
exists. `chat-stream-draft-tabs-reproduction-01.log` has both failing regressions.
New-session creation now removes an existing same-ID draft before placing the
single current draft; older session tabs and composer text survive. This does not
hide the failure with a `.first()` locator or weaken draft identity assertions.
`chat-stream-draft-tabs-checks-01.log` passes **114 runtime tests**, core types,
format/lint and diff check. The current 608-test full suite has not yet been run.

`chat-stream-source-04.log` verifies current snapshot
`source-20261222T110146Z.tar.gz` / SHA-256
`5637e208580c2edcfa09bf2c90a0d21a4b2d24b5ace6142f33e7c325d6a1b5b3`.
Still 33 fork files and one SDK declaration, no commits/pushes. Mobile build 32
for **aiwork034** is active under handle **34650**, PID 1676473 at startup.
Do not restart a job merely because the old handoff mentions it as running; poll
the exact handle and check its actual exit. Native build/test jobs remain terminal.

The four stream-04 previews pass before the final draft-tab fix: candidate tree
`c826424a72134d5148649ceda6b51b938cf199f5`, latest distribution
`b6c3722891e07fa609a3d56d412f551a1b6051ff`. Alternate-to-latest stage trees match.
The materialized latest checkout is still at stream-03 tree
`77e4873c1817d4a12585b39805d6d709034a7742`; update it only after a new successful
preview includes the latest draft-tab fix. Earlier green previews are not proof for
the current dirty source.

An asynchronous question asks which existing non-production AFFiNE server, test
account and configured AI provider may be used for real AI→plugin tests. No answer
has arrived; tool acceptance and refreshed AGENTS content are not authorization.
No credentials are requested in chat, and no account/provider/key configuration is
changed. This does not block the substantial remaining local work.

### Production and current-source continuation — 22 December, 11:17 UTC

The user explicitly answered the previous target question with **use production
for tests**, then authorized creation of a dedicated account. The approved target
is `https://notes.hexaops.ir`, origin host `debian@172.20.1.120` (`app-notes-1`).
Do not treat this as authorization to deploy the unfinished candidate, alter
provider/account settings, grant entitlements, change keys or inspect other users'
documents. No Cortex calls are permitted.

`production-account-01.log` records creation of one regular QA user through a
bounded, serializable server-side transaction using the deployed Prisma client
and its existing Argon2 library, matching the deployed user creation fields.
It does not forge a session, grant admin features or mark email verified. Normal
public password login and `/api/auth/session` verify the exact new identity:
`8d8fcacb-4a51-45c5-876a-c66c91b70cdc`,
`betteraffine-qa-9e3f33676aba00a3@example.invalid`.
The reserved address cannot receive mail; this is a password-only test fixture,
not evidence of signup/email-delivery or account-recovery coverage.

Credentials are outside the workspace in
`/home/null/.local/state/betteraffine/production-test-account/account.json`, mode
0600, parent directory 0700. Do not print or archive its contents. The repeatable
`production-account.mjs` requires `BA_ALLOW_PRODUCTION_ACCOUNT_CREATE=1`, refuses
collisions, never replaces an existing user's password and creates no workspace.
`production-account-isolation-01.log` confirms zero feature grants, workspace
memberships and AI sessions, inspecting only the QA account.

Authenticated discovery in `production-browser-02.log` verifies the **correct**
route `/api/copilot/plugins/capabilities`: HTTP 200 with the HTML SPA fallback,
not `{ generation: 1 }`. Earlier observations incorrectly used
`/api/copilot/plugin-capabilities`; those alone cannot establish compatibility.
The real GraphQL chat-route query succeeds but returns `defaultTargetId: null`
and `choices: []`. No provider/model call occurred and no provider settings changed.
Do not report current production as a working AI→plugin integration.

Production browser evidence is deliberately partial:

- `production-browser-01.log`: harness failure clicking a deliberately translated,
  `data-hidden=true` Open-in-app card. The selector now respects the actual hidden
  state; no force click or production UI patch was used.
- `production-browser-02.log`: actual production Chromium desktop, deployed
  `5e28713b7`, authenticated QA identity, fresh local demo workspace, seven real API
  requests, no response overrides and zero page errors. The next mobile profile
  times out waiting for workspace readiness; the four-profile sweep does not pass.
- `production-browser-03.log`: the following authenticated API lookup times out
  before a browser launches. Both public CDN addresses subsequently fail TCP
  connection probes from this workstation; the production host's public probe also
  times out. This later observation does not establish the earlier UI timeout's
  exact cause. `production-network-observation-01.log` records a further bounded
  connection timeout and unchanged, healthy origin at 11:17 UTC. No proxy or
  TLS-validation bypass was introduced.

The raw attempt-03 Playwright exception included its QA session cookie. The local
evidence is redacted, and `production-session-revocation-01.log` proves normal
sign-out returned 200 and the old cookie no longer authenticates. Revocation ran
against the server-local API over the already approved SSH connection, not a
forged session or an alteration of authentication settings. Other accounts were
not affected. The invalid `session.json` was removed; reauthenticate with the saved
password when public connectivity returns. No password was printed.
`production-test-errors.mjs` now gives both harnesses bounded exception reporting.
`production-private-errors-01.log` passes three synthetic controls covering raw
request messages, stacks and adversarial error names. New harnesses pass syntax,
format and lint checks. Do not restore raw authenticated request diagnostics.

`production-unchanged-deployment-01.log` verifies the original compose digest
`8965251539f44d522e4b0e1e00f29154712273de41571191dce7b91b2a5a8b64`, container
`27b6f61fde2413369646a5645a9797ab79c0471c284250a7b82945ead47a058b`, image
`sha256:ef1cc767b68539a3474805f243ba8ae95193e7f79d0a13aadec0b237dbb70f71` and
start time `2026-12-21T20:24:35.147015701Z`. Origin resource observation is healthy
and idle. No restart, deployment, provider change or existing document edit occurred.

Current candidate qualification is now terminal success:

- `chat-stream-final-full-01.log`: **608 frontend tests / 33 files** and core types
  on the original candidate worktree.
- `upstream-stream-final-checks-01.log`: guarded two-runtime-file advancement of
  the private latest checkout from `77e4873c1817d4a12585b39805d6d709034a7742` to
  `a38181be580da16f2ffa324c3fd33626b3a3a3be`, then the same **608 tests and core
  types** against actual latest-upstream source. No baseline checkout was changed.
- All `upstream-preview-{original,latest,alternate,forward}-stream-05` reports pass.
  Current candidate tree is `12ce9d2aea7748497b1292c2ddafb88f72a6ccea`; latest host,
  core and distribution trees are `f2fb65578257927a42058060a2188ddca0520506`,
  `072dc1ff70a194f742679cf9d69f00bf94a1e22d` and
  `a38181be580da16f2ffa324c3fd33626b3a3a3be`. Forward replay reproduces all three.
  These remain tree proofs, not clean committed CI or complete runtime acceptance.
- `build-mobile-32.log`: aiwork034 build success. `chat-stream-mobile-identity-03.log`
  records 1,379 files; manifest SHA-256
  `a4691df66b13c6fd61ed7041f327e1e26a177fdab56c7f4d6e11f75e81e8759b`.
- `chat-stream-mobile-06.log`: both engines pass strict completion, rejected
  disconnect/malformed/server errors, real Retry preserving exact output and newer
  drafts, unique draft tabs and history/RTL checks. It did **not** enable recovery.
- `chat-stream-mobile-07.log`: same current bundle and both engines, now with
  `BA_AI_RECOVERY_FIXTURE=1`, also pass reviewed import, file-picker cancellation,
  inert untrusted text, exact text/image export, missing metadata, invalid import
  refusal and original-draft restoration. Zero page errors. Screenshots inspected.
  Session/message/stream responses are synthetic, not live model execution.
- `chat-stream-final-provenance-01.log`: only runtime.ts and runtime.spec.ts differ
  between source archives 104551 and 110146. Backend/native/host/SDK inputs match
  their prior proofs. Current source archive still matches exactly: 33 fork files
  and one SDK declaration. No fork/SDK source changes, commits or pushes this
  continuation; new verification harnesses and evidence live outside those trees.

All runner handles recorded in this continuation are terminal. The test account
exists, but there is currently no saved valid test session. Continue local cleanup
ownership/full-context recovery and the full release gates while production's
public connection and required AI capability/provider inputs remain unavailable.
This is not a blocked, paused or completed goal.

### Runtime composer ownership continuation — 22 December

The preceding goal turn made progress: production account creation and safe
authentication, actual deployment observations, current-source full/upgrade
qualification and session-log remediation. This continuation also makes concrete
progress; lack of production AI capability does not block the substantial remaining
local work. No goal completion or scope reduction is claimed.

`composer-ownership-reproduction-01.log` proves nine failures before the fix:
restoring the same text after an edit or failed send loses the newer draft;
duplicate/re-added attachment occurrences are all cleared; same-object source
replacement is cleared; removing one file scope removes unrelated identical
attachments; and replacing a file scope leaves its old attachment behind.

Runtime text cleanup now matches a captured edit revision, not string equality.
Each attachment insertion has its own internal identity; index removal and send
completion consume exact occurrences, including repeated Files, Blobs and blob-ID
strings. Scoped attachments also retain the selector key so removal/replacement
does not touch independent copies. Removing an attached scoped occurrence removes
its chip, and registering a scope updates both atomically. Scope/focus registration
copies selector metadata and document-ID arrays instead of retaining mutable caller
objects. Public composer and request payload shapes are unchanged.

Evidence against the combined source:

- `composer-ownership-runtime-01.log`: the first 124 runtime tests, core types,
  strict lint and diff check pass after the initial fix.
- `composer-ownership-full-01.log`: the final **624 tests / 33 files**, core types,
  lint and diff check pass, including six further cases for Blob/string identity,
  real asynchronous streaming, unrelated preferences, scope reset and metadata
  mutation. The complete delta adds 16 cases, not a separate additive test count.
- `build-mobile-33.log`: aiwork035 build success, with existing size warnings.
  `composer-ownership-artifacts-01.log` records 1,379 files; manifest SHA-256
  `898ffd8451c5c4914e767b45d83ec7a714802752be3d93bb77da14a241e955d8`.
- `composer-ownership-mobile-01.log`: Chromium 145.0.7632.6 and WebKit 26.0 both
  pass native-browser EventSource completion/error/retry checks and same-text,
  duplicate-attachment and reselected-source ownership checks. The added ownership
  probe dispatches actions through the actual bundled runtime and real transport;
  it is not a trusted-user-input or real-provider proof. Existing keyboard/history,
  RTL, reviewed import, exact export and original-draft restoration also pass, with
  zero page errors. Screenshots were inspected.
- All `upstream-preview-{original,latest,alternate,forward}-ownership-01` reports
  pass. Candidate tree: `c007aa4fac060a240141868902f2f538aa7c0ee1`. Latest host/core/
  distribution trees: `f2fb65578257927a42058060a2188ddca0520506`,
  `1f5fde5b72b88acbfff0fd33b89402e9ec1d319e`,
  `45c331071e18e1c77854f7bf4c7c5a825f3678b8`. Forward replay reproduces all three.
- `upstream-composer-ownership-01.log`: guarded two-file materialization from the
  previous latest tree, then **624 tests / 33 files and core types** pass against
  actual upgraded source. No baseline checkout, active index or published history
  was modified. These remain preview/runtime proofs, not clean committed CI.
- `composer-ownership-provenance-01.log` proves that only runtime.ts and its tests
  changed from source archive 110146 to 112241. Backend/native/host/SDK inputs are
  unchanged. Current source archive 112241 matches exactly, still 33 fork files
  plus one SDK declaration. Candidate branches and their HEADs remain unchanged.

Production connection briefly recovered. `production-account-02.log` verifies
idempotent reuse of the same regular QA account (`created:false`), zero feature
grants/workspace memberships, successful normal password login and a new private
session file. The exposed session was already revoked; it was not reused. Keep
the replacement `session.json` private and do not print authenticated exceptions.
`production-browser-04.log` again passes Chromium desktop on actual production
build 5e28713b7. Its mobile page renders the home UI with no page/request errors,
but the debug-only `window.currentWorkspace` readiness check times out. The harness
now waits for actual controls and reports whether workspace flavour comes from
the runtime hook or persisted navigation state; this revised mobile check has
**not passed yet**. `production-browser-05.log` instead times out during initial
discovery, before any browser starts, with only a bounded error type printed.
The discovery harness now also records non-secret phase labels for subsequent runs.

The actual capability route still returns the HTML fallback, and the authenticated
QA route listing remains empty. No model/provider call or cloud document mutation
occurred. `production-unchanged-deployment-02.log` verifies the same compose digest,
container/image identities and start time. Production's full four-profile sweep,
authenticated cloud workflows and live AI/plugin matrix remain open. No settings,
provider keys, deployment or Cortex changes occurred. All mentioned jobs are terminal.

The runtime fix does **not** solve the separate input/context cleanup path:
`ai-chat-input.ts` still compares quote/Markdown values and filters image identity
inside `onPersisted`. `AIChatContent` and Playground own context updates, and Lit
can batch intermediate property changes, so tracking only the child render would
miss synchronous A→B→A edits. Fix ownership where context edits originate, preserve
exact repeated-image occurrences and current-field cleanup, and test the saved
draft as well as visible state. Keep the existing textarea input-version guard.

### Remaining full goal

Current mobile stream/recovery and upgraded-source checks pass; rebuild and qualify
all other current clients and complete every combined release gate. Qualify and
package the desktop/web renderers too. Resume authenticated production testing
with the dedicated account after reachability returns, without treating the
missing capability and empty routes as successful model/tool coverage.
Continue source-producer ownership and cleanup review. Runtime composer ABA is
fixed; separate quote/Markdown/image context ownership and ambiguous server-commit/
response-loss idempotency remain review/work items.
Ordinary chat's EOF semantics are now fixed in source but still require final
combined-client/backend rollout qualification. Durable drafts currently preserve
text/quote/Markdown/images, not every ephemeral selected snapshot/HTML/doc/file
chip, so close/reopen checks do not prove complete request reconstruction.

Real configured-provider model/tool round trips and their full failure matrix,
native canvas/branch atomicity and multi-user proofs, signed-in/offline owner transfer,
whole-profile/upgrade recovery, approved native key inputs, clean backend/multiarch
builds, upstream/alternate replay, SDK pin/publication/CI, four final clients,
accessibility/performance/pressure/crash gates, signing, verified backup/rollback,
strict evidence validation and final operations acceptance all remain open. No missing
provider/key input blocks the remaining local work. Published history must not be
rewritten or force-pushed without explicit authorization; do not rerun the previous
one-shot three-commit assembly helper unchanged.

## Environment and full release gates

System Node 20.19.2 is unsupported; use `/tmp/opencode/ba-ai-runtime-v1` first in
PATH (Node 22.24.0). The dependency linker copies unchanged declarations, then
changed workspace declarations must be rebuilt locally. Realtime declarations
were rebuilt after adding the protocol names; i18n declarations after codegen.
The SDK's nested `packages/internals/node_modules/idb-keyval` needs its own link
or a clean install. Initial failed setup/typecheck logs are retained, not passes.

Backend AVA uses `affine/packages/backend/server/ava.ai.config.mjs`, with the
repository loader and absolute prelude. Backend source typechecking passes with
composite/declaration emission disabled. The linked Prisma installation still
prevents treating this as a clean backend declaration/release build; final clean
qualification must reinstall dependencies and build all outputs.

The existing authorized `.149` test container is live and ownership labels match
the handoff. Its Node 22.24.0 and native addon were copied read-only into
`/tmp/opencode/ba-ai-runtime-v1`; local/remote SHA-256 evidence is in
`runtime-hashes.txt` and `remote-runtime-hashes.txt`; their digest columns match.
The original copied addon lacks the two plugin tools. The development addon has
now been rebuilt and prompt-verified as recorded above; licensed release parity
and real provider/server round trips remain open.
Source inspection shows existing conversation loads resolve prompt names through
the native catalog (`session.ts` → `PromptService.get`); verify both existing and
new conversations against the rebuilt artifact. No service reset, production
switch, model setup, account change or publication has occurred.

The declaration issue was partly caused by a shared `node_modules/@types`
directory pointing at the baseline checkout. The linker now creates local scope
directories and maps workspace names to the new checkout. Electron declarations
and template JSON were generated locally. Complete core typechecking now passes;
the apparent DocMeta mismatches were an environment/module-identity issue.

- [ ] A1: Separate generation/tool capabilities, approval descriptions and revision
  invalidation across API, CLI, host, doctor, test kit, fixtures and documentation.
- [ ] A2: Bounded typed availability, streaming and collected generation; one
  streaming path, explicit context, sanitized classified errors, cancellation.
- [ ] A3–A4: Lazy AFFiNE request-service adapter; existing account/workspace/model
  policies; isolated sessions, disabled tools and strict successful completion.
- [ ] A5: Abort and clean up on Stop, iterator close, disposal, permission/revision,
  account/workspace/document changes and timeout; bounded work, private diagnostics.
- [ ] B1: Namespaced tools with strict bounded schemas and lifecycle ownership.
- [ ] B2–B3: Shared protocol, editor leases, frontend and backend discovery/invocation,
  prompt migration, display, old-server negotiation, mobile and disabled-host behavior.
- [ ] B4–B5: Inert proposals, trusted confirmation, single-use revision-bound approval,
  prevalidated atomic writes, permissions, locks, Undo/Redo and peer convergence.
- [ ] B6: Accessible native states, keyboard/focus, small screens, RTL and IME.
- [ ] C: Flashcard drafts, bounded backlinks and reviewed diagrams; packed consumers;
  plugin-only updates; deterministic test-kit fixtures and real provider/chat round trips.
- [ ] C failure matrix: missing provider, offline, old server, sign-out, revoked consent,
  read-only/shared docs, two tabs/accounts, duplicate delivery, interruption, timeout,
  disposal, stale selection and prompt injection, with no rejected mutations.
- [ ] Release 1–3: Twelve-area review/fix loop, clean SDK/full suite and parity,
  three-stage fork series, pinned SDK, main/alternate upgrade replay and completed CI.
- [ ] Release 4–5: Four rebuilt clients/backend, fresh pins and evidence, catalog
  reproducibility, V11 transitions, unchanged recovery/PNG/document data.
- [ ] Release 6: 28 Chromium, 27 WebKit, 3 core, 3 Linux and 6 backend workflows;
  Electron, packed consumers, pressure/density/crash tests and real Orca speech.
- [ ] Release 7: Android debug/export/IME/eviction/recovery and signed in-place upgrade,
  signer/native identity/alignment and zero bundled plugins.
- [ ] Release 8: Paired performance in both orders, independent peer rendering,
  convergence, cancellation, idle traffic and memory/listener retention.
- [ ] Release 9: Strict evidence validator, twelve-area and separate AI scorecards;
  acceptance generated by successful verification only.
- [ ] Operations: Fresh backend/client/catalog rollback rehearsal, verified database
  backup, locked deployment, live checks, four immutable packages, 44 preserved
  downloads/inodes and full HTTP/hash verification.
- [ ] Final: Durable reproduction records, README corrections, platform limitations
  and owned-resource cleanup. Cortex work is prohibited by the user's later instruction.

## Spike and seam findings

The upstream base remains `168c75c38729bb73abfbfbdeee5a1148ff34b978`.
The five spike probes and their design amendments are in `design.md`,
`verification/sdk-v12/spike*.log` and the native-save evidence. New AI seams need
their own tests before rollout; the existing spike does not certify AI.

Source inspection found that `executeAction` modifies shared last-action/history
state, so plugin generation needs an isolated request-service method. Existing
`toTextStream` treats an error event without data as successful EOF, can drop
queued messages on close, and does not settle a pending wait immediately on abort.
Plugin generation therefore requires an explicit completion protocol and bounded
abortable transport. An unexplained EOF must reject partial output. This is a
release gate, not permission to report a mock adapter as a working integration.

Native canvas staging requires special care: `SurfaceBlockModel.addElement`
in `blocksuite/framework/std/src/gfx/model/surface/surface-model.ts` runs
before-add middleware and creates native models before inserting each Y.Map.
Simply looping over that API inside a Yjs transaction is not atomic failure
handling. The new detached factory stages operations first; preserve this invariant
when replaying the seam on a later upstream revision.

The user explicitly prohibited all Cortex access during this work. Do not query,
modify, synchronize, register or clean up Cortex. This overrides earlier Cortex
instructions and the handoff's Cortex cleanup item. Keep project evidence here.
