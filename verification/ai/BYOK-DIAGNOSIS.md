# Self-hosted BYOK denial investigation

## Scope and current conclusion

The active candidate uses fork commit `c876798d237996cc684e1793fcab291252f21fdc`
plus the source snapshot `source-20261222T134532Z.tar.gz`. The original upstream
base is `168c75c38729bb73abfbfbdeee5a1148ff34b978`; the upgraded comparison uses
`75496a57da74114dd7f56b5d783bfd2df2f10b8c`.

**Root cause: incomplete native build inputs, not an established paid-license
requirement.** Our native artifacts were built without the official community
verification material. The bundled community baseline consequently fails with
`invalid_public_key`; the normal fail-closed result has zero quotas and
`copilotByok: false`. The BYOK policy then rejects this result as unentitled.

The upstream bundled community license explicitly declares `copilotByok: true`,
`commercial: false`, ten seats and 100 GiB storage, with no expiry. Reading these
public claims does not validate their signature, and the tested binaries do not
validate the baseline successfully. It does establish that the generic upgrade
message must not be interpreted as proof that ordinary community BYOK requires
a purchase.

Classification:

- Runtime configuration: BYOK and custom endpoints are enabled; not the cause.
- Provider credential: profile creation is denied before provider access; the
  supplied DeepSeek key is not the cause of this denial.
- Build/packaging: confirmed missing community verification input in our native
  artifact, reproduced on both original and upgraded candidates.
- Licensing: baseline verification is required; a paid plan is not established
  as required. The source ships a community baseline that includes BYOK.
- Implementation/diagnostics: the unchanged upstream policy fails closed as
  written, but reports a generic paid-plan message for this broken-baseline case.
  The build/release checks failed to exclude this unusable integration artifact.

This corrects the earlier, incomplete conclusion that the downstream entitlement
gate implied a missing paid entitlement. These results concern our candidate
builds, not an asserted diagnosis of the older production deployment.

## Missing build input and proof

Paths below are relative to `/dev/shm/ba-ai/affine`.

1. `packages/backend/native/build.rs:153` tracks the **build-time** variable
   `AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY`; line 175 reads it. It is not a DeepSeek
   credential or a runtime `config.json` setting.
2. `.github/workflows/build-images.yml:139` supplies that variable from the upstream
   Actions secret `AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY_V2`. The official workflow
   also verifies the native default entitlement, but that verification step is
   restricted to `toeverything/AFFiNE` (`:144`, `:148`).
3. `verification/ai/build-native.sh:77` compiles our native candidate without
   explicitly supplying that input or requiring a valid community baseline before
   recording build success. `candidate-native-bundle-presence-01.log` checks the
   original builder artifact hash and its generated presence constants:
   `BUNDLED_COMMUNITY_PRESENT = false`, `BUNDLED_PRO_PRESENT = false`.
   Only presence booleans were read; no masked material was extracted.
4. `candidate-entitlement-diagnostic-01.log` checks the normal exported
   `resolveEntitlementV1` API against the exact original and upgraded binaries.
   Both return `valid: false`, `status: needs_reupload`, `errorCode:
   invalid_public_key`, zero quotas and `copilotByok: false` without any database,
   user, API credential or network request. The separate bounded upgraded check
   in `candidate-upgraded-entitlement-diagnostic-01.log` agrees and exits zero.
5. `packages/backend/native/src/license_v2.rs:775` resolves the default grant;
   its verification-error branch at `:794` returns exactly those zero limits and
   disabled rights. This explains the browser's one-member/zero-seat sync warning
   as well as the BYOK denial.

The original native SHA-256 is
`f67132cac7ddd3258c685e3c87ab4ac5a158ec5d0caeb106dbbe42fedf951fd6`;
the upgraded native SHA-256 is
`717ad8d5665862675e4b438ce90b677a6d376378df1499392082299c264327fb`.

`candidate-byok-source-cause-01.log` verifies byte equality of the build script,
bundled community license, default-grant implementation and both relevant policy
files against **both pinned upstream revisions**. No fork change to these files
caused the denial.

## Authorization decision

Paths in this section are relative to the candidate AFFiNE checkout.

1. `packages/backend/server/src/plugins/copilot/byok/resolver.ts` exposes
   `workspace.byokSettings` after checking the signed-in user's workspace update
   permission. The result separately reports configuration and entitlement.
