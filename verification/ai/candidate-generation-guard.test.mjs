import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

import { candidateGenerationProfile, guardCandidateGenerations } from './candidate-generation-guard.mjs';

test('budget guard forwards unchanged arguments and permits at most two native entries', async () => {
  const calls = [];
  class Runtime {
    async executeCopilot(...arguments_) { calls.push({ self: this, arguments_ }); return 'actual-result'; }
    async executeCopilotStream(...arguments_) { calls.push({ self: this, arguments_ }); return 'actual-handle'; }
  }
  const reports = [];
  const snapshot = guardCandidateGenerations(Runtime, report => reports.push(report), () => true);
  assert.throws(() => guardCandidateGenerations(Runtime, () => {}));
  const runtime = new Runtime();
  const input = { slot: 'chat.default', request: { maxTokens: 2048 } };
  const callback = () => {};
  assert.equal(await runtime.executeCopilotStream(input, 4, callback, callback), 'actual-handle');
  assert.equal(await runtime.executeCopilot({ ...input, slot: 'prompt.structured' }), 'actual-result');
  await assert.rejects(runtime.executeCopilot(input), /budget guard denied/);
  assert.equal(calls[0].self, runtime);
  assert.equal(calls[0].arguments_[0], input);
  assert.equal(calls[0].arguments_[2], callback);
  assert.equal(calls.length, 2);
  assert.deepEqual(snapshot(), { entries: 2, denied: 1 });
  assert.equal(reports.filter(report => report.allowed).length, 2);
});

test('missing limits, excessive steps and unsupported operations fail before native dispatch', async () => {
  class Runtime {
    async executeCopilot() { assert.fail('Unexpected dispatch'); }
    async executeCopilotStream() { assert.fail('Unexpected dispatch'); }
  }
  const snapshot = guardCandidateGenerations(Runtime, () => {}, () => true);
  const runtime = new Runtime();
  for (const tokens of [undefined, null, NaN, Infinity, -1, 0, 2049]) {
    await assert.rejects(runtime.executeCopilot({ slot: 'prompt.text', request: { maxTokens: tokens } }));
  }
  await assert.rejects(runtime.executeCopilotStream({ slot: 'chat.default', request: { maxTokens: 2048 } }, 5));
  await assert.rejects(runtime.executeCopilot({ slot: 'image.generate', request: { maxTokens: 2048 } }));
  assert.deepEqual(snapshot(), { entries: 0, denied: 9 });
});

test('round-trip reservations share the existing locked ledger and cannot exceed five dollars', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'betteraffine-budget-test-'));
  try {
    const script = 'import json, runpy, sys; from pathlib import Path; module=runpy.run_path(sys.argv[1]); reserve=module["reserve_request"]; reserve.__globals__["PRIVATE"]=Path(sys.argv[2]); print(json.dumps(reserve(int(sys.argv[3]), int(sys.argv[4]))))';
    const reserve = (cents, count) => JSON.parse(execFileSync('python3', [
      '-c', script, resolve(import.meta.dirname, 'deepseek-live.py'), directory, String(cents), String(count),
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 }));
    assert.deepEqual(reserve(155, 31), { reservedCents: 155, requests: 31 });
    assert.deepEqual(reserve(260, 8), { reservedCents: 415, requests: 39 });
    assert.throws(() => reserve(86, 1));
    assert.throws(() => reserve(-1, 1));
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'deepseek-budget.json'))), { reservedCents: 415, requests: 39 });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('generation is denied until the owned parent authorizes its reservation', async () => {
  class Runtime {
    async executeCopilot() { assert.fail('Unexpected unreserved dispatch'); }
    async executeCopilotStream() { assert.fail('Unexpected unreserved dispatch'); }
  }
  const snapshot = guardCandidateGenerations(Runtime, () => {});
  await assert.rejects(new Runtime().executeCopilot({ slot: 'prompt.text', request: { maxTokens: 2048 } }));
  assert.deepEqual(snapshot(), { entries: 0, denied: 1 });
});

test('plugin generation reserves both bounded one-round entries including background title work', async () => {
  const profile = candidateGenerationProfile('plugin');
  assert.equal(profile.reservation.cents, 65);
  assert.equal(425 + 10 + profile.reservation.cents, 500);
  const maximumCents = 100 * profile.reservation.providerRounds *
    (1048576 * 0.30 / 1000000 + profile.limits.maxOutputTokens * 1.20 / 1000000);
  assert(profile.reservation.cents >= Math.ceil(maximumCents));
  assert.throws(() => candidateGenerationProfile('unknown'));
  let calls = 0;
  class Runtime {
    async executeCopilot() { calls += 1; }
    async executeCopilotStream() { calls += 1; }
  }
  guardCandidateGenerations(Runtime, () => {}, () => true, 'plugin');
  const runtime = new Runtime();
  const input = { slot: 'chat.default', request: { maxTokens: 2048 } };
  await assert.rejects(runtime.executeCopilotStream(input, 2));
  await runtime.executeCopilotStream(input, 1);
  await runtime.executeCopilot({ ...input, slot: 'prompt.text' });
  await assert.rejects(runtime.executeCopilot(input));
  assert.equal(calls, 2);
});
