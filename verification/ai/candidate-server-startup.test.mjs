import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { waitForCandidateServer } from './candidate-server-startup.mjs';

test('startup requires the normal server ready message and removes listeners', async () => {
  const child = new EventEmitter();
  const reports = [];
  const ready = waitForCandidateServer(child, { report: value => reports.push(value), timeoutMs: 1000 });
  child.emit('message', { phase: 'untrusted', ready: true, secret: 'private-value' });
  child.emit('message', { phase: 'worker-initialize', stage: 'native-verify', ready: true });
  child.emit('message', { phase: 'normal-server-start', stage: 'module-import', pending: true });
  assert.equal(child.listenerCount('message'), 1);
  child.emit('message', { phase: 'normal-server-start', stage: 'http-listen', ready: true });
  await ready;
  assert.equal(reports.at(-1).ready, true);
  assert.equal(reports.at(-1).stage, 'http-listen');
  assert.equal(JSON.stringify(reports).includes('private-value'), false);
  for (const event of ['message', 'error', 'exit']) assert.equal(child.listenerCount(event), 0);
});

test('timeout preserves the last safe stage without extending its deadline', async () => {
  const child = new EventEmitter();
  const reports = [];
  const ready = waitForCandidateServer(child, { report: value => reports.push(value), timeoutMs: 20 });
  child.emit('message', { phase: 'normal-server-start', stage: 'module-import' });
  await assert.rejects(ready, { code: 'CANDIDATE_STARTUP_TIMEOUT', stage: 'module-import' });
  assert.equal(reports.at(-1).failed, true);
  assert.equal(child.listenerCount('message'), 0);
});

test('worker failure and process failure do not expose raw error details', async () => {
  for (const event of ['message', 'error', 'exit']) {
    const child = new EventEmitter();
    const reports = [];
    const ready = waitForCandidateServer(child, { report: value => reports.push(value), timeoutMs: 1000 });
    if (event === 'message') child.emit(event, { phase: 'worker-initialize', stage: 'private-value', failed: true });
    if (event === 'error') child.emit(event, new Error('private-value'));
    if (event === 'exit') child.emit(event, null, 'SIGTERM');
    await assert.rejects(ready, { code: {
      message: 'CANDIDATE_INITIALIZATION_FAILED', error: 'CANDIDATE_PROCESS_ERROR', exit: 'CANDIDATE_PROCESS_EXITED',
    }[event] });
    assert.equal(JSON.stringify(reports).includes('private-value'), false);
    assert.equal(child.listenerCount('exit'), 0);
  }
});

test('already exited children reject immediately rather than waiting for timeout', async () => {
  const child = new EventEmitter();
  child.exitCode = 1;
  await assert.rejects(waitForCandidateServer(child), { code: 'CANDIDATE_PROCESS_EXITED' });
  assert.equal(child.listenerCount('message'), 0);
});