2. `packages/backend/server/src/plugins/copilot/byok/policy.ts` delegates to
   `BackendRuntimeProvider.getByokEntitlementV1`. Creation and probing of provider
   profiles also enforce this policy; enabling UI configuration is not sufficient.
3. `packages/backend/native/src/runtime/backend_runtime/entitlement/byok.rs`
   reads the active workspace owner and resolves workspace, owner and actor rights
   in a read-only transaction. In a self-hosted deployment, both server/local BYOK
   additionally require the workspace's resolved `copilot_byok` right. Without it,
   both results are false before the remaining access-policy decision.
4. The workspace rights resolution uses the existing entitlement/license
   machinery. In these binaries its default community baseline is invalid for the
   build-input reason above. Neither configuration booleans nor a provider API key
   repairs that baseline. `has_ai_entitlement_v1` also returns false outside cloud
   deployment; a cloud AI purchase is not proven to repair this build.
5. The frontend settings component renders `workspace-byok-locked` when the
   server reports no entitlement. Its general Pro/Team/Believer upgrade label is
   not proof that any particular purchasable plan activates this custom build.

No authorization checks, entitlement records, trusted verification material or
production configuration were changed. The disposable instance uses ordinary
application encryption/session secrets; these are not license-signing keys and
do not grant any BYOK entitlement.

## Actual server evidence

`candidate-byok-http-05.log` is a terminal successful diagnostic run using the
normal server entry point, all-in-one role, production mode and self-hosted
configuration. It uses isolated PostgreSQL/Redis, all 126 Prisma migrations and
normal native/storage migrations. A synthetic regular user owns one private
workspace. The instance contains zero admin feature grants and zero entitlements.

Normal password sign-in succeeds over HTTP, and the session endpoint verifies
the same user. The actual authenticated GraphQL response is HTTP 200 and reports:

```json
{
  "entitled": false,
  "serverEntitled": false,
  "localEntitled": false,
  "policy": {
    "enabled": true,
    "allowedProviders": ["openai"],
    "customEndpointMode": "enabled"
  },
  "profiles": []
}
```

This is not a mocked resolver or a direct native entitlement call. The API key
was not read or sent, no provider was called, and the shared budget is unchanged.
The child server and both owned containers were removed afterward.

Runs 01–03 retain setup failures: the first lacked sufficient diagnostics; runs
02/03 identified missing packaged asset manifests. Run 04 authenticates normally
but returns GraphQL 404 because the frontend-only server role omits the GraphQL
modules. Run 05 uses the supported all-in-one role. These failures are test-instance
assembly issues, not evidence that the BYOK authorization implementation is broken.

## Browser and end-to-end status

The actual web client has been rebuilt as **aiwork044** from the unchanged source;
`build-web-byok-01.log` succeeds. Its 1022-file manifest is
`candidate-web-aiwork044.sha256`, SHA-256
`fbf1c933c2d5c14f3b274888344ce553d87b9177d5ea6f22eccaaba954734361`.

The browser fixture serves those assets and transparently proxies real HTTP and
WebSocket requests to the isolated candidate server. Both listeners are loopback-
only. No API responses, users' permissions or entitlement checks are overridden.
DNS, SSL and production infrastructure are not involved or changed.

**Browser run 06 is a completed negative authorization diagnostic, not a passed
AI/plugin end-to-end test.** `candidate-byok-browser-06.log` exits zero with:

- Actual Chromium UI password sign-in and client-side workspace creation.
- Actual Settings → Integrations → AI BYOK navigation and the locked panel.
- The existing DeepSeek key submitted from the signed-in browser through the
  ordinary `createWorkspaceByokProfile` GraphQL mutation, with normal session/CSRF
  handling. The UI has no enabled key-entry control, so this negative API request
  is explicit browser `fetch`, not a claim that the UI saved the key.
- HTTP 200 carrying GraphQL `Forbidden` / `ACTION_FORBIDDEN`, no profile created,
  and the exact message `BYOK requires a Pro, Team, Believer, or AI entitlement.`
- Real workspace quota: one member, zero allowed members, zero storage. Two sync
  warnings were dismissed using the normal Cancel button; no quota override,
  forced click or hidden overlay.
- Real plugin capability endpoint HTTP 200, generation 1. Discovery is **not**
  evidence of plugin execution.
