# Candidate generation limits

The candidate server supports `copilot.generationLimits` as a normal operator
configuration, not an authentication, entitlement or provider-response override:

```json
{
  "copilot": {
    "generationLimits": {
      "maxOutputTokens": 2048,
      "maxToolSteps": 4
    }
  }
}
```

The default is `{"maxOutputTokens":null,"maxToolSteps":20}`, preserving existing
behavior. A configured token cap is applied to chat, text prompts and structured
generation. A smaller prompt-specific token limit remains smaller. The tool-step
cap is passed to the native stream loop; each round retains the token cap.
Invalid configured values fail before provider execution. These are per-request
limits, **not an account spending quota** and not limits for images or embeddings.

The native configuration projection must include `generationLimits`; an older
addon does not project this new JSON-file setting. The community-key qualification
build `c2ec8b0d...` predates that projection change. The rebuilt candidate
`a343ec46...` passes actual `nodeOwnedJson()` projection, baseline and prompt
parity checks; it is now the selected candidate addon.

## Evidence

- `generation-limits-tests-04.log`: 14 capability-runtime tests pass, including
  validation, native request token caps, caller immutability, structured output,
  unchanged defaults and fail-closed invalid settings.
- `generation-limits-source-types-02.log`: full server source typecheck passes
  with declaration emission disabled. The declaration-enabled check reports
  existing linked-dependency portability errors outside the changed files.
- `generation-limits-format-03.log`: repository `oxfmt` checks pass.
- `generation-limits-native-projection-01.log`: actual native JSON-file projection
  preserves both configured limits. The standalone Rust regression itself has
  not run. Unit checks are not a live-provider acceptance substitute.
- `candidate-ai-roundtrip-02.log`: real browser chat/tool round trip passes. Both
  native generation entries carry 2048-token/four-step limits; the guard would
  reject missing or excessive limits before dispatch.
- `upgraded-generation-tests-02.log`: 14 capability tests pass after porting all
  six changed source files to the upgraded base. The initial one-minute run timed
  out during initialization and is retained as a failure, not a passing result.
- `upgraded-generation-runtime-regression-01.log`: 38 capability/boundary tests
  pass; `upgraded-generation-source-types-01.log` is the successful source typecheck.
  The upgraded native rebuild completed with exit 0 in 14m49s. Its selected addon
  `d1ef448c...` passes baseline, prompt parity and generation-limit projection in
  `upgraded-generation-{baseline,prompts}-02.log` and
  `upgraded-generation-native-projection-01.log`.

## Live-test budget

Do not reset the existing private DeepSeek ledger. Probe requests are bounded by
the unchanged native 1024-token probe contract. Reserve before every probe.
Before a streaming round trip, verify the deployed fixture actually reads both
configured limits and reserve enough for the entire allowed tool loop and any
background title generation, not merely one HTTP request. Recheck model pricing
before use; current values come from the [official pricing page](https://api-docs.deepseek.com/quick_start/pricing/).
The opt-in candidate worker now starts its generation guard closed. After a
parent-owned ledger reservation/IPC acknowledgment, it permits at most two real
native generation entries, each with a maximum of four rounds and 2048 output
tokens. Extra, unbounded and non-text requests are rejected before native dispatch.
The 260-cent reservation covers eight rounds at peak Flash prices, conservatively
using 1,048,576 input tokens per round. Probes reserve separately. No entitlement or
provider response is replaced. Raw test SSE stays only in the private fixture
directory, never in Git. Any broader real-provider test needs its own accounting.
After the passing chat round trip, the ledger held 425 reserved cents / 41 request
slots. The subsequent Flashcards attempt reserves two probes plus 65 cents for
two one-step generation entries (2048 output tokens each), reaching exactly
500 cents / 45 slots. A unit test verifies that 65 cents covers two maximum-context
rounds at the same peak pricing. That attempt fails in plugin availability before
any native generation entry is observed. Its reservation is not reset or refunded.
Do not launch further paid provider tests against the exhausted reservation ledger.
