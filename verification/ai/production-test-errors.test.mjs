import assert from 'node:assert/strict';
import test from 'node:test';

import { summarizeBrowserFailure } from './production-test-errors.mjs';

test('browser failure summaries omit request headers and redact known private values', () => {
  assert.equal(summarizeBrowserFailure(new Error('Request failed\nCall log:\n - cookie: private-session\n - authorization: Bearer secret')), 'Request failed');
  assert.equal(summarizeBrowserFailure(new Error('cookie: private-session')), 'Browser request failed; private headers withheld');
  assert.equal(summarizeBrowserFailure(new Error('Invalid supplied-key value'), ['supplied-key']), 'Invalid [private] value');
  assert.equal(summarizeBrowserFailure(new Error('x'.repeat(1000))).length, 400);
});