- Zero browser page errors, no API mocks, no authorization overrides, no grants,
  no provider invocation and no completed AI-to-plugin execution.

Screenshots `candidate-byok-browser-06/chromium-byok-settings.png` and
`candidate-byok-browser-06/chromium-workspace-sync-paused.png` retain the UI evidence.
The BYOK screenshot was visually inspected. All owned per-run PostgreSQL/Redis
containers and server/browser processes were stopped afterward. The credential
was not printed or committed. The budget remains 145 reserved cents / 29 requests;
this is an unchanged conservative reservation, not the actual invoice.

Earlier failures remain preserved: browser 01 failed during sign-in with limited
diagnostics; 02 reached a database-seeded workspace without normal client document
initialization; 03/04 were blocked by the recurring zero-seat warning; 05 lost the
workspace menu during sign-in initialization. The final harness uses normal UI
workspace creation, bounded retries only when that menu closes before the click,
and bounded normal Cancel actions for recurring quota dialogs.

## Exact prerequisite and remaining acceptance

### Official artifact inspected on request

The matching upstream release `2026.12.21-canary.906` was downloaded locally from
`ghcr.io/toeverything/affine`, pinned to
`sha256:716d687546aad0e7da352375ec5267f821e12100d6bcf2bc8b4bd434c9579886`.
No production container, binding or configuration was changed.
`official-native-download-01.log` records the successful download. The release's
published metadata associates it with the original upstream base `168c75c`.

Its actual native addon is `/app/dist/server-native.x64.node`. Through the ordinary
exported `resolveEntitlementV1` API, it reports `valid: true`, `status: active`,
ten seats, 100 GiB, `commercial: false` and `copilotByok: true` without a user
license, database, network or provider key. This is a positive control for the
build diagnosis, not live model/plugin execution.

`official-native-public-api-02.log` records that the only matching public key
export is `AFFINE_PRO_PUBLIC_KEY`. There is no exported community verification
key. A bounded package-filename inspection also found no separately packaged
public-key file (`official-native-package-paths-01.log`). The first API probe
failed because the deployed package is flattened into `dist`, not importable as
`@affine/server-native`; the retained failure is a path error, not an invalid
official entitlement.

No commercial key was substituted for the community key, no protected material
was decoded, and no candidate addon was replaced by the official one. Inspection
ran in disposable, read-only, network-disabled containers with no host mounts;
all inspection containers exited and were removed. The requested community-key
copy/rebuild remains incomplete because that input is not exposed by the inspected
public API or package files.

### Remaining prerequisite

Obtain the **official upstream community verification build input**, with its
provenance, through an upstream-supported contributor/build channel. Its expected
variable is `AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY`; the workflow's source is
`AFFINE_COMMUNITY_DEFAULT_PUBLIC_KEY_V2`. The signed default license already exists
in the repository. No paid-license purchase, new provider key, DNS/SSL access or
replacement signing key is established as necessary.

Rebuild the candidate native addon with the supported material while retaining
the original license and verification checks. First require a valid default
entitlement, `copilotByok: true` and the declared nonzero community quotas through
the normal exported API. Then repeat normal browser key entry, Test key/save,
streamed chat and a consented model-requested plugin call, checking the actual
plugin side effect and result returned to the model. Reserve every provider
request against the existing $5 cap. Do not substitute direct/native model probes,
capability discovery or this denied-profile diagnostic for that acceptance.

The necessary official community input was not found in the repository or the
published documentation/search results inspected. Upstream's CI refers to a secret;
that does not establish a publicly available download route. An appropriate
maintainer question is: “How should external contributors obtain the official
community verification build input so the unchanged bundled default license
validates in their native builds?” No issue or PR was submitted automatically.

## Official sources

- [AI administration guide](https://docs.affine.pro/self-host-affine/administer/ai)
  documents workspace BYOK and custom endpoints, not a purchase prerequisite.
- [Pinned upstream build workflow](https://github.com/toeverything/AFFiNE/blob/75496a57da74114dd7f56b5d783bfd2df2f10b8c/.github/workflows/build-images.yml)
  supplies the community build input and validates the bundled baseline.
- [Pinned upstream community license](https://github.com/toeverything/AFFiNE/blob/75496a57da74114dd7f56b5d783bfd2df2f10b8c/packages/backend/native/src/default-selfhost-10s-100g.license.json)
  declares BYOK enabled in the noncommercial community baseline.
