# Real browser AI/plugin round trip

## Result

`candidate-ai-roundtrip-02.log` completed with exit 0 on 22 December 2026.
The final screenshot `candidate-ai-roundtrip-02/chromium-ai-plugin-roundtrip.png`
was visually inspected: the actual AFFiNE sidebar shows approved-tool discovery,
a plugin result and the final `AFFINE_PLUGIN_E2E_OK` answer.

The test performs ordinary browser password sign-in, client-created workspace
initialization, BYOK key entry, real DeepSeek chat/tool-calling connection probes,
encrypted profile save and explicit catalog/plugin permission confirmation. It
installs the real `ir.abnoos.block-index` plugin from the owned HTTPS catalog.
The actual chat prompt then requests `frontend_list_plugin_tools` followed by
`frontend_invoke_plugin_tool`. The streamed result matches the focused document
and block, reports a completed scan of two documents and zero backlinks, and is
followed by a rendered model answer. It is not a direct provider-only probe or a
mocked tool response.

The database contains no test entitlement or admin-feature grants. Production,
DNS, SSL, system trust and Cortex are untouched. HTTPS trust is restricted to the
disposable browser. The runner exits zero; both owned containers and the owned
browser/server processes are stopped. Raw SSE and server output stay only under
the private test-state directory, not in Git.

## Tested identities

- Fork checkpoint: `3dd98c05dc1f04969d5330abf16ddc108459f173`, with the six
  unpublished generation-limit source changes listed in `live-generation-source.sha256`.
- External SDK checkpoint: `e1bc2abe2c64eba65b96506f13ecc3c523a2c9d2`.
- Web renderer: `aiwork044`; 1022-file manifest `candidate-web-aiwork044.sha256`,
  SHA-256 `fbf1c933c2d5c14f3b274888344ce553d87b9177d5ea6f22eccaaba954734361`.
- Native addon: `a343ec46d7d014af280decf4cdb8c0c5393bcbdb2f173a14df1ea31ffa1e851c`.
- Log SHA-256: `4d0d7fc53524f253d43028eb6921deaa689c51cde30c80d788e4a6428818bcc8`.
- Final screenshot SHA-256: `aee555bf2484b70ce850b1d27186cb60b464145147d9e5d2b3fa316e51fe6011`.
- Private SSE SHA-256: `4d5caf9856183549e9c22330005bb70c4bc3c61bca85da6fb4619ac762c23e42`.

## Limits and accounting

The real server projects and enforces 2048 output tokens and four tool steps.
An additional test-only guard starts closed, then permits at most two native
generation entries after the parent reserves the entire possible loop. Both
entries use the real native implementation; the guard only denies excess work.

This run reserves ten cents for two connection probes and 260 cents for up to
eight generation rounds. The existing ledger moves from 155 to 425 cents and
31 to 41 request slots. This is a conservative reservation, not the actual bill.
The database reports 186 usage-event rows with 22,158 input tokens and 518 output
tokens in aggregate. Usage-event rows are not HTTP request counts; the two native
entries and configured limits are the test's execution boundary.

At this checkpoint 75 cents remained. The subsequent Flashcards attempt reserved
that remainder, reaching 500 cents / 45 slots, and failed before generation.
See `PLUGIN-AVAILABILITY.md`. Do not repeat this 270-cent scenario or reset the
ledger; further paid tests require audited reconciliation or a new user budget.

## Reproduction and scope

The successful invocation, recorded for reproduction rather than immediate rerun:

```bash
set -euo pipefail
export PATH=/tmp/opencode/ba-ai-runtime-v1:$PATH
BA_LIVE_AI_TESTS=1 BA_CANDIDATE_BROWSER=1 BA_CANDIDATE_HTTPS=1 \
BA_CANDIDATE_LIVE_PROBE=1 BA_CANDIDATE_PLUGIN_INSTALL=1 BA_CANDIDATE_LIVE_CHAT=1 \
BA_AI_OUTPUT_DIR=/home/null/projects/betteraffine/verification/ai/candidate-ai-roundtrip-02 \
node verification/ai/candidate-byok-http.mjs
```

Run 01 failed during startup and remains preserved. The new startup observer
reports bounded initialization stages and explicit failure codes, with a
five-minute absolute ceiling. The no-provider smoke test passes with unchanged
budget; run 02 reaches server readiness in five seconds. Ten startup/guard/parser
tests pass. No old failure has been reclassified as a pass.

This proves one actual chat-to-plugin round trip on the original candidate.
It does not prove plugin-initiated generation, approved writes, every provider,
mobile/device parity, upgraded-base live execution, all seven plugins, the full
negative matrix or release acceptance. Those requirements remain open.
