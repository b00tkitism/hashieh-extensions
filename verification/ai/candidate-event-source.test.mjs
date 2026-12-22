import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { captureCandidateEventSource } from './candidate-event-source.mjs';

async function fixture() {
  const session = new EventEmitter();
  session.send = async () => {};
  session.detach = async () => session.removeAllListeners();
  const page = { context: () => ({ newCDPSession: async () => session }) };
  return { session, capture: await captureCandidateEventSource(page, url => url.endsWith('/plugin-stream'), 1000) };
}

test('capture observes only the actual matching EventSource and retains terminal errors', async () => {
  const { session, capture } = await fixture();
  session.emit('Network.requestWillBeSent', { requestId: 'target', request: { url: 'https://candidate.test/plugin-stream' } });
  session.emit('Network.eventSourceMessageReceived', { requestId: 'other', eventName: 'complete', data: '{}' });
  session.emit('Network.eventSourceMessageReceived', { requestId: 'target', eventName: 'error', data: '{"status":500}' });
  assert.deepEqual(await capture.result, [{ event: 'error', data: { status: 500 } }]);
  await capture.dispose();
});

test('capture preserves text deltas and explicit completion while ignoring pings', async () => {
  const { session, capture } = await fixture();
  session.emit('Network.requestWillBeSent', { requestId: 'target', request: { url: 'https://candidate.test/plugin-stream' } });
  for (const [eventName, data] of [['ping', ''], ['message', '{"type":"text-delta","textDelta":"text"}'], ['complete', '{"version":1}']]) {
    session.emit('Network.eventSourceMessageReceived', { requestId: 'target', eventName, data });
  }
  assert.equal((await capture.result).length, 2);
  await capture.dispose();
});

test('malformed matching messages fail the capture rather than inventing completion', async () => {
  const { session, capture } = await fixture();
  session.emit('Network.requestWillBeSent', { requestId: 'target', request: { url: 'https://candidate.test/plugin-stream' } });
  session.emit('Network.eventSourceMessageReceived', { requestId: 'target', eventName: 'message', data: 'invalid' });
  await assert.rejects(capture.result, /Invalid or oversized/);
  await capture.dispose();
});

test('disposing a pending capture rejects it and detaches listeners', async () => {
  const { session, capture } = await fixture();
  const rejected = assert.rejects(capture.result, /capture closed/);
  await capture.dispose();
  await rejected;
  assert.equal(session.eventNames().length, 0);
});
