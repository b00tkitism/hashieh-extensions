import assert from 'node:assert/strict';

export async function captureCandidateEventSource(page, matches, timeoutMs = 120000) {
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  const requests = new Set();
  const messages = [];
  let bytes = 0;
  let finish;
  let settled = false;
  const result = new Promise((resolve, reject) => {
    finish = error => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(messages);
    };
  });
  result.catch(() => {});
  const timer = setTimeout(() => finish(new Error('EventSource capture timed out')), timeoutMs);
  session.on('Network.requestWillBeSent', event => {
    if (matches(event.request.url)) requests.add(event.requestId);
  });
  session.on('Network.eventSourceMessageReceived', event => {
    if (settled || !requests.has(event.requestId)) return;
    try {
      bytes += Buffer.byteLength(event.data);
      assert(bytes <= 1024 * 1024 && messages.length < 10000);
      if (event.eventName === 'ping') return;
      const message = { event: event.eventName || 'message', data: JSON.parse(event.data) };
      messages.push(message);
      if (message.event === 'complete' || message.event === 'error') finish();
    } catch {
      finish(new Error('Invalid or oversized EventSource capture'));
    }
  });
  const observed = result.finally(() => clearTimeout(timer));
  observed.catch(() => {});
  return {
    result: observed,
    async dispose() {
      clearTimeout(timer);
      finish(new Error('EventSource capture closed'));
      await session.detach();
    },
  };
}
