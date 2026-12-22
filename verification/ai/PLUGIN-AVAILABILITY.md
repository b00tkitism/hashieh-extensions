# Self-hosted plugin generation availability

## Reproduction

The real chat-to-Block-index round trip passes in `candidate-ai-roundtrip-02.log`.
The separate Flashcards consumer is tested through its real catalog installation
and slash-menu command. `candidate-flashcard-preflight-01.log` passes source preview
and discard with unchanged source, card metadata and schedules, without calling a
provider. Its screenshot was visually inspected.

`candidate-flashcard-live-01.log` then fails: BYOK UI connection probes and profile
save succeed, but Generate draft shows “AI is not configured or available here.”
No `plugin-stream` response or native generation dispatch is observed. The failure
screenshot was inspected. All owned fixtures are stopped and cleaned up.

## Root cause and fix

`packages/frontend/plugin-host/src/ai-adapter.ts` had two independent problems.
It requested `AuthService`, `GraphQLService`, `FetchService` and `AIModelService`
from the workspace scope, although those services belong to the server scope.
The resulting lookup error became the generic unavailable result before any
capability request. The adapter now resolves the workspace's bound server, uses
the default server only for local workspaces, and cancels on server rebinding.
The regression fixture now rejects server-service lookups from a workspace scope.

It also used `getPluginRoutes()` and required an available choice before
generation. Those are built-in managed/cloud
choices, not the workspace's BYOK provider routes. Native
`packages/backend/native/src/runtime/backend_runtime/copilot/options.rs` retains
choices only when `config.deployment == Deployment::Cloud`. An empty list therefore
does not establish that a self-hosted workspace lacks usable AI.

The new `/api/copilot/plugins/availability` endpoint validates bounded input, checks
the actor's ordinary workspace access, derives the built-in chat route on the
server and calls the existing native route assertion through `CapabilityRuntime`.
It does not generate output, manufacture entitlements, ignore quota, expose keys
or turn an unauthorized route into an authorized one. Local BYOK leases and any
selected managed target go through the same existing validation path.

The capabilities endpoint advertises `routeCheck: 1`. The adapter uses the new
check when supported and retains its previous managed-route fallback for older
servers. No plugin-specific code is added to core.

## Evidence and limits

- `plugin-byok-adapter-tests-01.log`: six adapter tests pass, including no cloud
  choices, authenticated BYOK checks, denial, malformed results and lifecycle abort.
- `plugin-availability-backend-tests-01.log`: 27 controller/boundary tests pass.
- `upgraded-plugin-byok-adapter-tests-01.log` and
  `upgraded-plugin-availability-backend-tests-01.log`: the same six and 27 pass
  after porting the source changes to the upgraded base.
- `plugin-route-availability-http-03.log`: real server/native check passes 401 for
  anonymous access, 400 for invalid input, rejection before configuration and 200
  after ordinary encrypted BYOK profile creation, despite zero managed choices.
  The generation guard remains closed, usage rows stay zero and the ledger is unchanged.
- HTTP runs 01/02 fail because the first implementation used Nest's
  `BadRequestException`, which this repository maps to 500. The fix uses its
  established `BadRequest` error. Both failures are preserved.
- Original server, host and core source typechecks pass in
  `plugin-availability-server-types-01.log`, `plugin-availability-host-types-02.log`
  and `plugin-availability-core-types-02.log`. Earlier wrong-config invocations are
  retained as failures, not counted as successful checks.

The final scope fix has eight passing adapter tests and 267 passing full host
tests on each base (`plugin-byok-scope-tests-01.log`,
`upgraded-plugin-byok-scope-tests-01.log`, `plugin-scope-host-regression-01.log`,
`upgraded-plugin-scope-host-regression-01.log`). Original and upgraded host/core
source typechecks pass as well.

The rebuilt web renderer is `aiwork046`; its 1022-file manifest is
`candidate-web-aiwork046.sha256`, SHA-256
`f307339da17cbf67e9b5a76fcf7c75f8dec6498cf94a140afbbd2bbac9208682`.
`candidate-flashcard-budget-denial-06.log` is terminal exit 0. The real browser
observes zero managed choices but successful workspace availability, submits the
actual plugin stream, receives the closed budget guard's error and leaves source,
card metadata and schedules unchanged. The guard reports zero native generation
entries/one denial; the database has zero usage rows and the budget is unchanged.
The final screenshot is visually inspected. This deliberately rejected request
does not establish positive Flashcards generation or save acceptance.

Earlier negative-test failures remain preserved: run 01 lost a sign-in response
body during navigation; run 02 used Node's HTTPS client outside the disposable
browser trust exception; runs 03/04 exposed the remaining service-scope bug; run
05 reached generation denial but Chrome discarded the closed EventSource body.
The harness now checks browser sign-in status and later authenticated identity,
records actual EventSource messages through CDP, and excludes request headers from
error summaries. Run 02's raw header trace is retained privately; the public log
is sanitized. No TLS or authorization check was disabled to repair these tests.

The ledger is 500 reserved cents / 45 request slots, not the actual invoice.
The final attempt reserved 65 cents before failing availability; no generation
dispatch was observed, but that allocation remains reserved. Do not reset the
ledger or launch further paid calls without audited reconciliation or a new user
budget. The rest of the full release checklist remains active.
