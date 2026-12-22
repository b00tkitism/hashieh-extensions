import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCandidateStream } from './candidate-chat-roundtrip.mjs';

test('real SSE framing preserves tool results and explicit completion', () => {
  const body = 'event: message\r\ndata: {"type":"tool-result",\r\ndata: "toolName":"frontend_invoke_plugin_tool","result":{"complete":true}}\r\n\r\nevent: complete\ndata: {"version":1}\n\n';
  assert.deepEqual(parseCandidateStream(body), [
    { event: 'message', data: { type: 'tool-result', toolName: 'frontend_invoke_plugin_tool', result: { complete: true } } },
    { event: 'complete', data: { version: 1 } },
  ]);
});

test('malformed or oversized streams reject and an error is not completion', () => {
  assert.throws(() => parseCandidateStream('data: {broken}\n\n'));
  assert.throws(() => parseCandidateStream(' '.repeat(1024 * 1024 + 1)));
  const errors = parseCandidateStream('event: error\ndata: {"status":403}\n\n');
  assert.equal(errors.some(event => event.event === 'complete'), false);
  assert.equal(errors[0].data.status, 403);
});
