# AI checkpoint verification and handoff

This directory preserves the workstation verification source and selected,
credential-checked evidence for the 22 December 2026 development checkpoint.
It is not a release acceptance record and is not included in the SDK package.

The full requirements, current blockers and resume priorities are in `HANDOFF.md`
on the fork's `ext-sdk-ai-candidate` branch. The external SDK checkpoint is on
`sdk-ai-candidate`; earlier published `ext-sdk-ai` / `sdk-ai` history is unchanged.

## Evidence scope

- `ai/BYOK-DIAGNOSIS.md` traces the failed community baseline, browser rejection
  with the existing provider key, and the valid official-artifact control.
- `ai/handoff-sdk-checks-01.log`: both SDK typechecks and 162 tests pass.
- `ai/handoff-harness-tests-01.log`: 21 native/input/preflight/header-safety tests pass.
- `ai/restored-source-full-01.log` and `ai/upstream-restored-source-01.log`:
  867 targeted tests / 42 files and core types pass on both runtime source bases.
- `ai/candidate-byok-browser-06.log` is a successful negative diagnostic. It does
  not prove successful AI generation or plugin execution.
- `ai/native-baseline-original-01.log` and `ai/native-baseline-upgraded-01.log`
  intentionally exit 1. `ai/native-baseline-official-01.log` exits 0. No official
  addon or alternate trust key was substituted into the fork.

Source snapshots, compiled clients/native artifacts, bulk screenshots, raw
production diagnostics and private credential/session files remain outside Git
at `/home/null/projects/betteraffine/verification/ai` and the existing private
state directories. The two retained BYOK screenshots contain only disposable QA
data. Historical failures in the selected evidence remain failures.

## Reproduction notes

These are workstation harnesses, not portable SDK APIs. Some scripts deliberately
pin `/dev/shm/ba-ai/{affine,extensions}`, the owned upgrade stage, builder hosts and
artifact hashes. Inspect their ownership/version guards before running them on a
different checkout. Never relax those guards to label an untested artifact valid.

Run the handoff unit checks using Node 22.24.0:

```bash
node --test verification/ai/native-baseline.test.mjs verification/ai/native-build-inputs.test.mjs verification/ai/native-build-preflight.test.mjs verification/ai/production-session-probe.test.mjs
```

`build-native.sh` now requires an officially supplied community verification
input via `BA_NATIVE_COMMUNITY_KEY_FILE` for a native candidate build. The file
must be owned and mode 0600. The optional commercial public input uses
`BA_NATIVE_COMMERCIAL_KEY_FILE`. Inputs are not generated, committed, printed or
passed as command-line values. Compilation and native baseline qualification must
both pass; live browser/model/plugin qualification is still separate and open.

The current native candidates fail baseline qualification. No supported community
key distribution route was found, and the official artifact exposes only its
commercial key. Do not prescribe a paid plan or change DNS/SSL to address this
build-input problem. Preserve the existing $5 provider budget ledger.
